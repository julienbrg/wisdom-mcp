import { readFileSync } from 'node:fs';
import { isVerse } from './normalize.js';
import { correct, loadCorrections } from './originals/corrections.js';
import { squash } from './originals/source.js';
import type { Segment } from './references.js';

/** What a block does: opens a division, as a heading or with its text, is left out, or is text. */
type Step = { open: string | null; text?: true } | 'apparatus' | 'text';

/** Where a unit starts, by the opening words of a line; with no unit, the text is left out. */
type Cut = [unit: string | null, at: string];

/**
 * How a work written in English is divided. Its references are the author's own divisions, and
 * within one, the paragraphs counted from its start; with `whole`, a division is one unit.
 */
export interface Divisions {
  start: RegExp;
  end?: RegExp;
  /** Sections left out, from a heading of the first kind up to one of the second. */
  skip?: [RegExp, RegExp];
  /** Notes that run from a block of the first kind up to one of the second. */
  notes?: [RegExp, (text: string, raw: string) => boolean];
  read(text: string, raw: string): Step;
  whole?: boolean;
  /** The text that a division opens with, without its number. */
  opening?(text: string): string;
  /** What a block says, without what the edition or the file prints around it. */
  clean?(raw: string): string;
  /** The file breaks words at line ends. */
  hyphenated?: boolean;
  /** Misreadings in `data/corrections/<work>.json`, by block. */
  corrected?: boolean;
  /** Units in `data/divisions/<work>.json`, for a text whose blocks are not paragraphs. */
  cut?: boolean;
  /** Blocks left out, first and last, in `data/apparatus/<work>.json`. */
  left?: boolean;
  /** Joins a division and a paragraph number. */
  join?: (division: string, paragraph: number) => string;
}

const load = <T>(dir: string, workId: string) =>
  JSON.parse(
    readFileSync(new URL(`../../data/${dir}/${workId}.json`, import.meta.url), 'utf-8'),
  ) as T;

/** Indented lines too short for prose, or three or more lines that all open with a capital. */
export function verseLines(raw: string): boolean {
  const lines = raw.split('\n').filter((l) => l.trim());
  const longest = Math.max(...lines.map((l) => l.trim().length));
  return (
    lines.length > 1 &&
    longest < 64 &&
    (isVerse(raw) || (lines.length > 2 && lines.every((l) => /^\W*\p{Lu}/u.test(l))))
  );
}

const OPENS_LOW = /^(?:[•−-] |[^\p{L}\d]*\p{Ll})/u;
const CLOSED = /[.!?…][^\p{L}\p{N}]*$/u;

/** Whether a block goes on with the paragraph before it: a quotation, or a sentence cut in two. */
const continues = (text: string, raw: string, before: string) =>
  !!before && (/^\s/.test(raw) || OPENS_LOW.test(text) || !CLOSED.test(before));

const PREFIX = /^(?:self (?!ish|less|same)|non (?!sens|entit))/;

/**
 * Joins the words a file breaks at line ends. The hyphen stays when the work writes the word with
 * one elsewhere, only ever writes its halves apart, or opens it with a letter (Φ-structure).
 */
export function dehyphenator(texts: string[]) {
  const seen = new Set<string>();
  for (const text of texts) {
    const whole = text.replace(/[\p{L}-]+(?:-|¬)\s*(?:\n\s*[\p{L}-]+|$)/gu, ' ');
    for (const [w] of whole.toLowerCase().matchAll(/\p{L}+(?:-\p{L}+)*/gu)) seen.add(w);
  }
  const join = (a: string, b: string, halves: boolean) => {
    const [x, y] = [a.toLowerCase(), b.toLowerCase()];
    if (seen.has(x + y)) return a + b;
    return x.length === 1 ||
      seen.has(`${x}-${y}`) ||
      PREFIX.test(`${x} ${y}`) ||
      (halves && seen.has(x) && seen.has(y))
      ? `${a}-${b}`
      : a + b;
  };
  return (text: string) =>
    text
      .replace(/(\p{L}+)¬\s*(\p{L}+)/gu, (_, a: string, b: string) => join(a, b, false))
      .replace(/(\p{L}+)-[^\S\n]*\n\s*(\p{L}+)/gu, (_, a: string, b: string) => join(a, b, true))
      .replace(/(?<=\p{L}[–—])[^\S\n]*\n\s*(?=\p{L})/gu, '');
}

