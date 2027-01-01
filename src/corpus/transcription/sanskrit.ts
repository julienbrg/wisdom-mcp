// IAST from Devanagari.
const VOWELS: Record<string, string> = {
  अ: 'a',
  आ: 'ā',
  इ: 'i',
  ई: 'ī',
  उ: 'u',
  ऊ: 'ū',
  ऋ: 'ṛ',
  ॠ: 'ṝ',
  ऌ: 'ḷ',
  ए: 'e',
  ऐ: 'ai',
  ओ: 'o',
  औ: 'au',
};
const SIGNS: Record<string, string> = {
  'ा': 'ā',
  'ि': 'i',
  'ी': 'ī',
  'ु': 'u',
  'ू': 'ū',
  'ृ': 'ṛ',
  'ॄ': 'ṝ',
  'ॢ': 'ḷ',
  'े': 'e',
  'ै': 'ai',
  'ो': 'o',
  'ौ': 'au',
};
const CONSONANTS: Record<string, string> = {
  क: 'k',
  ख: 'kh',
  ग: 'g',
  घ: 'gh',
  ङ: 'ṅ',
  च: 'c',
  छ: 'ch',
  ज: 'j',
  झ: 'jh',
  ञ: 'ñ',
  ट: 'ṭ',
  ठ: 'ṭh',
  ड: 'ḍ',
  ढ: 'ḍh',
  ण: 'ṇ',
  त: 't',
  थ: 'th',
  द: 'd',
  ध: 'dh',
  न: 'n',
  प: 'p',
  फ: 'ph',
  ब: 'b',
  भ: 'bh',
  म: 'm',
  य: 'y',
  र: 'r',
  ल: 'l',
  व: 'v',
  श: 'ś',
  ष: 'ṣ',
  स: 's',
  ह: 'h',
  ळ: 'ḷ',
};
const MARKS: Record<string, string> = {
  'ं': 'ṃ',
  'ः': 'ḥ',
  'ँ': 'm̐',
  ऽ: '’',
  '।': '|',
  '॥': '||',
  '्': '',
  '़': '',
};
const DIGITS = '०१२३४५६७८९';

export function romanizeSanskrit(text: string): string {
  let out = '';
  const chars = [...text];
  chars.forEach((c, i) => {
    if (CONSONANTS[c]) {
      const next = chars[i + 1] === '़' ? chars[i + 2] : chars[i + 1];
      out += CONSONANTS[c] + (next === '्' || (next && SIGNS[next]) ? '' : 'a');
    } else out += VOWELS[c] ?? SIGNS[c] ?? MARKS[c] ?? (DIGITS.includes(c) ? DIGITS.indexOf(c) : c);
  });
  return out;
}

const inverse = (...tables: Record<string, string>[]) =>
  Object.fromEntries(
    tables.flatMap((table) => Object.entries(table).map(([deva, latin]) => [latin, deva])),
  );
const FROM_VOWELS = inverse(VOWELS);
const FROM_SIGNS = inverse(SIGNS);
// The vowel ḷ is far more common in these texts than the consonant.
const FROM_CONSONANTS = { ...inverse(CONSONANTS), ḷ: undefined };
const FROM_MARKS = { ṃ: 'ं', ḥ: 'ः', m̐: 'ँ' };
const LETTERS = new RegExp(
  Object.keys({ ...FROM_MARKS, ...FROM_CONSONANTS, ...FROM_VOWELS })
    .sort((a, b) => b.length - a.length)
    .join('|'),
  'g',
);

/** Devanagari from a word in lowercase IAST; what is not a letter of it stays as it is. */
export function toDevanagari(word: string): string {
  let out = '';
  let open = false;
  let at = 0;
  for (const m of word.matchAll(LETTERS)) {
    const [letter] = m;
    if (m.index > at) {
      out += (open ? '्' : '') + word.slice(at, m.index);
      open = false;
    }
    at = m.index + letter.length;
    const consonant = (FROM_CONSONANTS as Record<string, string | undefined>)[letter];
    const mark = (FROM_MARKS as Record<string, string>)[letter];
    if (consonant) out += (open ? '्' : '') + consonant;
    else if (mark) out += mark;
    else out += open ? (letter === 'a' ? '' : FROM_SIGNS[letter]) : FROM_VOWELS[letter];
    open = !!consonant;
  }
  return out + (open ? '्' : '') + word.slice(at);
}
