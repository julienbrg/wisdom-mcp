import { readFileSync } from 'node:fs';
import { cached } from '../cache.js';
import { squash, type SourceText } from './source.js';

const COMMIT = '462c722e0323e05641aea2eee8cdf1e27303d939';
const REPOSITORY = 'simondschweitzer/aed-tei';

/** A stretch of a text, from its first sentence to its last, counted from 1. */
type Division = [unit: string, text: string, first: number, last: number];

const MARKS: Record<string, [open: string, close: string]> = {
  defective: ['(', ')'],
  omitted: ['〈', '〉'],
  lost: ['[', ']'],
  surplus: ['{', '}'],
  unclear: ['⸮', '?'],
  damage: ['⸢', '⸣'],
};

const bodyOf = (tei: string) =>
  tei.slice(tei.indexOf('<body>')).replace(/<note\b[\s\S]*?<\/note>/g, '');

/**
 * A piece of a text of the Thesaurus Linguae Aegyptiae in transliteration, with its marks for what
 * is restored, corrected or damaged. Suffixes join the word before them. The source marks with the
 * same empty gap a break in the papyrus and, between two words, a second reading of the first one.
 */
function transliteration(piece: string): string {
  const open: string[] = [];
  const text = piece
    .replace(/\s+/g, ' ')
    .replace(
      /-<supplied reason="omitted"><supplied reason="defective">[^<]*<\/supplied><\/supplied>-/g,
      '〈...〉',
    )
    .replace(/(?<=<\/w> ?)<gap[^>]*> ?(?=<w[ >])/g, ' / ')
    .replace(/<(\/?)(\w+)([^>]*?)(\/?)>/g, (_, closing, tag, attributes, empty) => {
      if (tag === 'gap') return ' [...] ';
      if (empty || !/^(?:supplied|surplus|unclear|damage)$/.test(tag)) return '';
      if (closing) return open.pop()!;
      const marks = MARKS[attributes.match(/reason="(\w+)"/)?.[1] ?? tag];
      open.push(marks[1]);
      return marks[0];
    });
  return squash(text)
    .replace(/ (?=[([{〈⸮⸢]*=)/g, '')
    .replace(/\]( ?)\[|〉( ?)〈/g, '$1$2')
    .replace(/\]=\[|〉=〈/g, '=');
}

export const tlaSentences = (tei: string) =>
  [...bodyOf(tei).matchAll(/<s [^>]*>([\s\S]*?)<\/s>/g)].map(([, s]) => transliteration(s));

/** The lines of a text as its papyrus has them: "4.1" is the first one of its column 4. */
export const tlaLines = (tei: string) =>
  new Map(
    [...bodyOf(tei).matchAll(/<lb n="\[([\d.]+)\]"\/>([\s\S]*?)(?=<lb n|<\/body>)/g)].map(
      ([, line, words]) => [line, transliteration(words)],
    ),
  );

const LICENSE = 'CC BY-SA 4.0 (Thesaurus Linguae Aegyptiae, AED-TEI)';

const load = async (id: string, cacheDir: string) =>
  (
    await cached(
      cacheDir,
      `aed-tei-${id}.xml`,
      `https://raw.githubusercontent.com/${REPOSITORY}/${COMMIT}/files/${id}.xml`,
    )
  ).toString('utf-8');

const link = (id: string) => `https://github.com/${REPOSITORY}/blob/${COMMIT}/files/${id}.xml`;

/** Works translated line by line. */
const BY_LINE: Record<string, string> = {
  'instruction-of-amenemope': '5JO44VJZERAB3HQUHMFSMNXH6I',
};

export async function loadTla(workId: string, cacheDir: string): Promise<SourceText> {
  const byLine = BY_LINE[workId];
  if (byLine) {
    const lines = [...tlaLines(await load(byLine, cacheDir))];
    const units = new Map(lines.map(([line, body]) => [line, { body, url: link(byLine) }]));
    return { license: LICENSE, units };
  }
  const divisions = JSON.parse(
    readFileSync(new URL(`../../../data/divisions/${workId}.json`, import.meta.url), 'utf-8'),
  ) as Division[];
  const texts = new Map<string, string[]>();
  const units: SourceText['units'] = new Map();
  for (const [unit, id, first, last] of divisions) {
    if (!texts.has(id)) texts.set(id, tlaSentences(await load(id, cacheDir)));
    const sentences = texts.get(id)!.slice(first - 1, last);
    if (sentences.length !== last - first + 1)
      throw new Error(`${workId} ${unit}: no sentences ${first} to ${last} in ${id}`);
    units.set(unit, { body: sentences.join('\n'), url: link(id) });
  }
  return { license: LICENSE, units };
}
