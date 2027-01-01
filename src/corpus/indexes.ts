import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import type { Db } from '../database/database.module.js';
import { generateKeywords, type PassageText } from './keywords.js';
import type { MistralService } from './mistral.service.js';

export interface IndexStats {
  passages: number;
  keywords: number;
  embeddings: number;
}

export interface Generators {
  keywordsModel: string;
  embeddingModel: string;
  keywords: (passages: PassageText[]) => Promise<Map<string, string>>;
  embed: (texts: string[]) => Promise<Float32Array[]>;
}

const KEYWORD_BATCH = 20;
const KEYWORD_REQUESTS = 4;
const EMBED_BATCH = 32;
const EMBED_BATCH_CHARS = 40_000;

export const mistralGenerators = (mistral: MistralService): Generators => ({
  keywordsModel: mistral.keywordsModel,
  embeddingModel: mistral.embeddingModel,
  keywords: (passages) => generateKeywords(mistral, passages),
  embed: async (texts) => (await mistral.embed(texts, { attempts: 5 })).vectors,
});

const hash = (s: string) => createHash('sha256').update(s).digest('hex');

/**
 * Generates keywords and embeddings for quotable passages and rebuilds both search indexes.
 * Results are cached by passage body, so rerunning after an import costs no API calls, and a
 * stopped run resumes at the batch it was on.
 */
export async function buildIndexes(
  db: Db,
  cacheDir: string,
  generators: Generators,
): Promise<IndexStats> {
  const cache = openCache(cacheDir);
  try {
    return await fillIndexes(db, cache, cacheDir, generators);
  } finally {
    cache.close();
  }
}

async function fillIndexes(
  db: Db,
  cache: Db,
  cacheDir: string,
  generators: Generators,
): Promise<IndexStats> {
  const passages = db
    .prepare(
      `select p.id, p.body from passages p join texts t on t.id = p.text_id
       where p.is_apparatus = 0 and t.quotable = 1 order by p.work_id, p.position`,
    )
    .all() as PassageText[];

  const keywords = new CacheStore<string>(cache, 'keywords', generators.keywordsModel);
  keywords.importJson(cacheDir, (line) => line);
  const missingKeywords = passages.filter((p) => !keywords.has(hash(p.body)));
  await runConcurrently(keywordBatches(missingKeywords), KEYWORD_REQUESTS, async (batch) => {
    const lines = await generators.keywords(batch);
    keywords.save(
      batch.filter((p) => lines.has(p.id)).map((p) => [hash(p.body), lines.get(p.id)!]),
    );
  });

  const vectors = new CacheStore<Buffer>(cache, 'embeddings', generators.embeddingModel);
  vectors.importJson(cacheDir, (vector) => Buffer.from(vector, 'base64'));
  const missingVectors = passages.filter((p) => !vectors.has(hash(p.body)));
  for (const batch of embedBatches(missingVectors)) {
    const out = await generators.embed(batch.map((p) => p.body));
    vectors.save(batch.map((p, i) => [hash(p.body), Buffer.from(out[i].buffer)]));
  }

  const setKeywords = db.prepare('update passages set keywords = ? where id = ?');
  const insertVec = db.prepare('insert into passages_vec (passage_id, embedding) values (?, ?)');
  return db.transaction(() => {
    db.exec(`update passages set keywords = ''; delete from passages_vec;`);
    let withKeywords = 0;
    let withVectors = 0;
    for (const p of passages) {
      const line = keywords.get(hash(p.body));
      if (line) {
        setKeywords.run(line, p.id);
        withKeywords++;
      }
      const vector = vectors.get(hash(p.body));
      if (vector) {
        insertVec.run(p.id, vector);
        withVectors++;
      }
    }
    db.exec(`insert into passages_fts (passages_fts) values ('rebuild')`);
    return { passages: passages.length, keywords: withKeywords, embeddings: withVectors };
  })();
}

/** After a failure, starts no new item but lets the running ones finish, so their work is kept. */
async function runConcurrently<T>(
  items: Iterable<T>,
  limit: number,
  run: (item: T) => Promise<void>,
) {
  const queue = [...items];
  const worker = async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
      try {
        await run(item);
      } catch (err) {
        queue.length = 0;
        throw err;
      }
    }
  };
  const results = await Promise.allSettled(Array.from({ length: limit }, worker));
  const failed = results.find((r) => r.status === 'rejected');
  if (failed) throw failed.reason;
}

function* keywordBatches(passages: PassageText[]) {
  for (let i = 0; i < passages.length; i += KEYWORD_BATCH) {
    yield passages.slice(i, i + KEYWORD_BATCH);
  }
}

function* embedBatches(passages: PassageText[]) {
  let batch: PassageText[] = [];
  let chars = 0;
  for (const p of passages) {
    if (
      batch.length &&
      (batch.length === EMBED_BATCH || chars + p.body.length > EMBED_BATCH_CHARS)
    ) {
      yield batch;
      batch = [];
      chars = 0;
    }
    batch.push(p);
    chars += p.body.length;
  }
  if (batch.length) yield batch;
}

function openCache(dir: string): Db {
  mkdirSync(dir, { recursive: true });
  const cache = new Database(join(dir, 'index.db'));
  cache.pragma('journal_mode = WAL');
  cache.exec(`
    create table if not exists entries (
      kind  text not null,
      model text not null,
      hash  text not null,
      value blob not null,
      primary key (kind, model, hash)
    )`);
  return cache;
}

class CacheStore<T extends string | Buffer> {
  constructor(
    private readonly cache: Db,
    private readonly kind: 'keywords' | 'embeddings',
    private readonly model: string,
  ) {}

  has(key: string) {
    return this.get(key) !== undefined;
  }

  get(key: string): T | undefined {
    return this.cache
      .prepare('select value from entries where kind = ? and model = ? and hash = ?')
      .pluck()
      .get(this.kind, this.model, key) as T | undefined;
  }

  save(entries: [key: string, value: T][]) {
    const insert = this.cache.prepare(
      'insert or replace into entries (kind, model, hash, value) values (?, ?, ?, ?)',
    );
    this.cache.transaction(() => {
      for (const [key, value] of entries) insert.run(this.kind, this.model, key, value);
    })();
  }

  /** Takes over the JSON cache of earlier versions, once. */
  importJson(dir: string, parse: (value: string) => T) {
    const path = join(dir, `${this.kind}-${this.model}.json`);
    const started = this.cache
      .prepare('select 1 from entries where kind = ? and model = ? limit 1')
      .get(this.kind, this.model);
    if (started || !existsSync(path)) return;
    const values = JSON.parse(readFileSync(path, 'utf-8')) as Record<string, string>;
    this.save(Object.entries(values).map(([key, value]) => [key, parse(value)]));
  }
}
