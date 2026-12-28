import type { Divisions } from './english.js';

const LOWER = /\p{Ll}/u;
const SMALL = /^(?:A|An|And|As|At|In|Its|Of|On|Or|The|To)$/;

/** A heading in capitals as a title: "THE OVER-SOUL" is "The Over-Soul". */
function titled(heading: string): string {
  return heading
    .replace(/[_.,:\s]+$/, '')
    .toLowerCase()
    .replace(/(^|[^\p{L}’'])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
    .replace(/(?<=[^:] )\p{L}+(?= )/gu, (w) => (SMALL.test(w) ? w.toLowerCase() : w));
}

const RULE = /^(?:[*\s]+|[-‐]+|\\|\[Illustration.*\])$/;

// Project Gutenberg's Emerson: a title, mottoes, then the title again over the essay. Mottoes
// quoted from others are signed or in quotation marks.
function emerson(start: RegExp, title: RegExp, end?: RegExp): Divisions {
  let essay = '';
  return {
    start,
    end,
    read(text) {
      const opens = text.match(title);
      if (opens && essay !== `${titled(opens[1])}, motto`)
        return { open: (essay = `${titled(opens[1])}, motto`) };
      if (RULE.test(text) || /^(?:\[1\]|A LECTURE READ|Next Volume)/.test(text)) return 'apparatus';
      if (!LOWER.test(text) && !text.endsWith(',')) {
        return { open: (essay = titled(text.replace(/^[IVX]+\. /, '').replace('NONIM', 'NOMIN'))) };
      }
      const quoted = essay.endsWith('motto') && /^[“"_]/.test(text);
      return quoted ? 'apparatus' : 'text';
    },
    join: (d, p) => (d.endsWith('motto') ? d : `${d} ${p}`),
  };
}

/** Each work's divisions, made anew for each reading, since they count as they go. */
export const ENGLISH: Record<string, () => Divisions> = {
  'emerson-essays-first-series': () =>
    emerson(/^HISTORY$|^I\. HISTORY$/, /^[IVX]+\. ([^\p{Ll}]+)$/u),

  'emerson-essays-second-series': () => emerson(/^THE POET\.$/, /^(?![IVX]+\. )([A-Z’ ,-]+\.)$/),
};
