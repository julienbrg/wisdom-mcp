import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDatabase } from '../dist/database/database.module.js';
import { romanizeSanskrit, toDevanagari } from '../dist/corpus/transcription/sanskrit.js';
import { QuoteError, QuotesService, canonical } from '../dist/corpus/quotes.service.js';

function seed() {
  const db = openDatabase(':memory:');
  db.exec(`
    insert into works (id, author, title, original_title, original_language, tradition) values
      ('tao', 'Laozi', 'Tao Te Ching', '道德經', 'lzh', 'chinese'),
      ('med', 'Marcus Aurelius', 'Meditations', 'Τὰ εἰς ἑαυτόν', 'grc', 'stoic'),
      ('ecc', 'Qoheleth', 'Ecclesiastes', 'קֹהֶלֶת', 'hbo', 'abrahamic'),
      ('ys', 'Patanjali', 'Yoga Sutras', 'योगसूत्र', 'san', 'indian'),
      ('gita', 'Vyasa', 'Bhagavad Gita', 'भगवद्गीता', 'san', 'indian'),
      ('ira', 'Seneca', 'On Anger', 'De ira', 'lat', 'stoic'),
      ('song', 'Whitman', 'Song of Myself', null, 'en', 'poetry');
    insert into texts (id, work_id, translator, year, language) values
      ('tao:legge', 'tao', 'James Legge', 1891, 'en'),
      ('med:casaubon', 'med', 'Meric Casaubon', 1634, 'en'),
      ('ecc:kjv', 'ecc', 'King James Version', 1611, 'en'),
      ('ys:johnston', 'ys', 'Charles Johnston', 1912, 'en'),
      ('gita:arnold', 'gita', 'Edwin Arnold', 1885, 'en'),
      ('ira:stewart', 'ira', 'Aubrey Stewart', 1889, 'en'),
      ('song:original', 'song', null, 1892, 'en');
    insert into passages (id, text_id, work_id, position, ref, ref_unit, raw, body) values
      ('tao:228', 'tao:legge', 'tao', 1, '63.1', '63', 'x', 'It is the way of the Tao to act without acting.'),
      ('tao:229', 'tao:legge', 'tao', 2, '63.2', '63', 'x', 'He recompenses injury with kindness.'),
      ('med:54', 'med:casaubon', 'med', 0, '1.1', '1', 'x', 'Of my grandfather Verus I have learned to be gentle and meek.'),
      ('ecc:1', 'ecc:kjv', 'ecc', 0, '7:1', '7.1', 'x', 'A good name is better than precious ointment; and the day of death than the day of one''s birth.'),
      ('ys:1', 'ys:johnston', 'ys', 0, '1.3', '1.3', 'x', 'Then the Seer comes to consciousness in his proper nature.'),
      ('gita:1', 'gita:arnold', 'gita', 0, '1.1', '1.1', 'x', 'Ranged thus for battle on the sacred plain.'),
      ('ira:1', 'ira:stewart', 'ira', 0, '1.1', '1.1', 'x', 'A short madness.'),
      ('song:1', 'song:original', 'song', 0, '1', '1', 'x', 'I celebrate myself, and sing myself,'),
      ('song:2', 'song:original', 'song', 1, '1', '1', 'x', 'And what I assume you shall assume,'),
      ('song:3', 'song:original', 'song', 2, '2', '2', 'x', 'Breath and smoke, breath, smoke, breath.'),
      ('song:4', 'song:original', 'song', 3, '2', '2', 'x', 'The smoke of my own breath, echoes, ripples, buzz’d whispers, love-root, silk-thread, crotch and vine,');
    insert into originals (work_id, ref_unit, language, body, source_url, license) values
      ('tao', '63', 'lzh', '為無為，事無事，味無味。大小多少，報怨以德。', 'https://zh.wikisource.org/', 'CC BY-SA 4.0'),
      ('med', '1', 'grc', '(1.1) Παρὰ τοῦ πάππου Οὐήρου τὸ καλόηθες καὶ ἀόργητον. (2.1) Παρὰ τῆς δόξης καὶ μνήμης.', 'https://www.perseus.tufts.edu/', 'CC BY-SA 3.0'),
      ('ys', '1.3', 'san', 'tadā draṣṭuḥ svarūpe ''vasthānam | vṛttiṃ yojayet', 'https://gretil.sub.uni-goettingen.de/', 'CC BY-NC-SA 4.0'),
      ('gita', '1.1', 'san', 'धर्मक्षेत्रे कुरुक्षेत्रे समवेता युयुत्सवः ।', 'https://sa.wikisource.org/', 'CC BY-SA 4.0'),
      ('ira', '1.1', 'lat', '(1) breuem insaniam, iam uix ⟨iuvat⟩', 'https://la.wikisource.org/', 'CC BY-SA 4.0'),
      ('song', '1', 'en', 'I celebrate myself, and sing myself,

And what I assume you shall assume,', 'https://www.gutenberg.org/ebooks/1322', 'Public domain');
    insert into originals_fts (originals_fts) values ('rebuild');
    insert into passages_fts (passages_fts) values ('rebuild');
  `);
  return new QuotesService(db);
}

test('canonical drops whitespace, punctuation and section markers but keeps diacritics', () => {
  assert.equal(canonical('為無為， 事無事。'), '為無為事無事');
  assert.equal(canonical('(1.1) Παρὰ τοῦ πάππου'), 'παρὰτοῦπάππου');
  assert.equal(canonical('A good  name, is "better"!'), 'agoodnameisbetter');
});

