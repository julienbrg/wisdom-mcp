import { readFileSync } from 'node:fs';
import { cached } from '../cache.js';
import { divided, loadOpenings, shankarabhashya, sribhashyaText } from './bhashya.js';
import { correct, loadCorrections } from './corrections.js';
import { markupText } from './markup.js';
import { decodeEntities, squash, type SourceText } from './source.js';

type Units = Iterable<readonly [unit: string, body: string]>;

interface Page {
  file: string;
  url: string;
  /** Where to read the page, when the file itself is not the place. */
  link?: string;
  /** Kept in `data/originals`, as no text of the scan at `url` can be downloaded clean. */
  kept?: true;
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

const wikisource = (
  title: string,
  revision: number,
  units: Page['units'],
  license = 'CC BY-SA 4.0 (Sanskrit Wikisource)',
): Page => ({
  file: `sa-wikisource-${revision}.txt`,
  url: `https://sa.wikisource.org/w/index.php?action=raw&oldid=${revision}`,
  link: `https://sa.wikisource.org/wiki/${encodeURI(title.replace(/ /g, '_'))}`,
  license,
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

/** The text without the page numbers of the edition, in brackets or not. */
const unpaged = (body: string) => lines(body.replace(/\(<hi[^>]*>[^<]*<\/hi>\)/g, ''));

/** The stanzas of a TEI text, by their id: "RV_1.001.01" is 1.1.1. */
export function stanzas(markup: string): Units {
  return [...markup.matchAll(/<lg xml:id="\w+?_([\d.]+)">([\s\S]*?)<\/lg>/g)].map(
    ([, id, lg]) => [id.split('.').map(Number).join('.'), verse(lines(lg))] as const,
  );
}

/** Verses by their number, and the prose of each chapter by the place of its paragraph: "1 §3". */
export function paragraphs(markup: string): Units {
  let chapter = '';
  let n = 0;
  const units: [unit: string, body: string][] = [];
  for (const [, tag, body] of markup.matchAll(/<(p|lg)>([\s\S]*?)<\/\1>/g)) {
    const text = unpaged(body);
    const title = text.match(/^Saddhp_(\d+): [^|]*[|\s]*/);
    const number = text.match(/\/\/ Saddhp_([\d.]+) \/\/$/);
    if (title) {
      [chapter, n] = [title[1], 0];
      // The opening prose of chapter 21 stands in the same paragraph as its title.
      const rest = text.slice(title[0].length);
      if (rest) units.push([`${chapter} §${++n}`, verse(rest)]);
    } else if (number) units.push([number[1], verse(text.slice(0, number.index))]);
    else if (tag === 'p') units.push([`${chapter} §${++n}`, verse(text)]);
  }
  return units;
}

/** The digits that mark an accent are dropped, but not the one of a lengthened "ī3m̐". */
export const unaccented = (markup: string): Units =>
  [...stanzas(markup)].map(
    ([unit, body]) => [unit, body.replace(/(?<=\p{L}\p{M}*)[13](?!m̐)/gu, '')] as const,
  );

/**
 * The verses of the Mahanirvana Tantra, set between rules with a commentary on them after each. A
 * slash stands for the candrabindu. Two verses have lost their number, each before the next one, and
 * 13.284 was run into 283.
 */
function tantra(raw: string): Units {
  const units = new Map<string, string>();
  let chapter = 0;
  let next = 1;
  let half = '';
  const numbers = raw.replace(
    /(शक्त्या पूजनमाचरेत् )।(\nततो निवेश्य[^॥]*)॥ २८३ ॥/,
    '$1॥ २८३ ॥$2॥ २८४ ॥',
  );
  for (const part of numbers.split(/\n_{10,}\s*\n/)) {
    const heading = part.match(/^\S+ोल्लासः$/m);
    if (heading) {
      chapter++;
      next = 1;
    }
    const pieces = part
      .slice(heading ? heading.index! + heading[0].length : 0)
      .replace(/^\s*\(पृ[^)]*\)/, '')
      .replace(/\./g, '')
      .replace(/\//g, '\u0901')
      .split(/॥\s*([०-९]+)\s*॥/);
    if (!pieces.some((n, i) => i % 2 && digits(n) === next)) continue;
    for (let i = 0; i + 1 < pieces.length; i += 2) {
      const n = digits(pieces[i + 1]);
      const [lost, ...rest] = pieces[i].split('॥');
      if (rest.length) units.set(`${chapter}.${n - 1}`, verse(lost));
      units.set(`${chapter}.${n}`, verse(half + (rest.length ? rest.join('॥') : lost)));
      half = '';
      next = n + 1;
    }
    half = pieces[pieces.length - 1].trim() && `${pieces[pieces.length - 1].trim()}\n`;
  }
  return units;
}

const headed = (raw: string): Units =>
  raw
    .split(/^# /m)
    .slice(1)
    .map((part) => {
      const end = part.indexOf('\n');
      return [part.slice(0, end), verse(part.slice(end))] as const;
    });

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
  'mahanirvana-tantra': [
    wikisource('महानिर्वाणतन्त्रम्', 415052, tantra, 'CC BY-NC 4.0 (Muktabodha M00049)'),
  ],
  'brahma-sutra-bhashya-thibaut': [gretil('bAdarAyaNa-brahmasUtra-comm', shankarabhashya)],
  'vedanta-sutras-ramanuja': (
    [
      ['प्रथमः भागः', 402845, /^1/],
      ['द्वितीयः भागः', 402846, /^[2-4]/],
    ] as const
  ).map(([part, revision, chapters]) =>
    wikisource(`श्रीभाष्यम्/${part}`, revision, (raw) =>
      divided(
        sribhashyaText(raw),
        loadOpenings('vedanta-sutras-ramanuja').filter(([unit]) => chapters.test(unit)),
      ),
    ),
  ),
  // Read from the page images: "# 12", then the verse, with a hyphen where a line ends within a word.
  'serpent-power': [
    {
      file: 'serpent-power.txt',
      url: 'https://archive.org/details/dli.ministry.06283',
      kept: true,
      license: 'Public domain (archive.org)',
      units: headed,
    },
  ],
  'rig-veda-hymns': [gretil('Rgveda-edAufrecht', unaccented)],
  bodhicaryavatara: [
    gretil('zAntideva-bodhicaryAvatAra', stanzas),
    gretil('zikSAsamuccayakArikA', (body) =>
      numbered(
        lines(body).replace(/^Śikṣāsamuccaya.*$/m, ''),
        /\/\/ Śsk_(\d+) \/\//,
        (n) => `Karika ${n}`,
      ),
    ),
  ],
  'lotus-sutra': [gretil('saddharmapuNDarIkasUtra', paragraphs)],
  'heart-sutra': (
    [
      ['vistara', /^Larger/],
      ['saMkSipta', /^Smaller/],
    ] as const
  ).map(([version, units]) =>
    gretil(`prajJApAramitAhRdayasUtra${version}mAtRkA`, (body) =>
      divided(
        unpaged(body),
        loadOpenings('heart-sutra').filter(([unit]) => units.test(unit)),
      ).map(([unit, text]) => [unit, verse(text)] as const),
    ),
  ),
};

function digits(devanagari: string): number {
  return +[...devanagari].map((d) => d.charCodeAt(0) - 0x966).join('');
}

const CORRECTED = new Set(['upanishads']);

export async function loadSanskrit(workId: string, cacheDir: string): Promise<SourceText> {
  const corrections = CORRECTED.has(workId) ? loadCorrections(workId) : {};
  const units: SourceText['units'] = new Map();
  for (const { file, url, link = url, kept, license, units: read } of WORKS[workId]) {
    const page = kept
      ? readFileSync(new URL(`../../../data/originals/${file}`, import.meta.url))
      : await cached(cacheDir, file, url);
    const raw = page.toString('utf-8');
    for (const [unit, body] of read(raw)) {
      if (units.has(unit)) throw new Error(`${workId}: ${unit} is there twice`);
      units.set(unit, { body: correct(unit, body, corrections), url: link, license });
    }
  }
  return { license: WORKS[workId][0].license, units };
}
