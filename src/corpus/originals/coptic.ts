import { cached } from '../cache.js';
import { squash, type SourceText } from './source.js';

const COMMIT = 'e624efd798e3b49530472c7a4258db636222a826';
const PATH = 'thomas-gospel/thomas.gospel_TEI/thomas_gospel.xml';

/**
 * The sayings of Coptic Scriptorium's edition by number, 0 for the prologue, with a space between
 * its bound groups. The title that closes the codex, numbered as a new first verse, is left out.
 */
export function copticSayings(tei: string): Map<string, string> {
  const parts = tei.slice(tei.indexOf('<body>')).split(/<div1 n="(\d+)">/);
  const sayings = new Map<string, string>();
  for (let i = 1; i < parts.length; i += 2) {
    const verses = parts[i + 1].split('<p n="');
    const title = verses.findIndex((v, n) => n > 1 && v.startsWith('1"'));
    const groups = verses
      .slice(1, title < 0 ? undefined : title)
      .map((v) => v.slice(v.indexOf('>') + 1))
      .join('')
      .split('</phr>')
      .map((group) => group.replace(/<[^>]*>|\s/g, '').replace(/^\u0323/, ''));
    sayings.set(
      parts[i],
      squash(groups.join(' '))
        // A letter inserted above the line, marked as on a keyboard, a Latin o, and stray marks.
        .replaceAll('\\bⲉ/', 'ⲃⲉ')
        .replace(/o/g, 'ⲟ')
        .replace(/[:/]/g, ''),
    );
  }
  return sayings;
}

export async function loadCoptic(cacheDir: string): Promise<SourceText> {
  const site = 'https://github.com/CopticScriptorium/corpora';
  const tei = await cached(
    cacheDir,
    'coptic-scriptorium-thomas.xml',
    `https://raw.githubusercontent.com/CopticScriptorium/corpora/${COMMIT}/${PATH}`,
  );
  const url = `${site}/blob/${COMMIT}/${PATH}`;
  const units = [...copticSayings(tei.toString('utf-8'))].map(
    ([n, body]) => [n === '0' ? 'Prologue' : n, { body, url }] as const,
  );
  return { license: 'CC BY 4.0 (Coptic Scriptorium)', units: new Map(units) };
}
