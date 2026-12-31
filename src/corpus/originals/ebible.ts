import { cached } from '../cache.js';
import { correct, loadCorrections } from './corrections.js';
import { decodeEntities, squash, type SourceText } from './source.js';

// Each work's book in Brenton's Septuagint, and its number of chapters.
const BOOKS: Record<string, { book: string; chapters: number }> = {
  'wisdom-of-solomon': { book: 'WIS', chapters: 19 },
};

const SITE = 'https://ebible.org/grcbrent';

/** The verses of a chapter's page, by their number. */
export function parseChapter(html: string): Map<string, string> {
  const verses = html.split(/<span class="verse" id="V(\d+)">[^<]*<\/span>/).slice(1);
  const out = new Map<string, string>();
  for (let i = 0; i < verses.length; i += 2)
    out.set(verses[i], squash(decodeEntities(verses[i + 1].replace(/<ul [\s\S]*|<[^>]+>/g, ' '))));
  return out;
}

export async function loadEbible(workId: string, cacheDir: string): Promise<SourceText> {
  const { book, chapters } = BOOKS[workId];
  const corrections = loadCorrections(workId);
  const units = new Map();
  for (let chapter = 1; chapter <= chapters; chapter++) {
    const page = `${book}${String(chapter).padStart(2, '0')}.htm`;
    const url = `${SITE}/${page}`;
    const html = (await cached(cacheDir, `ebible-grcbrent-${page}`, url)).toString();
    for (const [verse, body] of parseChapter(html)) {
      const unit = `${chapter}:${verse}`;
      units.set(unit, { body: correct(unit, body, corrections), url: `${url}#V${verse}` });
    }
  }
  return {
    license: 'Public domain (eBible.org, Brenton’s Septuagint, misprints corrected)',
    units,
  };
}
