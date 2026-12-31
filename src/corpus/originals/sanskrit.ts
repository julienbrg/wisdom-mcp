import { cached } from '../cache.js';
import { correct, loadCorrections } from './corrections.js';
import { markupText } from './markup.js';
import { decodeEntities, squash, type SourceText } from './source.js';

type Units = Iterable<readonly [unit: string, body: string]>;

interface Page {
  file: string;
  url: string;
  /** Where to read the page, when the file itself is not the place. */
  link?: string;
  license: string;
  units(raw: string): Units;
}

const GRETIL = 'https://gretil.sub.uni-goettingen.de/gretil/corpustei';

const gretil = (name: string, units: Page['units']): Page => ({
  file: `gretil-${name}.xml`,
  url: `${GRETIL}/sa_${name}.xml`,
  link: `${GRETIL}/transformations/html/sa_${name}.htm`,
  license: 'CC BY-NC-SA 4.0 (GRETIL)',
  units: (raw) => units(raw.slice(raw.indexOf('</teiHeader>'))),
});

const wikisource = (title: string, revision: number, units: Page['units']): Page => ({
  file: `sa-wikisource-${revision}.txt`,
  url: `https://sa.wikisource.org/w/index.php?action=raw&oldid=${revision}`,
  link: `https://sa.wikisource.org/wiki/${encodeURI(title.replace(/ /g, '_'))}`,
  license: 'CC BY-SA 4.0 (Sanskrit Wikisource)',
  units,
});

/** Lines with their dandas, whose slashes and other signs stand for them, but for the last one. */
function verse(text: string): string {
  return decodeEntities(text)
    .replace(/\/\/|&(?!\w+;)|\//g, '|')
    .split('\n')
    .map(squash)
    .filter(Boolean)
    .join('\n')
    .replace(/[\s|।॥]+$/, '');
}

/** Units that end with their number, as in "|| YS_1.1 ||", on which the text is split. */
export function numbered(text: string, number: RegExp, unit = (n: string) => n): Units {
  const pieces = text.split(number);
  return pieces.flatMap((piece, i) =>
    i % 2 ? [] : pieces[i + 1] ? [[unit(pieces[i + 1]), verse(piece)] as const] : [],
  );
}

const lines = (markup: string) =>
  markupText(markup, (tag) => /^(?:note|head|orig|teiheader)$/.test(tag));

/** The stanzas of a TEI text, by their id: "RV_1.001.01" is 1.1.1. */
export function stanzas(markup: string): Units {
  return [...markup.matchAll(/<lg xml:id="\w+?_([\d.]+)">([\s\S]*?)<\/lg>/g)].map(
    ([, id, lg]) => [id.split('.').map(Number).join('.'), verse(lines(lg))] as const,
  );
}

const WORKS: Record<string, Page[]> = {
  upanishads: [
    gretil('IzopaniSad-or-IzAvAsyopaniSadkANva-recension-comm', (body) =>
      [...body.matchAll(/<hi rend="bold">([^<]*?)\|\| IsUp_(\d+) \|\|/g)].map(
        ([, text, n]) => [`Isa ${n}`, verse(text)] as const,
      ),
    ),
    gretil('kathopaniSad', (body) =>
      numbered(
        lines(body).replace(/^(?:kaṭhopaniṣat|\/\/ iti .* vallī \/\/)\n/gm, ''),
        /\/\/ KaU_([\d.]+) \/\//,
        (n) => `Katha ${n}`,
      ),
    ),
    wikisource('केनोपनिषद्', 407400, (raw) =>
      raw
        .split(/^==.*खण्डः==$/m)
        .slice(1)
        .flatMap((khanda, i) => [
          ...numbered(
            khanda.replace(/<ref>.*?<\/ref>|<\/?poem>/g, ''),
            /॥ ([०-९]+) ॥/,
            (n) => `Kena ${i + 1}.${digits(n)}`,
          ),
        ]),
    ),
  ],
  'yoga-sutras': [
    gretil('pataJjali-yogasUtra', (body) => numbered(lines(body), /\|\| YS_([\d.]+) \|\|/)),
  ],
  'ashtavakra-gita': [gretil('aSTAvakragItA', stanzas)],
  vivekachudamani: [
    gretil('zaMkara-vivekacuDAmaNi', (body) =>
      numbered(lines(body).replace(/^vivekacuḍāmaṇi$/m, ''), /\/\/\s*(\d+)\s*(?:\/\/|\.)/),
    ),
  ],
  // The digits mark an accent, as the signs left out do.
  'rig-veda-hymns': [
    gretil('Rgveda-edAufrecht', (body) => stanzas(body.replace(/(?<=\p{L})[13](?!m̐)/gu, ''))),
  ],
};

function digits(devanagari: string): number {
  return +[...devanagari].map((d) => d.charCodeAt(0) - 0x966).join('');
}

const CORRECTED = new Set(['upanishads']);

export async function loadSanskrit(workId: string, cacheDir: string): Promise<SourceText> {
  const corrections = CORRECTED.has(workId) ? loadCorrections(workId) : {};
  const units: SourceText['units'] = new Map();
  for (const { file, url, link = url, license, units: read } of WORKS[workId]) {
    const raw = (await cached(cacheDir, file, url)).toString('utf-8');
    for (const [unit, body] of read(raw)) {
      if (units.has(unit)) throw new Error(`${workId}: ${unit} is there twice`);
      units.set(unit, { body: correct(unit, body, corrections), url: link, license });
    }
  }
  return { license: WORKS[workId][0].license, units };
}
