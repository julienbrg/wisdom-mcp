import { readFileSync } from 'node:fs';
import { cached } from '../cache.js';
import { correct, loadCorrections } from './corrections.js';
import { markupText } from './markup.js';
import { squash, type SourceText } from './source.js';

interface Page {
  file: string;
  url: string;
  /** Where to read the page, when the file itself is not the place. */
  link?: string;
  /** Kept in `data/originals`, as no text of the scan at `url` can be downloaded clean. */
  kept?: true;
  /** Where it is not the work's. */
  language?: string;
}

interface Edition {
  license: string;
  pages: Page[];
  /** The page's text, one paragraph or line of verse per line. */
  text(raw: string): string;
  /** Misprints and misreadings in `data/corrections/<work>.json`, by unit. */
  corrected?: boolean;
}

/** Where each unit starts, by its opening words; with no unit, the text is left out. */
type Cut = [unit: string | null, at: string];

const gutenberg = (...ids: number[]) => ({
  license: 'Public domain in the USA (Project Gutenberg)',
  pages: ids.map((id) => ({
    file: `gutenberg-${id}.txt`,
    url: `https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`,
    link: `https://www.gutenberg.org/ebooks/${id}`,
  })),
});

const SITES = { es: 'Spanish', fr: 'French', it: 'Italian', la: 'Latin' };

const wikisource = (language: keyof typeof SITES, ...titles: string[]) => ({
  license: `CC BY-SA 4.0 (${SITES[language]} Wikisource)`,
  pages: titles.map((title) => ({
    file: `wikisource-${language}-${title.replace(/[^\p{L}\p{N}]+/gu, '-')}.html.json`,
    url: `https://${language}.wikisource.org/w/api.php?action=parse&format=json&formatversion=2&prop=text&page=${encodeURIComponent(title)}`,
    link: `https://${language}.wikisource.org/wiki/${encodeURI(title.replace(/ /g, '_'))}`,
  })),
});

/** A Wikisource page as it reads, without its header, page numbers, side heads and notes. */
function wikisourceText(raw: string): string {
  const { parse } = JSON.parse(raw) as { parse: { text: string } };
  return markupText(
    parse.text,
    (tag, attributes) =>
      /^(?:style|script)$/.test(tag) ||
      /noexport|noprint|pagenum|numeropagina|metadata|\breference|sidenote|titulusHeader|ws-data|mw-editsection/.test(
        attributes,
      ) ||
      /display:\s*none|float:\s*right/.test(attributes),
  ).replace(/\u00ad/g, '');
}

/** Lines joined into paragraphs, but for the blocks of indented lines, which are verse. */
const paragraphs = (text: string) =>
  text
    .split(/\n\s*\n/)
    .filter((b) => b.trim())
    .map((block) => {
      const lines = block.split('\n').filter((l) => l.trim());
      return lines.length > 1 && lines.every((l) => /^\s/.test(l))
        ? lines.map(squash).join('\n')
        : squash(block);
    })
    .join('\n');

/** A Project Gutenberg text without its preamble and licence. */
export function gutenbergText(raw: string): string {
  const [, body] = raw
    .replace(/\r/g, '')
    .match(/^\*\*\* ?START OF [^\n]*\n([\s\S]*?)^\*\*\* ?END OF /m) ?? ['', ''];
  return paragraphs(body);
}

/**
 * The Essais in their own spelling. Each file prints them first, indented, then a modern version at
 * the margin. Three spaces in a line mark a new subject.
 */
