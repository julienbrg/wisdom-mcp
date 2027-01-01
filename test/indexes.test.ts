import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { buildIndexes } from '../dist/corpus/indexes.js';
import { openDatabase } from '../dist/database/database.module.js';

function seed() {
  const db = openDatabase(':memory:');
  db.exec(`
    insert into works (id, author, title, original_language, tradition)
      values ('ecclesiastes', 'Qoheleth', 'Ecclesiastes', 'hbo', 'abrahamic');
    insert into texts (id, work_id, translator, year, language)
      values ('ecclesiastes:kjv', 'ecclesiastes', 'King James Version', 1611, 'en');
    insert into passages (id, text_id, work_id, position, ref, ref_unit, raw, body, is_apparatus) values
      ('ecclesiastes:1', 'ecclesiastes:kjv', 'ecclesiastes', 0, null, null, 'Preface', 'Preface', 1),
      ('ecclesiastes:2', 'ecclesiastes:kjv', 'ecclesiastes', 1, '1:2', '1.2',
        'Vanity of vanities', 'Vanity of vanities', 0),
      ('ecclesiastes:3', 'ecclesiastes:kjv', 'ecclesiastes', 2, '7:1', '7.1',
        'A good name is better than precious ointment', 'A good name is better than precious ointment', 0);
  `);
  return db;
}

function fakes() {
  const calls = { keywords: 0, embed: 0 };
  return {
    calls,
    generators: {
      keywordsModel: 'fake-keywords',
      embeddingModel: 'fake-embed',
      keywords: async (ps: { id: string; body: string }[]) => {
        calls.keywords += ps.length;
        return new Map(
          ps.map((p) => [p.id, p.body.includes('name') ? 'reputation, honour' : 'futility']),
        );
      },
      embed: async (texts: string[]) => {
        calls.embed += texts.length;
        return texts.map(() => new Float32Array(1024).fill(1 / 32));
      },
    },
  };
}

test('buildIndexes fills keywords and both indexes for quotable passages only', async () => {
  const db = seed();
  const cache = mkdtempSync(join(tmpdir(), 'wisdom-index-'));
  const { calls, generators } = fakes();

  assert.deepEqual(await buildIndexes(db, cache, generators), {
    passages: 2,
    keywords: 2,
    embeddings: 2,
  });
  assert.deepEqual(calls, { keywords: 2, embed: 2 });

  assert.deepEqual(db.prepare('select id, keywords from passages order by position').all(), [
    { id: 'ecclesiastes:1', keywords: '' },
    { id: 'ecclesiastes:2', keywords: 'futility' },
    { id: 'ecclesiastes:3', keywords: 'reputation, honour' },
  ]);
  const fts = db
    .prepare(
      `select p.id from passages_fts f join passages p on p.rowid = f.rowid
       where passages_fts match 'reputation'`,
    )
    .all();
  assert.deepEqual(fts, [{ id: 'ecclesiastes:3' }]);
  assert.deepEqual(db.prepare('select passage_id from passages_vec order by passage_id').all(), [
    { passage_id: 'ecclesiastes:2' },
    { passage_id: 'ecclesiastes:3' },
  ]);
});

test('buildIndexes reuses cached keywords and embeddings', async () => {
  const cache = mkdtempSync(join(tmpdir(), 'wisdom-index-'));
  await buildIndexes(seed(), cache, fakes().generators);

  const { calls, generators } = fakes();
  const db = seed();
  assert.deepEqual(await buildIndexes(db, cache, generators), {
    passages: 2,
    keywords: 2,
    embeddings: 2,
  });
  assert.deepEqual(calls, { keywords: 0, embed: 0 });
});

test('buildIndexes resumes after the batches saved before a failure', async () => {
  const cache = mkdtempSync(join(tmpdir(), 'wisdom-index-'));
  const failing = fakes();
  failing.generators.embed = async () => {
    throw new Error('Mistral /embeddings: 503');
  };
  await assert.rejects(buildIndexes(seed(), cache, failing.generators), /503/);

  const { calls, generators } = fakes();
  await buildIndexes(seed(), cache, generators);
  assert.deepEqual(calls, { keywords: 0, embed: 2 });
});

test('buildIndexes takes over the JSON caches of earlier versions', async () => {
  const cache = mkdtempSync(join(tmpdir(), 'wisdom-index-'));
  const key = createHash('sha256').update('Vanity of vanities').digest('hex');
  const vector = new Float32Array(1024);
  vector[0] = 1;
  const json = join(cache, 'embeddings-fake-embed.json');
  writeFileSync(json, JSON.stringify({ [key]: Buffer.from(vector.buffer).toString('base64') }));
  writeFileSync(
    join(cache, 'keywords-fake-keywords.json'),
    JSON.stringify({ [key]: 'pointlessness' }),
  );

  const { calls, generators } = fakes();
  const db = seed();
  await buildIndexes(db, cache, generators);
  assert.deepEqual(calls, { keywords: 1, embed: 1 });
  assert.equal(
    db.prepare(`select keywords from passages where id = 'ecclesiastes:2'`).pluck().get(),
    'pointlessness',
  );
  const stored = db
    .prepare(`select embedding from passages_vec where passage_id = 'ecclesiastes:2'`)
    .pluck()
    .get() as Buffer;
  assert.deepEqual(stored, Buffer.from(vector.buffer));
  assert.ok(existsSync(json));
});

function seedMany(count: number) {
  const db = seed();
  const insert = db.prepare(
    `insert into passages (id, text_id, work_id, position, raw, body)
     values (?, 'ecclesiastes:kjv', 'ecclesiastes', ?, ?, ?)`,
  );
  for (let i = 10; i < 10 + count; i++) insert.run(`ecclesiastes:${i}`, i, `v${i}`, `v${i}`);
  return db;
}

test('buildIndexes sends at most 4 keyword batches at once', async () => {
  const cache = mkdtempSync(join(tmpdir(), 'wisdom-index-'));
  const { generators } = fakes();
  const { keywords } = generators;
  let running = 0;
  let peak = 0;
  generators.keywords = async (ps) => {
    peak = Math.max(peak, ++running);
    await sleep(5);
    running--;
    return keywords(ps);
  };
  const stats = await buildIndexes(seedMany(198), cache, generators);
  assert.deepEqual(stats, { passages: 200, keywords: 200, embeddings: 200 });
  assert.equal(peak, 4);
});

test('buildIndexes keeps the batches still running when one fails', async () => {
  const cache = mkdtempSync(join(tmpdir(), 'wisdom-index-'));
  const failing = fakes();
  const { keywords } = failing.generators;
  let requests = 0;
  failing.generators.keywords = async (ps) => {
    if (++requests === 1) throw new Error('Mistral /chat/completions: 503');
    await sleep(5);
    return keywords(ps);
  };
  await assert.rejects(buildIndexes(seedMany(198), cache, failing.generators), /503/);
  assert.equal(requests, 4);

  const { calls, generators } = fakes();
  await buildIndexes(seedMany(198), cache, generators);
  assert.equal(calls.keywords, 140);
});
