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

/**
 * The sentences of a text of the Thesaurus Linguae Aegyptiae in transliteration, with its marks for
 * what is restored, corrected or damaged. Suffixes join the word before them.
 */
export function tlaSentences(tei: string): string[] {
  const body = tei.slice(tei.indexOf('<body>')).replace(/<note\b[\s\S]*?<\/note>/g, '');
  return [...body.matchAll(/<s [^>]*>([\s\S]*?)<\/s>/g)].map(([, sentence]) => {
    const open: string[] = [];
    const text = sentence
      .replace(/\s+/g, ' ')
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
  });
}

export async function loadTla(workId: string, cacheDir: string): Promise<SourceText> {
  const divisions = JSON.parse(
    readFileSync(new URL(`../../../data/divisions/${workId}.json`, import.meta.url), 'utf-8'),
  ) as Division[];
  const texts = new Map<string, string[]>();
  const units: SourceText['units'] = new Map();
  for (const [unit, id, first, last] of divisions) {
    if (!texts.has(id)) {
      const url = `https://raw.githubusercontent.com/${REPOSITORY}/${COMMIT}/files/${id}.xml`;
      const tei = await cached(cacheDir, `aed-tei-${id}.xml`, url);
      texts.set(id, tlaSentences(tei.toString('utf-8')));
    }
    const sentences = texts.get(id)!.slice(first - 1, last);
    if (sentences.length !== last - first + 1)
      throw new Error(`${workId} ${unit}: no sentences ${first} to ${last} in ${id}`);
    units.set(unit, {
      body: sentences.join('\n'),
      url: `https://github.com/${REPOSITORY}/blob/${COMMIT}/files/${id}.xml`,
    });
  }
  return { license: 'CC BY-SA 4.0 (Thesaurus Linguae Aegyptiae, AED-TEI)', units };
}
