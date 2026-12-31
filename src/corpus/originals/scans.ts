import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { cached } from '../cache.js';
import { decodeEntities, squash, type SourceText } from './source.js';

const SITE = 'https://bn.wikisource.org';
const API = `${SITE}/w/api.php?action=query&format=json&formatversion=2&prop=revisions&rvprop=ids|content&rvslots=main&revids=`;
const REQUEST = 50;
// The day and the place of writing, under many poems.
const DATE_LINES =
  /\n(?:(?:শান্তিনিকেতন|কলিকাতা|গিরিডি)\n)?(?:[০-৯]+ )?\S+ \[?১[২৩৯][০-৯]{2}\]?(?:\n.*){0,3}$/;
const SPACING = new Set(['gap', 'ফাঁক', 'dhr', 'rule', 'nop']);

type Sections = [from: string | null, to: string | null];
type Division = [unit: string, title: string, revisions: number[], sections?: Sections];

interface Revisions {
  query: {
    pages: { revisions: { revid: number; slots: { main: { content: string } } }[] }[];
  };
}

function template(inside: string): string {
  const [name, ...parameters] = inside.split('|');
  if (SPACING.has(name.trim().toLowerCase())) return ' ';
  const texts = parameters.filter((p) => !/^\s*\w+\s*=/.test(p));
  // A misprint, then its correction.
  const text = (name.toLowerCase() === 'sic' && texts[1]) || (texts[0] ?? '');
  return name.trim().startsWith('overfloat') ? `${text} ` : text;
}

function divide(page: string, edge: 'begin' | 'end', label: string): string[] {
  const parts = page.split(`<section ${edge}="${label}" />`);
  if (parts.length !== 2) throw new Error(`no section ${label} ${edge} on the page`);
  return parts;
}

/**
 * The text of consecutive scan pages, one verse per line, from and to a labelled section, without
 * the day and place of writing.
 */
export function scanText(pages: string[], [from, to]: Sections = [null, null]): string {
  const cut = pages.map((page, i) => {
    let text = page;
    if (to && i === pages.length - 1) text = divide(text, 'end', to)[0];
    if (from && i === 0) text = divide(text, 'begin', from)[1];
    return text;
  });
  let text = cut
    .join('\n')
    .replace(/<noinclude>[\s\S]*?<\/noinclude>/g, '')
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<[^>]*>/g, '');
  for (let previous = ''; previous !== text;) {
    previous = text;
    text = text.replace(/\{\{([^{}]*)\}\}/g, (_, inside: string) => template(inside));
  }
  return (
    decodeEntities(text)
      .replace(/'{2,}|[\ufeff\u200b]/g, '')
      // Some pages type the vowel sign o as its two halves, in the order they are read.
      .replace(/\u09be\u09c7/g, '\u09cb')
      .split('\n')
      .map((line) => squash(line.replace(/^[:\s]+/, '')))
      .filter((line) => line && !/^[০-৯]+$/.test(line))
      .join('\n')
      .replace(DATE_LINES, '')
  );
}

/**
 * The poems listed in `data/divisions/<work>.json`, with their page on Bengali Wikisource and the
 * revisions of the proofread scan pages it shows.
 */
export async function loadScans(workId: string, cacheDir: string): Promise<SourceText> {
  const divisions = JSON.parse(
    readFileSync(new URL(`../../../data/divisions/${workId}.json`, import.meta.url), 'utf-8'),
  ) as Division[];
  const ids = [...new Set(divisions.flatMap(([, , revisions]) => revisions))];
  const pages = new Map<number, string>();
  for (let i = 0; i < ids.length; i += REQUEST) {
    const batch = ids.slice(i, i + REQUEST);
    const list = batch.join('|');
    const hash = createHash('sha256').update(list).digest('hex').slice(0, 12);
    const raw = await cached(cacheDir, `bn-wikisource-${workId}-${hash}.json`, API + list);
    const { query } = JSON.parse(raw.toString('utf-8')) as Revisions;
    for (const { revisions } of query.pages)
      for (const { revid, slots } of revisions) pages.set(revid, slots.main.content);
  }
  const units: SourceText['units'] = new Map();
  for (const [unit, title, revisions, sections] of divisions) {
    const scans = revisions.map((id) => {
      const page = pages.get(id);
      if (!page) throw new Error(`${workId} ${unit}: no revision ${id} on Bengali Wikisource`);
      return page;
    });
    const url = `${SITE}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
    units.set(unit, { body: scanText(scans, sections), url });
  }
  return { license: 'CC BY-SA 4.0 (Bengali Wikisource)', units };
}
