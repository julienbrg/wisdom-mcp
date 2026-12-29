import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { ENGLISH } from '../dist/corpus/divisions.js';
import {
  cutBlocks,
  dehyphenator,
  english,
  verseLines,
  type Divisions,
} from '../dist/corpus/english.js';
import { importWorks } from '../dist/corpus/import.js';
import { englishOriginals } from '../dist/corpus/originals/english.js';
import { PILOT_WORKS } from '../dist/corpus/works.js';
import { openDatabase } from '../dist/database/database.module.js';

const read = (text: string) => {
  const heading = text.match(/^CHAPTER (\d+)/);
  return heading ? { open: heading[1] } : ('text' as const);
};
const units = (blocks: string[], divisions: Partial<Divisions> = {}) =>
  english('work', blocks, { start: /^CHAPTER 1/, read, ...divisions }).map((s) => [
    s.apparatus ? null : s.refUnit,
    s.text,
  ]);

test('a work is divided into chapters and paragraphs, from its start to its end', () => {
  assert.deepEqual(
    units(['Contents', 'CHAPTER 1', 'One.', 'Two.', 'CHAPTER 2', 'Three.', 'INDEX', 'a, 1'], {
      end: /^INDEX/,
    }),
    [
      [null, 'Contents'],
      [null, 'CHAPTER 1'],
      ['1 1', 'One.'],
      ['1 2', 'Two.'],
      [null, 'CHAPTER 2'],
      ['2 1', 'Three.'],
      [null, 'INDEX'],
      [null, 'a, 1'],
    ],
  );
  assert.throws(() => units(['One.']), /work: main text start not found/);
});

test('a paragraph goes on in an indented block, in lower case, or after an open sentence', () => {
  const blocks = ['CHAPTER 1', 'One says:', '  A verse,', 'and so on.', 'Two.'];
  assert.deepEqual(
    units(blocks).map(([unit]) => unit),
    [null, '1 1', '1 1', '1 1', '1 2'],
  );
  assert.deepEqual(
    units(blocks, { whole: true }).map(([unit]) => unit),
    [null, '1', '1', '1', '1'],
  );
});

