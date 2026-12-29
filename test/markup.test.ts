import assert from 'node:assert/strict';
import { test } from 'node:test';
import { markupText } from '../dist/corpus/originals/markup.js';

test('markup: paragraphs and verse lines, without the elements left out', () => {
  const html =
    '<div><!-- c --><p>Un <i>texto</i>\n con<sup class="note">1 <b>x</b></sup> notas.</p>' +
    '<p>verso uno<br/>verso dos</p><img class="note"><p>a &amp; b</p></div>';
  assert.equal(
    markupText(html, (_, attributes) => attributes.includes('note')),
    'Un texto con notas.\nverso uno\nverso dos\na & b',
  );
});

test('markup: TEI verse lines and an empty element that is left out', () => {
  const tei = '<lg><l>En</l><l>To<pb n="2"/></l></lg><note/><p>Tre</p>';
  assert.equal(
    markupText(tei, (tag) => tag === 'note'),
    'En\nTo\nTre',
  );
});
