import { dehyphenator } from '../english.js';
import { normalize } from '../normalize.js';
import type { Segment } from '../references.js';
import type { Work } from '../works.js';
import type { Original } from './index.js';

// The second volume of a work whose source is the first.
const VOLUME_TWO: Record<string, (unit: string) => string | undefined> = {
  'principles-of-psychology': (unit) =>
    parseInt(unit, 10) > 16 ? 'https://www.gutenberg.org/ebooks/57634' : undefined,
};

const CLOSED = /[.!?:;…—][^\p{L}\p{N}]*$/u;
const HYPHENED = /\p{L}[-¬]$/u;

/**
 * The originals of a work written in English: each unit's own passages, one per line, with the
 * sentences and words that a page break cuts in two joined again.
 */
export function englishOriginals(work: Work, segments: Segment[]): Original[] {
  const quotable = segments.filter((s) => !s.apparatus);
  const rejoin = dehyphenator(quotable.map((s) => s.text));
  const units = new Map<string, { body: string; verse: boolean }>();
  for (const s of quotable) {
    const body = normalize(s.text, s.verse);
    const before = units.get(s.refUnit!);
    let joined = body;
    if (before) {
      const cut = !before.verse && !s.verse && !CLOSED.test(before.body);
      joined = `${before.body}${cut && !HYPHENED.test(before.body) ? ' ' : '\n'}${body}`;
      if (cut) joined = rejoin(joined);
    }
    units.set(s.refUnit!, { body: joined, verse: !!s.verse });
  }
  return [...units].map(([refUnit, { body }]) => ({
    refUnit,
    parts: [{ unit: refUnit, body }],
    body,
    sourceUrl: VOLUME_TWO[work.id]?.(refUnit) ?? work.source,
    license: work.license!,
  }));
}