test('canonical reads ligatures as the letters they join', () => {
  assert.equal(canonical('Cælum, cœna'), canonical('caelum coena'));
  assert.equal(canonical('daß'), canonical('dass'));
  assert.equal(canonical('beſtändig'), 'beständig');
});

test('canonical reads Persian without vowel marks and joiners, in either keyboard', () => {
  assert.equal(canonical('خانهٔ دِلِ ما'), canonical('خانۀ دل ما'));
  assert.equal(canonical('می‌گفت كه بیا'), canonical('می گفت که بيا'));
  assert.equal(canonical('آمدى\u200e، اى نگار'), canonical('آمدی، ای نگار'));
});

test('a Latin quote is found whether it writes u or v, i or j', () => {
  const service = seed();
  for (const quote of ['brevem insaniam', 'BREVEM', 'jam vix iuuat', 'breuem insaniam iam uix']) {
    assert.deepEqual(
      service.check(quote).exact.map((m) => m.id),
      ['ira:1'],
      quote,
    );
  }
});

test('a Sanskrit quote is found in transcription or in Devanagari', () => {
  const service = seed();
  for (const quote of ['draṣṭuḥ svarūpe', 'तदा द्रष्टुः स्वरूपेऽवस्थानम्', 'vṛttiṁ yojayet']) {
    assert.deepEqual(
      service.check(quote).exact.map((m) => m.id),
      ['ys:1'],
      quote,
    );
  }
  for (const quote of ['dharmakṣetre kurukṣetre samavetā yuyutsavaḥ', 'कुरुक्षेत्रे समवेता']) {
    assert.deepEqual(
      service.check(quote).exact.map((m) => m.id),
      ['gita:1'],
      quote,
    );
  }
});

test('an exact Chinese quote returns its reference whatever the punctuation', () => {
  const { exact } = seed().check('大小多少 報怨以德');
  assert.deepEqual(exact, [
    {
      id: 'tao:228',
      author: 'Laozi',
      title: 'Tao Te Ching',
      ref: '63',
      text: 'original',
      score: 1,
    },
  ]);
});

test('an exact Greek quote returns its reference across section markers', () => {
  const { exact } = seed().check('καὶ ἀόργητον· Παρὰ τῆς δόξης');
  assert.equal(exact.length, 1);
  assert.deepEqual(exact[0], {
    id: 'med:54',
    author: 'Marcus Aurelius',
    title: 'Meditations',
    ref: '1',
    text: 'original',
    score: 1,
  });
});

test('an exact English quote returns the translation passage', () => {
  const { exact, candidates } = seed().check('a good name is better than precious ointment');
  assert.deepEqual(candidates, []);
  assert.deepEqual(
    exact.map((m) => [m.id, m.ref, m.text]),
    [['ecc:1', '7:1', 'translation']],
  );
});

test('an altered quote returns no exact match and the closest candidates', () => {
  const { exact, candidates } = seed().check('A good name is worth more than precious ointment');
  assert.deepEqual(exact, []);
  assert.equal(candidates[0].id, 'ecc:1');
  assert.ok(candidates[0].score > 0.5 && candidates[0].score < 1);

  const chinese = seed().check('報怨以仁');
  assert.deepEqual(chinese.exact, []);
  assert.equal(chinese.candidates[0].id, 'tao:228');
});

test('a work written in English matches once, as the original, across its passages', () => {
  const found = (quote: string) => {
    const { exact, candidates } = seed().check(quote);
    return { exact, candidates: candidates.filter((c) => c.id.startsWith('song')) };
  };
  for (const quote of ['what I assume you shall assume', 'sing myself, and what I assume']) {
    assert.deepEqual(
      found(quote).exact.map((m) => [m.id, m.ref, m.text]),
      [['song:1', '1', 'original']],
      quote,
    );
  }
  const { exact, candidates } = found('what I assume you will assume');
  assert.deepEqual(exact, []);
  assert.deepEqual(
    candidates.map((m) => [m.id, m.text]),
    [['song:1', 'original']],
  );
});

test('a unit found by its passages alone gives the one that holds the quote', () => {
  const { exact } = seed().check('smoke of my own breath');
  assert.deepEqual(
    exact.map((m) => [m.id, m.ref, m.text]),
    [['song:4', '2', 'original']],
  );
});

test('a text that holds every piece of a quote, but not the quote, is no exact match', () => {
  const { exact, candidates } = seed().check('shall assume you shall assume');
  assert.deepEqual(exact, []);
  assert.deepEqual([candidates[0].id, candidates[0].score], ['song:1', 0.99]);
});

test('work narrows the search and rejects unknown or ambiguous works', () => {
  const service = seed();
  assert.deepEqual(service.check('to act without acting', 'Ecclesiastes').exact, []);
  assert.equal(service.check('to act without acting', 'tao te ching').exact[0].id, 'tao:228');
  assert.throws(() => service.check('to act without acting', 'Plato'), /No work matches "Plato"/);
  assert.throws(() => service.check('to act without acting', 'e'), /matches several works/);
  assert.throws(() => service.check('德。'), QuoteError);
});

test('a transcription goes back to the Devanagari it was made from', () => {
  for (const word of ['कुङ्कुमासवपरीमरन्दयोः', 'ऋषिभिः', 'एतस्मिंस्तत्', 'इदम्', 'औपनिषदः']) {
    assert.equal(toDevanagari(romanizeSanskrit(word)), word);
  }
});
