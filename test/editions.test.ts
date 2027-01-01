import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cutText, gutenbergText, loadEdition } from '../dist/corpus/originals/editions.js';

test('gutenberg: lines become paragraphs, but for verse, without the preamble or licence', () => {
  const raw = [
    'Title: A Book',
    '',
    '*** START OF THE PROJECT GUTENBERG EBOOK A BOOK ***',
    '',
    'Un paragraphe sur',
    'deux lignes.',
    '',
    '  Un vers,',
    '  puis un autre.',
    '',
    '*** END OF THE PROJECT GUTENBERG EBOOK A BOOK ***',
    '',
    'Licence',
  ].join('\r\n');
  assert.equal(gutenbergText(raw), 'Un paragraphe sur deux lignes.\nUn vers,\npuis un autre.');
});

test('editions: units are cut at their opening words, over a line break, and headings left out', () => {
  const text = 'Titre\nUn début.\nDeux\nmots ici.\nTitre\nLa fin.';
  const units = cutText('w', text, [
    ['1', 'Un début'],
    ['2', 'Deux mots'],
    [null, 'Titre'],
    ['1', 'La fin'],
  ]);
  assert.deepEqual(
    [...units].map(([unit, { body, from }]) => [unit, body, from]),
    [
      ['1', 'Un début.\nLa fin.', 6],
      ['2', 'Deux\nmots ici.', 16],
    ],
  );
});

test('editions: opening words that are not found in order fail', () => {
  const cuts: [string, string][] = [
    ['1', 'fin'],
    ['2', 'début'],
  ];
  assert.throws(() => cutText('w', 'début, fin', cuts), /w: 2 not found: début/);
});

test('corpus hermeticum: the Greek of each editor, and the Latin of the Asclepius', async () => {
  const { units } = await loadEdition('corpus-hermeticum', '');
  const scan = (unit: string) => {
    const { body, url, language } = units.get(unit)!;
    return [body.split(' ').slice(0, 3).join(' '), url.split('/').at(-1), language];
  };
  assert.deepEqual(['1.1', '2.1', '16.5', 'Asclepius 24'].map(scan), [
    ['Ἐννοίας μοί ποτε', 'poimandresstudie00reituoft', undefined],
    ['Πᾶν τὸ κινούμενον,', 'MN40039ucmf_5', undefined],
    ['οὕτω γὰρ οὐρανὸν', 'poimandresstudie00reituoft', undefined],
    ['Asclep. Statuas, dicis,', 'lapuleiimadaure00hildgoog', 'lat'],
  ]);
});