function essaisText(raw: string): string {
  const [, essais] = raw
    .replace(/\r/g, '')
    .match(/^( {2}LIVRE [^\n]*\n(?: {2}\(_Suite.*\n)?\s+CHAPITRE [\s\S]*?)^\S/m) ?? ['', ''];
  return paragraphs(
    essais
      .replace(/^ {2}/gm, '')
      .replace(/^CHAPITRE .*\s+_[^_]*_/gm, '')
      .replace(/^(?:LIVRE |FIN D|\(_Suite).*$/gm, '')
      .replace(/(?<=\S) {3}(?=\S)/g, '\n\n'),
  ).replace(/[_=]/g, '');
}

const SKS = 'kb-dk/SKS_tei/27a6b110c24e97b381e010595b50f3ca3d4ca8c9/data/v1.9';

const sks = (work: string): Page => ({
  file: `sks-${work}.xml`,
  url: `https://raw.githubusercontent.com/${SKS}/${work}/txt.xml`,
  link: `https://github.com/${SKS.replace('SKS_tei/', 'SKS_tei/blob/')}/${work}/txt.xml`,
});

/** A text of Søren Kierkegaards Skrifter, corrected, without its headings, variants and notes. */
const sksText = (raw: string) =>
  markupText(raw, (tag) =>
    /^(?:teiheader|head|fw|note|rdg|witdetail|orig|sic|del|expan|figure)$/.test(tag),
  );

const archive = (item: string, file: string): Edition => ({
  license: 'Public domain (archive.org)',
  pages: [{ file, url: `https://archive.org/details/${item}`, kept: true }],
  text: (raw) => raw,
});

// Both works of Saunders' translation come from this one book. Its footnotes are indented by two
// spaces, its verse by four.
const SCHOPENHAUER: Edition = {
  ...gutenberg(47406),
  text: (raw) =>
    gutenbergText(raw.replace(/\r/g, '').replace(/^ {2}\S.*\n(?: {2,}\S.*\n)*/gm, ''))
      .replace(/\[[A-Z]\]|[_*=]/g, '')
      .replace(/^(?:Kapitel [IV]+\.\n.*|[A-D]\. .*)\n/gm, '')
      .replace(/^\d+\. /gm, ''),
};

// The numbers of maxims and sections stand on lines of their own.
const EDITIONS: Record<string, Edition> = {
  'maxims-la-rochefoucauld': {
    ...gutenberg(14913),
    text: (raw) => gutenbergText(raw).replace(/^\d+\n|_/gm, ''),
  },
  'beyond-good-and-evil': {
    ...gutenberg(7204),
    text: (raw) =>
      gutenbergText(raw)
        .replace(/^\d+(?: a)?\.\s/gm, '')
        .replace(/_/g, ''),
  },
  'thus-spake-zarathustra': {
    ...gutenberg(7205),
    text: (raw) => gutenbergText(raw).replace(/_/g, ''),
  },
  'art-of-worldly-wisdom': {
    ...wikisource(
      'es',
      ...[
        'Al lector',
        ...Array.from({ length: 12 }, (_, i) => `Aforismos (${25 * i + 1}-${25 * (i + 1)})`),
      ].map((page) => `Oráculo manual y arte de prudencia/${page}`),
    ),
    text: (raw) =>
      wikisourceText(raw)
        .replace(/^(?:Al lector|🙝🙟)(?:\n|$)/gm, '')
        .replace(/^\d+\. /gm, ''),
  },
  // Every heading stands on a line of its own.
  ethics: {
    ...wikisource(
      'la',
      'Ethica/Pars prima - De Deo',
      'Ethica/Pars secunda - De natura et origine mentis',
      'Ethica/Pars tertia - De origine et natura affectuum',
      'Ethica/Pars quarta - De servitute humana seu de affectuum viribus',
      'Ethica/Pars quinta - De potentia intellectus seu de libertate humana',
    ),
    text: (raw) =>
      wikisourceText(raw).replace(/^(?:(?!.*\p{Ll}{2}).*|Finis \p{Lu}.*)(?:\n|$)/gmu, ''),
    corrected: true,
  },
  'the-prince': {
    ...wikisource(
      'it',
      'Il Principe/Dedica',
      ...'I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI XVII XVIII XIX XX XXI XXII XXIII XXIV XXV XXVI'
        .split(' ')
        .map((n) => `Il Principe/Capitolo ${n}`),
      'Descrizione del modo tenuto dal Duca Valentino nello ammazzare Vitellozzo Vitelli, Oliverotto da Fermo, il Signor Pagolo e il duca di Gravina Orsini',
      'La vita di Castruccio Castracani da Lucca',
    ),
    text: (raw) =>
      wikisourceText(raw)
        .replace(
          /^[\s\S]*?(?:CAPITOLO [IVXL]+\.\n.*|DE’ MEDICI\.|\nNICCOLÒ MACHIAVELLI\.|SUOI AMICISSIMI\.)\n/,
          '',
        )
        .replace(/^E\nRa /, 'Era '),
  },
  // Headings are the short lines; the first letters are set apart as drop capitals.
  utopia: {
    ...wikisource(
      'la',
      'Utopia/Liber I',
      ...[
        'De Utopiensium insula',
        'De urbibus, ac nominatim de Amauroto',
        'De magistratibus',
        'De artificiis',
        'De commerciis mutuis',
        'De peregrinatione Utopiensium',
        'De seruis',
        'De re militari',
        'De religionibus Utopiensium',
      ].map((chapter) => `Utopia/Liber II/${chapter}`),
    ),
    text: (raw) =>
      wikisourceText(raw)
        .replace(/^.{0,199}(?:\n|$)/gm, '')
        .replace(/^(\p{Lu}) (\p{L})(?=(\p{Ll})?)/u, (_, a: string, b: string, low?: string) =>
          low ? a + b.toLowerCase() : a + b,
        ),
    corrected: true,
  },
  'praise-of-folly': {
    ...wikisource('la', 'Moriae encomium'),
    text: (raw) => wikisourceText(raw).replace(/^\P{Ll}*(?:\n|$)/gmu, ''),
    corrected: true,
  },
  'wisdom-of-life': SCHOPENHAUER,
  'counsels-and-maxims': SCHOPENHAUER,
  kierkegaard: {
    license: 'CC0 1.0 (Søren Kierkegaards Skrifter)',
    pages: ['ee1', 'slv', 'fb', 'ic', 'oi1', 'oi2', 'oi4', 'oi5', 'oi6', 'oi7', 'oi8', 'oi9'].map(
      sks,
    ),
    text: sksText,
  },
  'essays-of-montaigne': { ...gutenberg(48529, 49168, 58801), text: essaisText },
  // Migne's text, with its sections numbered through each book. He opens books and chapters with a
  // summary, and cites the Bible and the classics in brackets.
  confessions: {
    ...wikisource(
      'la',
      ...Array.from({ length: 13 }, (_, i) => `Confessiones (ed. Migne)/${i + 1}`),
    ),
    text: (raw) =>
      wikisourceText(raw)
        .replace(/^[\s\S]*?\s(?=1\. \p{Lu})/u, '')
        .replace(/^CAPUT .*?\. (?=\d+\. \p{Lu})/gmu, '')
        .replace(/^(?:CAPUT .*\n|\d+\. )/gm, '')
        .replace(
          /\s*[([](?:(?:1|I{1,3}) )?(?:Job|Jacobi|Josue|Osee|Cicero|Sallustius|In Eunucho|\p{Lu}\p{Ll}+\.)[^()[\]]*[)\]]/gu,
          '',
        )
        .replace(/(?<=\() | (?=\))/g, ''),
  },
  // Every paragraph is numbered, but for two that go on with the one before.
  'imitation-of-christ': {
    ...wikisource('la', ...['I', 'II', 'III', 'IV'].map((n) => `De imitatione Christi/${n}`)),
    text: (raw) =>
      wikisourceText(raw)
        .replace(/^[\s\S]*?^(?=1\. )/m, '')
        .replace(/^(?:Ch?ap\. .*|Oratio (?:ad|pro|contra) .*|Liber [IV]+)(?:\n|$)/gm, '')
        .replace(/^\d+\. ?/gm, ''),
  },
  // Brunschvicg's text. The number of a fragment is a heading, with the page of the manuscript.
  pensees: {
    ...wikisource(
      'fr',
      ...'I II-1 II-2 III IV V VI VII VIII IX X XI XII XIII XIV'
        .split(' ')
        .map((n) => `Pensées (Pascal, éd. Brunschvicg)/Pensées/Section ${n}`),
    ),
    text: (raw) => wikisourceText(raw.replace(/<(h[1-6])\b.*?<\/\1>/g, '')),
  },
  // Bugge's text of the Codex Regius, whose letters it keeps. Each stanza is a row of a table.
  havamal: {
    license: "Public domain (Sophus Bugge's edition, 1867)",
    pages: [{ file: 'bugge-havamal.html', url: 'http://etext.old.no/Bugge/havamal.html' }],
    text: (raw) =>
      raw
        .split('<tr valign=top>')
        .slice(2)
        .map((row) => markupText(row.slice(row.indexOf('<td nowrap>')), () => false))
        .join('\n'),
  },
  // Smith's text, read from the pages, without the marks of the notes. Brackets hold what Smith
  // leaves out for the metre, parentheses what Smith adds.
  gathas: {
    ...archive('studiesinsyntaxo00smit', 'gathas.txt'),
    license: "Public domain in the USA (Maria Wilkins Smith's edition, 1929)",
  },
  // Read from the pages of the Nuremberg print of 1541, with its abbreviations written out.
  'emerald-tablet': archive('inhocvoluminede00garlgoog', 'emerald-tablet.txt'),
  // The texts Mead translates: Parthey's of 1854 for II-XII and XIV, Reitzenstein's of 1904 for I,
  // XIII and XVI-XVIII, and Hildebrand's Latin of the Asclepius. Read from the scans by OCR, and
  // checked against their pages.
  'corpus-hermeticum': {
    license: 'Public domain (archive.org)',
    pages: [
      {
        file: 'corpus-hermeticum-parthey.txt',
        url: 'https://archive.org/details/MN40039ucmf_5',
        kept: true,
      },
      {
        file: 'corpus-hermeticum-reitzenstein.txt',
        url: 'https://archive.org/details/poimandresstudie00reituoft',
        kept: true,
      },
      {
        file: 'corpus-hermeticum-hildebrand.txt',
        url: 'https://archive.org/details/lapuleiimadaure00hildgoog',
        kept: true,
        language: 'lat',
      },
    ],
    text: (raw) => raw,
  },
  'interior-castle': archive('lasmoradas00tereuoft', 'interior-castle.txt'),
  'dark-night-of-the-soul': archive('obrasdelmisticod02john', 'dark-night-of-the-soul.txt'),
  // Cressy's edition of 1670, from the Paris manuscript, without its marginal glosses.
  'revelations-of-divine-love': {
    license: 'CC0 1.0 (EEBO-TCP)',
    pages: [
      {
        file: 'eebo-B20816.xml',
        url: 'https://raw.githubusercontent.com/textcreationpartnership/B20816/master/B20816.xml',
        link: 'https://github.com/textcreationpartnership/B20816/blob/master/B20816.xml',
      },
    ],
    text: (raw) =>
      markupText(raw.slice(raw.indexOf('<div n="1" type="chapter">')), (tag) =>
        /^(?:head|note|gap|label|closer|trailer)$/.test(tag),
      )
        .replace(/ſ/g, 's')
        .replace(
          /^([A-Z])([A-Z]+)(?=[a-z])/gm,
          (_, first: string, rest: string) => first + rest.toLowerCase(),
        ),
    corrected: true,
  },
  'theosophy-steiner': archive('rudolf-steiner-ga-009', 'theosophy-steiner.txt'),
  'story-of-my-life-steiner': archive('rudolf-steiner-ga-028', 'story-of-my-life-steiner.txt'),
};

/** The text of each page of a work's edition. */
async function editionTexts(workId: string, cacheDir: string): Promise<string[]> {
  const edition = EDITIONS[workId];
  const texts: string[] = [];
  for (const { file, url, kept } of edition.pages) {
    const raw = kept
      ? readFileSync(new URL(`../../../data/originals/${file}`, import.meta.url))
      : await cached(cacheDir, file, url);
    texts.push(edition.text(raw.toString('utf-8')));
  }
  return texts;
}

/**
 * The text cut where each unit starts, every one of which must be found, in order, over any line
 * break. A unit cut twice has both pieces.
 */
export function cutText(
  workId: string,
  text: string,
  cuts: Cut[],
): Map<string, { body: string; from: number }> {
  const flat = text.replace(/\n/g, ' ');
  let cursor = 0;
  const starts = cuts.map(([unit, at]) => {
    const from = flat.indexOf(at, cursor);
    if (from < 0) throw new Error(`${workId}: ${unit ?? 'cut'} not found: ${at}`);
    cursor = from + 1;
    return { unit, from };
  });
  const units = new Map<string, { body: string; from: number }>();
  starts.forEach(({ unit, from }, i) => {
    if (unit === null) return;
    const body = text.slice(from, starts[i + 1]?.from).trim();
    const before = units.get(unit);
    if (before) before.body += `\n${body}`;
    else units.set(unit, { body, from });
  });
  return units;
}

export async function loadEdition(workId: string, cacheDir: string): Promise<SourceText> {
  const { license, pages, corrected } = EDITIONS[workId];
  const texts = await editionTexts(workId, cacheDir);
  const cuts = JSON.parse(
    readFileSync(new URL(`../../../data/divisions/${workId}.json`, import.meta.url), 'utf-8'),
  ) as Cut[];
  const corrections = corrected ? loadCorrections(workId) : {};
  let end = 0;
  const ends = texts.map((t) => (end += t.length + 1));
  const units = [...cutText(workId, texts.join('\n'), cuts)].map(([unit, { body, from }]) => {
    const page = pages[ends.findIndex((e) => from < e)];
    return [
      unit,
      {
        body: correct(unit, body, corrections),
        url: page.link ?? page.url,
        language: page.language,
      },
    ] as const;
  });
  return { license, units: new Map(units) };
}