/** Gives a word that a page break cuts in two back to the passage it starts in. */
export function mend(segments: Segment[], rejoin: (text: string) => string) {
  const kept = segments.filter((s) => !s.apparatus);
  kept.slice(1).forEach((next, i) => {
    const head = kept[i].text.match(/\p{L}+[-¬]\s*$/u);
    const tail = head && next.text.match(/^\p{L}+(?:[.,;:!?)’”]+(?=\s|$))?/u);
    if (!tail) return;
    const word = rejoin(`${head[0].trimEnd()}\n${tail[0]}`);
    kept[i].text = kept[i].text.slice(0, head.index) + word;
    next.text = next.text.slice(tail[0].length).trimStart();
    if (!next.text) Object.assign(next, { ref: null, refUnit: null, apparatus: true });
  });
}

interface Piece {
  n: number;
  part: number;
  raw: string;
  unit?: string | null;
}

/** Each block cut at the lines where a unit starts, every one of which must be found, in order. */
export function cutBlocks(workId: string, blocks: string[], cuts: Cut[]): Piece[] {
  let k = 0;
  let unit: string | null = null;
  const pieces = blocks.flatMap((block, n) => {
    const at: { from: number; unit: string | null }[] = [{ from: 0, unit }];
    let cursor = 0;
    for (; k < cuts.length; k++) {
      const line = cuts[k][1];
      const found = block.startsWith(line, cursor) ? cursor : block.indexOf(`\n${line}`, cursor);
      if (found < 0) break;
      const from = block[found] === '\n' ? found + 1 : found;
      unit = cuts[k][0];
      if (from === 0) at[0].unit = unit;
      else at.push({ from, unit });
      cursor = from + line.length;
    }
    return at.map((a, part) => ({
      n,
      part,
      raw: block.slice(a.from, at[part + 1]?.from).replace(/\n$/, ''),
      unit: a.unit,
    }));
  });
  if (k < cuts.length) throw new Error(`${workId}: line not found: ${cuts[k][1]}`);
  return pieces;
}

const out = (p: Piece, text = p.raw): Segment => ({
  n: p.n,
  part: p.part,
  raw: p.raw,
  text,
  ref: null,
  refUnit: null,
  apparatus: true,
});

/** The passages of a work written in English, each with its unit. */
export function english(workId: string, blocks: string[], divisions: Divisions): Segment[] {
  const { start, end, skip, notes, hyphenated, join = (d, p) => `${d} ${p}` } = divisions;
  const pieces: Piece[] = divisions.cut
    ? cutBlocks(workId, blocks, load<Cut[]>('divisions', workId))
    : blocks.map((raw, n) => ({ n, part: 0, raw }));
  const corrections = divisions.corrected ? loadCorrections(workId) : {};
  const left = divisions.left ? load<[first: number, last: number][]>('apparatus', workId) : [];
  const rejoin = hyphenated ? dehyphenator(blocks) : (s: string) => s;
  const cleaned = pieces.map((p) => {
    const text = rejoin(divisions.clean?.(p.raw) ?? p.raw);
    return corrections[p.n] ? correct(String(p.n), text, corrections) : text;
  });

  let started = false;
  let ended = false;
  let skipping = false;
  let noting = false;
  let division: string | null = null;
  const paragraphs = new Map<string, number>();
  let before = '';
  const segments = pieces.map((p, i) => {
    const clean = cleaned[i];
    const text = squash(clean);
    started ||= start.test(text);
    ended ||= started && !!end?.test(text);
    if (!started || ended) return out(p);
    if (left.some(([first, last]) => p.n >= first && p.n <= last)) return out(p);
    if (skip?.[0].test(text)) skipping = true;
    else if (skip?.[1].test(text)) skipping = false;
    if (skipping) return out(p);
    if (noting) noting = !notes![1](text, clean);
    noting ||= !!notes?.[0].test(squash(p.raw));
    if (noting || !text) return out(p);

    const step = divisions.read(text, clean);
    const opens = typeof step === 'object';
    const next = p.unit !== undefined ? p.unit : opens ? step.open : division;
    if (next !== division) [division, before] = [next, ''];
    if (step === 'apparatus' || (opens && !step.text) || !division) return out(p);
    const body = opens && divisions.opening ? divisions.opening(clean) : clean;
    const paragraph = (paragraphs.get(division) ?? 0) + (continues(text, clean, before) ? 0 : 1);
    paragraphs.set(division, paragraph);
    before = text;
    const ref = divisions.whole ? division : join(division, paragraph);
    return { ...out(p, body), ref, refUnit: ref, apparatus: false, verse: verseLines(body) };
  });
  if (!started) throw new Error(`${workId}: main text start not found`);
  if (hyphenated) mend(segments, rejoin);
  return segments;
}
