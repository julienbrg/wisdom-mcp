// The Library of Congress's romanization table for Coptic (2014), which drops every diacritic but
// the diaeresis: https://www.loc.gov/catdir/cpso/romanization/coptic.pdf
const LETTERS: Record<string, string> = {
  ⲁ: 'a',
  ⲃ: 'b',
  ⲅ: 'g',
  ⲇ: 'd',
  ⲉ: 'e',
  ⲍ: 'z',
  ⲏ: 'ē',
  ⲑ: 'th',
  ⲓ: 'i',
  ⲕ: 'k',
  ⲗ: 'l',
  ⲙ: 'm',
  ⲛ: 'n',
  ⲝ: 'x',
  ⲟ: 'o',
  ⲡ: 'p',
  ⲣ: 'r',
  ⲥ: 's',
  ⲧ: 't',
  ⲩ: 'u',
  ⲫ: 'ph',
  ⲭ: 'ch',
  ⲯ: 'ps',
  ⲱ: 'ō',
  ϣ: 'š',
  ϥ: 'f',
  ϩ: 'h',
  ϫ: 'č',
  ϭ: 'ky',
  ϯ: 'ti',
  // Not in the table: the sign that joins ⲧ and ⲣ in "cross".
  ⳁ: 'tr',
};

export function romanizeCoptic(text: string): string {
  return (
    text
      .normalize('NFD')
      .replace(/\u2cef/g, 'ⲛ')
      .replace(/(?!\u0308)\p{M}|⳿/gu, '')
      // Two letters that would read as the one letter romanized with both.
      .replace(/(?<=ⲧ[\][]*)(?=ϩ)|(?<=ⲡ[\][]*)(?=[ϩⲥ])/g, 'ʹ')
      .replace(/\p{Script=Coptic}/gu, (c) => LETTERS[c] ?? c)
      .normalize('NFC')
  );
}
