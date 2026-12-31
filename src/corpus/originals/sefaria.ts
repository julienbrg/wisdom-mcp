import { cached } from '../cache.js';
import { correct, loadCorrections } from './corrections.js';
import { decodeEntities, squash, type SourceText } from './source.js';

const API = 'https://www.sefaria.org/api/v3/texts';

const MAM = 'Miqra according to the Masorah';

interface Book {
  book: string;
  version: string;
  /** What to drop from its markup. */
  drop?: RegExp;
  /** The version's language, if not Hebrew. */
  language?: string;
  /** A book in several sections, each with the prefix of its units. */
  sections?: Record<string, string>;
  corrected?: boolean;
}

const BOOKS: Record<string, Book> = {
  ecclesiastes: { book: 'Ecclesiastes', version: MAM },
  job: { book: 'Job', version: MAM },
  proverbs: { book: 'Proverbs', version: MAM },
  psalms: { book: 'Psalms', version: MAM },
  // Torat Emet cites verses in brackets, and runs the saying recited after a chapter into 6:11.
  'pirkei-avot': {
    book: 'Pirkei_Avot',
    version: 'Torat Emet 357',
    drop: /\s*\([^()<>]*\)|<br><br>[\s\S]*$/g,
  },
  // Munk's Arabic, in Hebrew letters.
  'guide-for-the-perplexed': {
    book: 'Guide_for_the_Perplexed',
    version: 'Judeo Arabic, Paris, 1856 [jrb]',
    language: 'arabic',
    sections: {
      'Letter ': 'Letter_to_R_Joseph_son_of_Judah',
      'Preface ': 'Prefatory_Remarks',
      '1 Introduction ': 'Part_1,_Introduction',
      '1.': 'Part_1',
      '2 Introduction ': 'Part_2,_Introduction',
      '2.': 'Part_2',
      '3 Introduction ': 'Part_3,_Introduction',
      '3.': 'Part_3',
    },
    corrected: true,
  },
};

interface Response {
  versions: { versionTitle: string; license: string; text: (string | string[])[] }[];
}

export function cleanVerse(html: string): string {
  return squash(
    decodeEntities(
      html
        .replace(/<span class="mam-spi-[^"]*">[^<]*<\/span>/g, '')
        .replace(/<br\s*\/?>/g, ' ')
        .replace(/<[^>]+>/g, ''),
    ),
  );
}

async function loadVersion(
  { book, version, language = 'hebrew' }: Book,
  file: string,
  cacheDir: string,
) {
  const url = `${API}/${encodeURIComponent(book)}?version=${encodeURIComponent(`${language}|${version}`)}`;
  const res = JSON.parse((await cached(cacheDir, file, url)).toString()) as Response;
  const [found] = res.versions;
  if (!found) throw new Error(`Sefaria has no ${version} for ${book}`);
  return found;
}

export async function loadSefaria(workId: string, cacheDir: string): Promise<SourceText> {
  const work = BOOKS[workId];
  if (!work) throw new Error(`${workId}: no Sefaria book`);
  const { drop, sections, corrected } = work;
  const corrections = corrected ? loadCorrections(workId) : {};
  const units = new Map();
  const add = (unit: string, html: string, at: string) =>
    units.set(unit, {
      body: correct(unit, cleanVerse(drop ? html.replace(drop, '') : html), corrections),
      url: `https://www.sefaria.org/${at}?lang=he`,
    });
  let license = '';
  for (const [prefix, section] of Object.entries(sections ?? { '': '' })) {
    const book = section ? `${work.book},_${section}` : work.book;
    const file = `sefaria-${[workId, section].filter(Boolean).join('-').replace(/,/g, '')}.json`;
    const found = await loadVersion({ ...work, book }, file, cacheDir);
    license = `${found.license} (Sefaria, ${found.versionTitle})`;
    found.text.forEach((chapter, c) => {
      if (typeof chapter === 'string') add(`${prefix}${c + 1}`, chapter, `${book}.${c + 1}`);
      else
        chapter.forEach((html, v) =>
          add(
            `${prefix}${c + 1}${sections ? '.' : ':'}${v + 1}`,
            html,
            `${book}.${c + 1}.${v + 1}`,
          ),
        );
    });
  }
  return { license, units };
}
