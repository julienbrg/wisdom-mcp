import { readFileSync } from 'node:fs';

type Corrections = Record<string, [wrong: string, right: string][]>;

export const loadCorrections = (workId: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../data/corrections/${workId}.json`, import.meta.url), 'utf-8'),
  ) as Corrections;

/**
 * A unit with its misreadings corrected, each of which must be found once, as whole words, over
 * any line break.
 */
export function correct(unit: string, body: string, corrections: Corrections): string {
  return (corrections[unit] ?? []).reduce((text, [wrong, right]) => {
    const pattern = wrong.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&').replace(/ /g, '\\s+');
    const parts = text.split(new RegExp(`(?<!\\w)${pattern}(?!\\w)`));
    if (parts.length !== 2) throw new Error(`${unit}: "${wrong}" found ${parts.length - 1} times`);
    return parts.join(right);
  }, body);
}