test('notes and skipped sections are apparatus and leave the count as it was', () => {
  const blocks = ['CHAPTER 1', 'One.', '[1] A note.', '  Its end.', 'Two.', 'TABLE', 'x', 'Three.'];
  assert.deepEqual(
    units(blocks, {
      notes: [/^\[\d/, (_, raw) => !raw.startsWith(' ')],
      skip: [/^TABLE/, /^Three/],
    }).map(([unit]) => unit),
    [null, '1 1', null, null, '1 2', null, null, '1 3'],
  );
});

test('a word cut by a line end is joined, with its hyphen when the work writes one', () => {
  const rejoin = dehyphenator([
    'The well-known actuality of sense data.',
    'pre-\nhension well-\nknown sense-\ndata self-\ncreation non-\nsense Φ-\nstructure',
  ]);
  assert.equal(rejoin('actu-\nality'), 'actuality');
  assert.equal(rejoin('pre-\nhension'), 'prehension');
  assert.equal(rejoin('well-\nknown'), 'well-known');
  assert.equal(rejoin('sense-\ndata'), 'sense-data');
  assert.equal(rejoin('sense¬\ndata'), 'sensedata');
  assert.equal(rejoin('self¬\ncreation, self-\nish'), 'self-creation, selfish');
  assert.equal(rejoin('non-\nsocial non-\nsense'), 'non-social nonsense');
  assert.equal(rejoin('Φ-\nstructure'), 'Φ-structure');
  assert.equal(rejoin('cause–\neffect, 1–\n2'), 'cause–effect, 1–\n2');
});

test('a word cut by a page end goes to the passage it starts in', () => {
  const blocks = ['CHAPTER 1', 'It has actu-', 'PAGE 2', 'ality, and more.', 'So it is trans-'];
  const kept = [...blocks, 'cendent.', 'CHAPTER 2', 'Three.'];
  const divisions: Partial<Divisions> = {
    hyphenated: true,
    read: (text) => (text.startsWith('PAGE') ? 'apparatus' : read(text)),
  };
  assert.deepEqual(units(kept, divisions), [
    [null, 'CHAPTER 1'],
    ['1 1', 'It has actuality,'],
    [null, 'PAGE 2'],
    ['1 1', 'and more.'],
    ['1 2', 'So it is transcendent.'],
    [null, ''],
    [null, 'CHAPTER 2'],
    ['2 1', 'Three.'],
  ]);
});

test('blocks are cut at the lines where a unit starts', () => {
  const cuts: [string | null, string][] = [
    ['A 1', 'First'],
    [null, 'Page'],
    ['A 2', 'Second'],
  ];
  assert.deepEqual(
    cutBlocks('work', ['Title\nFirst line\nof it\nPage 1', 'Second line'], cuts).map((p) => [
      p.n,
      p.part,
      p.unit,
      p.raw,
    ]),
    [
      [0, 0, null, 'Title'],
      [0, 1, 'A 1', 'First line\nof it'],
      [0, 2, null, 'Page 1'],
      [1, 0, 'A 2', 'Second line'],
    ],
  );
  assert.throws(() => cutBlocks('work', ['First'], cuts), /work: line not found: Page/);
});

test('verse is told from prose by its lines', () => {
  assert.ok(verseLines('I celebrate myself,\nAnd what I assume,\nFor every atom.'));
  assert.ok(!verseLines('The mass of men lead\nlives of quiet desperation.'));
  assert.ok(!verseLines('One line'));
});

test('listed blocks are apparatus, and a sentence goes on after them', () => {
  const blocks = ['Title', 'PAGE 1', 'A note.', 'x', 'y', 'CHAPTER 1', 'It goes on', 'and on.'];
  const divisions: Divisions = { start: /./, read, left: true };
  assert.deepEqual(
    english('treatise-on-cosmic-fire', [...blocks, 'Two.'], divisions).map((s) => s.refUnit),
    [null, null, null, null, null, null, '1 1', '1 1', '1 2'],
  );
});

test('the verses of The Gospel of Buddha go by the numbers printed after them', () => {
  const blocks = [
    'PREFACE.',
    'The German edition is of 1895\nand needs no preface.',
    'PRONUNCIATION.',
    'Pronounce a as in father.',
    'REJOICE.',
    'I.',
    'Rejoice at the glad tidings!   1',
    'The Buddha has found the root.   2\nHe has shown the way.   3',
    'He is the Tathagata.',
  ];
  assert.deepEqual(
    english('gospel-of-buddha', blocks, ENGLISH['gospel-of-buddha']())
      .filter((s) => !s.apparatus)
      .map((s) => [s.refUnit, s.text]),
    [
      ['Preface 1', 'The German edition is of 1895\nand needs no preface.'],
      ['1.1', 'Rejoice at the glad tidings!'],
      ['1.2-3', 'The Buddha has found the root.\nHe has shown the way.'],
      ['1.4', 'He is the Tathagata.'],
    ],
  );
});

test('punctuation cut from the words before it is joined without a space', () => {
  const [work] = PILOT_WORKS.filter((w) => w.id === 'treatise-on-cosmic-fire');
  const segments = ['The law of fire', ', and of motion.'].map((text, n) => ({
    n,
    part: 0,
    raw: text,
    text,
    ref: '2F 1',
    refUnit: '2F 1',
    apparatus: false,
  }));
  assert.deepEqual(
    englishOriginals(work, segments).map((o) => [o.body, o.sourceUrl]),
    [['The law of fire, and of motion.', 'https://archive.org/details/treatiseoncosmic0002alic']],
  );
});

test('every work written in English has its divisions and its licence', () => {
  const works = PILOT_WORKS.filter((w) => w.originalLanguage === 'en');
  assert.deepEqual(works.map((w) => w.id).sort(), Object.keys(ENGLISH).sort());
  for (const w of works) {
    assert.equal(w.original, 'english', w.id);
    assert.equal(w.translator, null, w.id);
    assert.match(w.license ?? '', /^(?:Public domain|CC BY|CC0)/, w.id);
  }
});

test('import stores a work written in English as its own original', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wisdom-cache-'));
  const text = [
    'THE BOOK OF TEA',
    'I. The Cup of Humanity',
    'Tea began as a medicine\nand grew into a beverage.',
    'The Philosophy of Tea is not mere æstheticism.',
    'II. The Schools of Tea.',
    'Tea is a work of art.',
  ].join('\n\n');
  const record = { slug: 'book-of-tea', title: 'The Book of Tea', kind: 'full-text', text };
  writeFileSync(join(dir, 'wisdom-corpus.jsonl.gz'), gzipSync(JSON.stringify(record) + '\n'));

  const db = openDatabase(':memory:');
  const works = PILOT_WORKS.filter((w) => w.id === 'book-of-tea');
  assert.deepEqual(await importWorks(db, works, dir), [
    { work: 'book-of-tea', passages: 6, quotable: 3, originals: 3 },
  ]);
  assert.deepEqual(db.prepare('select id, translator, year from texts').all(), [
    { id: 'book-of-tea:original', translator: null, year: 1906 },
  ]);
  assert.deepEqual(
    db.prepare('select ref_unit, language, body, license from originals order by id').all(),
    [
      ['1.1', 'Tea began as a medicine and grew into a beverage.'],
      ['1.2', 'The Philosophy of Tea is not mere æstheticism.'],
      ['2.1', 'Tea is a work of art.'],
    ].map(([ref_unit, body]) => ({
      ref_unit,
      language: 'en',
      body,
      license: 'Public domain in the USA',
    })),
  );
});
