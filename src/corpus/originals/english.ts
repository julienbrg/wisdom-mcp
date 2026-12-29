import { normalize } from '../normalize.js';
import type { Segment } from '../references.js';
import type { Work } from '../works.js';
import type { Original } from './index.js';

// The second volume of a work whose source is the first.
const VOLUME_TWO: Record<string, (unit: string) => string | undefined> = {
  'principles-of-psychology': (unit) =>
    parseInt(unit, 10) > 16 ? 'https://www.gutenberg.org/ebooks/57634' : undefined,
  'treatise-on-cosmic-fire': (unit) =>
    /^(?:2D\.(?:II|III|IV)|2[EF]|3)/.test(unit)
      ? 'https://archive.org/details/treatiseoncosmic0002alic'
      : undefined,
};

/** What follows opening words in italics, which a file sets as a block of their own. */
const RUN_ON = /^[.,;:!?)](?! ?\.)/;

const CLOSED = /[.!?:;…—][^\p{L}\p{N}]*$/u;

/**
 * The originals of a work written in English: each unit's own passages, one per line, with the
 * sentences that a page break cuts in two joined again.
 */
export function englishOriginals(work: Work, segments: Segment[]): Original[] {
  const quotable = segments.filter((s) => !s.apparatus);
  const units = new Map<string, { body: string; verse: boolean }>();
  for (const s of quotable) {
    const body = normalize(s.text, s.verse);
    const before = units.get(s.refUnit!);
    let joined = body;
    if (before) {
      const cut = !before.verse && !s.verse && !CLOSED.test(before.body);
      joined = `${before.body}${RUN_ON.test(body) ? '' : cut ? ' ' : '\n'}${body}`;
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
