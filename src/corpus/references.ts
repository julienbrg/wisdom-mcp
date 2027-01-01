import { readFileSync } from 'node:fs';
import { ENGLISH } from './divisions.js';
import { dehyphenator, english, mend } from './english.js';
import { correct, loadCorrections } from './originals/corrections.js';
import { gitaRange } from './originals/gita-verses.js';
import { squash, type BilaraSegment, type SourceText } from './originals/source.js';

export interface Segment {
  n: number;
  part: number;
  raw: string;
  text: string;
  ref: string | null;
  refUnit: string | null;
  apparatus: boolean;
  /** Whether the lines are kept, where the block itself doesn't tell. */
  verse?: boolean;
}

type Ref = { ref: string; refUnit: string };
type Step = { heading: true } | { heading?: false; text: string };

interface Scheme {
  start: RegExp;
  end?: RegExp;
  split?: RegExp;
  read(piece: string): Step;
  ref(): Ref | null;
  /** Misprints in `data/corrections/<work>.json`, by block. */
  corrected?: boolean;
}

export function roman(s: string): number {
  const v: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const cur = v[s[i]];
    n += cur < (v[s[i + 1]] ?? 0) ? -cur : cur;
  }
  return n;
}

const ORDINALS = [
  'FIRST',
  'SECOND',
  'THIRD',
  'FOURTH',
  'FIFTH',
  'SIXTH',
  'SEVENTH',
  'EIGHTH',
  'NINTH',
  'TENTH',
  'ELEVENTH',
  'TWELFTH',
];

function taoTeChing(): Scheme {
  let ch = 0;
  let para = 0;
  return {
    start: /^Ch\. 1\. 1\./,
    read(piece) {
      if (/^PART [\dIVX]+\.$/.test(piece)) return { heading: true };
      let m = piece.match(/^(?:Ch\. )?(\d+)\. (\d+)\.\s*/);
      if (m && +m[1] === ch + 1) {
        ch = +m[1];
        para = +m[2];
        return { text: piece.slice(m[0].length) };
      }
      m = piece.match(/^(\d+)\.(?:\s+|$)/);
      if (m) {
        const n = +m[1];
        const rest = piece.slice(m[0].length);
        if (n === para + 1) para = n;
        else if (n === ch + 1) [ch, para] = [n, 0];
        else return { text: piece };
        return rest ? { text: rest } : { heading: true };
      }
      return { text: piece };
    },
    ref: () => (ch ? { ref: para ? `${ch}.${para}` : `${ch}`, refUnit: `${ch}` } : null),
  };
}

function analects(): Scheme {
  let book = 0;
  let chap = 0;
  return {
    start: /^CONFUCIAN ANALECTS\.\s+BOOK I\./,
    split: /\n\s*(?=CHAP(?:TER|\.)? [IVXL]+\b)/,
    read(piece) {
      let m = piece.match(/^(?:CONFUCIAN ANALECTS\.\s+)?BOOK ([IVXL]+)\./);
      if (m) {
        [book, chap] = [roman(m[1]), 0];
        return { heading: true };
      }
      // Counted, not read: the printed numerals have typos (two XVIIs in book II).
      m = piece.match(/^CHAP(?:TER|\.)? [IVXL]+\.?\s*/);
      if (m) {
        chap++;
        return { text: piece.slice(m[0].length) };
      }
      return { text: piece };
    },
    ref: () => (chap ? { ref: `${book}.${chap}`, refUnit: `${book}.${chap}` } : null),
  };
}

function dhammapada(): Scheme {
  let unit = '';
  return {
    start: /^Chapter I\. /,
    read(piece) {
      if (/^Chapter [IVXL]+\. /.test(piece)) return { heading: true };
      const m = piece.match(/^(\d+)(?:, (\d+))?\.\s*/);
      if (m) {
        unit = m[2] ? `${m[1]}-${m[2]}` : m[1];
        return { text: piece.slice(m[0].length) };
      }
      return { text: piece };
    },
    ref: () => (unit ? { ref: unit, refUnit: unit } : null),
  };
}

function bhagavadGita(): Scheme {
  let ch = 0;
  let passage = 0;
  return {
    start: /^CHAPTER I$/,
    end: /^\[FN#1\]/,
    read(piece) {
      const m = piece.match(/^CHAPTER ([IVXL]+)$/);
      if (m) [ch, passage] = [roman(m[1]), 0];
      if (m || /^HERE END/.test(piece)) return { heading: true };
      passage++;
      return { text: piece };
    },
    ref() {
      if (!ch) return null;
      const unit = `${ch}.${gitaRange(ch, passage)}`;
      return { ref: unit, refUnit: unit };
    },
  };
}

function enchiridion(): Scheme {
  let sec = 0;
  return {
    start: /^THE ENCHIRIDION$/,
    end: /^Footnotes$/,
    read(piece) {
      const m = piece.match(/^([IVXL]+)(?:\[\d+\])?$/);
      if (m) sec = roman(m[1]);
      return m || piece === 'THE ENCHIRIDION' ? { heading: true } : { text: piece };
    },
    ref: () => (sec ? { ref: `${sec}`, refUnit: `${sec}` } : null),
  };
}

function meditations(): Scheme {
  let book = 0;
  let sec = 0;
  return {
    start: /^THE FIRST BOOK$/,
    end: /^APPENDIX$/,
    read(piece) {
      let m = piece.match(/^THE (\w+) BOOK$/);
      if (m) {
        [book, sec] = [ORDINALS.indexOf(m[1]) + 1, 0];
        return { heading: true };
      }
      // This edition has no 2.5 or 6.38, so a section may skip one number.
      m = piece.match(/^([IVXLC]+)\.?\s+/);
      const n = m ? roman(m[1]) : 0;
      if (m && n > sec && n <= sec + 2) {
        sec = n;
        return { text: piece.slice(m[0].length) };
      }
      return { text: piece };
    },
    ref: () => (sec ? { ref: `${book}.${sec}`, refUnit: `${book}.${sec}` } : null),
  };
}

// "01:002:003 And…", or "2:3 And…" in the Apocrypha.
function bible(): Scheme {
  let unit = '';
  return {
    start: /^(?:\d\d:)?\d+:\d+ /,
    read(piece) {
      const m = piece.match(/^(?:\d\d:)?(\d+):(\d+)\s+/);
      if (m) {
        unit = `${+m[1]}:${+m[2]}`;
        return { text: piece.slice(m[0].length) };
      }
      return { text: piece };
    },
    ref: () => (unit ? { ref: unit, refUnit: unit } : null),
  };
}

// Where each Wikisource paragraph of a chapter starts, in Giles's sections. "22+" starts within
// section 22, which then spans both paragraphs.
const ART_OF_WAR_PARAGRAPHS = [
  '1 5 15 26',
  '1 8 10 15 16 19',
  '1 3 6 8 11 12 17 18',
  '1 5 8 11 17',
  '1 5 12 16 19 21',
  '1 3 6 10 13 19 22+ 29',
  '1 5 15 23 27 33',
  '1 7 11 12',
  '1 11 15 18 40 42',
  '1 14 21 25 27',
  '1 15 20 29 35 42 52 63',
  '1 5 15',
  '1 7 14 20 26',
].map(startsOf);

// Where each Sefaria mishnah of a chapter of Pirkei Avot starts, in Gorfinkle's numbering, which
// follows Taylor's. "11+" starts within his 11, which then spans both.
const AVOT_MISHNAYOT = [
  '1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18',
  '1 2 3 4 6 7 8 9 13 15 16 17 18 19 20 21',
  '1 2 4 5 6 7 8 10 11 13 15 16 17 18 19 20 21 23',
  '1 2 3 4 6 8 9 10 11 12 13 15 16 18 19 21 22 23 24 25 28 29',
  '1 2 4 5 8 9 10 11 11+ 13 14 15 16 17 18 19 20 21 22 23 24 25 26',
  '1 2 3 4 5 6 7 8 9 10 11',
].map(startsOf);

function startsOf(starts: string): number[] {
  return starts.split(' ').map((s) => (s.endsWith('+') ? parseFloat(s) + 0.5 : +s));
}

// The source units that sections from..to of a chapter fall in, by where each unit starts.
function unitsOf(table: number[][], sep: string, ch: number, from: number, to: number): string {
  const starts = table[ch - 1];
  const first = starts.findLastIndex((s) => s <= from) + 1;
  const last = starts.findLastIndex((s) => s < to + 1) + 1;
  return first === last ? `${ch}${sep}${first}` : `${ch}${sep}${first}-${last}`;
}

/** The source paragraphs that Giles's sections from..to of a chapter fall in: "6.6-7". */
export function artOfWarUnit(ch: number, from: number, to: number): string {
  return unitsOf(ART_OF_WAR_PARAGRAPHS, '.', ch, from, to);
}

/** The mishnayot that Gorfinkle's sayings from..to of a chapter fall in: "5:8-9". */
export function avotUnit(ch: number, from: number, to: number): string {
  return unitsOf(AVOT_MISHNAYOT, ':', ch, from, to);
}

// Giles's notes are in brackets, and some run over several blocks: an unclosed one goes on with
// the quotation after it, and a block ending in "]" closes one.
function artOfWar(): Scheme {
  let ch = 0;
  let secs: [number, number] | null = null;
  let open = false;
  return {
    start: /^Chapter I\. /,
    split: /(?<=\])\n(?=\d+\. )/,
    read(piece) {
      const m = piece.match(/^Chapter ([IVX]+)\./);
      if (m) {
        [ch, secs, open] = [roman(m[1]), null, false];
        return { heading: true };
      }
      const text = squash(piece);
      if (text.startsWith('[') || text.endsWith(']') || (open && text.startsWith('"'))) {
        const depth = (text.match(/\[/g)?.length ?? 0) - (text.match(/\]/g)?.length ?? 0);
        open = text.startsWith('[') ? depth > 0 : open && !text.endsWith(']');
        return { heading: true };
      }
      open = false;
      // "5, 6." for two sections in one; the scan drops a period now and then ("9 There").
      const n = text.match(/^(\d+)(?:, (\d+))?(\.?)\s+/);
      const last = secs?.[1] ?? 0;
      if (n && +n[1] > last && +n[1] <= last + 2 && (n[3] || +n[1] === last + 1)) {
        secs = [+n[1], +(n[2] ?? n[1])];
        return { text: piece.replace(/^\d+(?:, \d+)?\.?\s+/, '') };
      }
      return { text: piece };
    },
    ref() {
      if (!ch || !secs) return null;
      const [from, to] = secs;
      return {
        ref: from === to ? `${ch}.${from}` : `${ch}.${from}-${to}`,
        refUnit: artOfWarUnit(ch, from, to),
      };
    },
  };
}

// Gorfinkle's sayings are numbered within each chapter, several to a block at times, and the next
// one may start midline, after the end of a sentence ("(31).  13. He used to say"). His notes open
// with their number in brackets, and the sayings read before and after each chapter are not part of
// the tractate.
function pirkeiAvot(): Scheme {
  let ch = 0;
  let sayings: [number, number] | null = null;
  return {
    start: /^CHAPTER I$/,
    end: /TRANSCRIPTION NOTES$/,
    read(piece) {
      const m = piece.match(/^CHAPTER ([IVX]+)$/);
      if (m) [ch, sayings] = [roman(m[1]), null];
      if (m || /^[([]/.test(piece)) return { heading: true };
      let first = 0;
      let last = sayings?.[1] ?? 0;
      while (new RegExp(`(?:^|[.!?)'"]\\s+)${last + 1}\\.\\s`).test(piece)) {
        last++;
        first ||= last;
      }
      if (!first) return { heading: true };
      sayings = [first, last];
      return { text: piece.replace(/^\d+\.\s+/, '') };
    },
    ref() {
      if (!ch || !sayings) return null;
      const [from, to] = sayings;
      return {
        ref: from === to ? `${ch}:${from}` : `${ch}:${from}-${to}`,
        refUnit: avotUnit(ch, from, to),
      };
    },
  };
}

// Stewart's Seneca numbers his chapters in each book; the first may have no number, or its number a
// block of its own. The Dialogues print page numbers in braces ("{50}") and notes after each book,
// and On Benefits has its notes in the text, in brackets.
const stewart = (start: RegExp) => (): Scheme => {
  let book = 0;
  let ch = 0;
  let notes = false;
  return {
    start,
    read(piece) {
      const head = piece.match(/^book ([IVX]+)\.$/i);
      if (head) [book, ch, notes] = [roman(head[1]), 1, false];
      notes ||= /^\[\d+\] /.test(piece);
      if (head || notes || /^(?:\{\d+\}|[\s*]+)$/.test(piece)) return { heading: true };
      const m = piece.match(/^([IVXL]+)\.(?:\s+|$)/);
      const n = m ? roman(m[1]) : 0;
      let text = piece;
      if (m && (n === ch + 1 || n === ch)) {
        ch = n;
        text = piece.slice(m[0].length);
      }
      text = text.replace(/\{\d+\}\s?|\s?\[[^\]]*\]/g, '');
      return text ? { text } : { heading: true };
    },
    ref() {
      const unit = book ? `${book}.${ch}` : `${ch}`;
      return ch ? { ref: unit, refUnit: unit } : null;
    },
  };
};

// Gummere's sections are numbered within each letter, several to a block at times. His notes
// follow the letter, which ends with "Farewell", but for letter 87.
function lucilius(): Scheme {
  let letter = 0;
  let secs: [number, number] | null = null;
  let ended = false;
  return {
    start: /^## Letter 1$/,
    read(piece) {
      const head = piece.match(/^## (?:Letter (\d+))?/);
      if (head) [letter, secs, ended] = [+(head[1] ?? 0), null, !head[1]];
      ended ||= letter === 87 && piece.startsWith('i.e., on my journey');
      if (head || ended) return { heading: true };
      let last = secs?.[1] ?? 0;
      const starts = piece.startsWith(`${last + 1}.`);
      if (!last && !starts) return { heading: true };
      const first = starts ? last + 1 : last;
      let text = '';
      let rest = piece;
      for (;;) {
        const next = rest.match(new RegExp(`(?:^|(?<=\\s))${last + 1}\\.(?!\\d)\\s*`));
        if (!next) break;
        text += rest.slice(0, next.index);
        rest = rest.slice(next.index! + next[0].length);
        last++;
      }
      text += rest;
      ended = /Farewell\W*$/.test(piece);
      // Letter 108's last section has no number.
      if (ended && letter === 108) last = 39;
      secs = [first, last];
      return { text };
    },
    ref() {
      if (!letter || !secs) return null;
      const [from, to] = secs;
      const unit = from === to ? `${letter}.${from}` : `${letter}.${from}-${to}`;
      return { ref: unit, refUnit: unit };
    },
  };
}

// James numbers the prose chapters ("IV.") and the songs ("SONG IV.") of each book: "1.P4" and
// "1.M4". Each book opens with a summary, and notes follow a chapter.
function consolation(): Scheme {
  let book = 0;
  let unit = '';
  return {
    start: /^BOOK I\.$/,
    end: /^EPILOGUE\.$/,
    read(piece) {
      const head = piece.match(/^BOOK ([IV]+)\.$/);
      const m = piece.match(/^(SONG )?([IVX]+)\.(?:\[[A-Z]\])?$/);
      if (head) [book, unit] = [roman(head[1]), ''];
      else if (m) unit = `${book}.${m[1] ? 'M' : 'P'}${roman(m[2])}`;
      else if (piece === 'FOOTNOTES:') unit = '';
      const text = piece.replace(/\[[A-Z]\]/g, '');
      return head || m || !LOWER.test(text) ? { heading: true } : { text };
    },
    ref: () => (unit ? { ref: unit, refUnit: unit } : null),
  };
}

// The KJV's 1:7 is not in the Greek edition, and a prayer has a title.
function sirach(): Scheme {
  const verses = bible();
  return {
    ...verses,
    read: (piece) => (/^(?:1:7 |\[)/.test(piece) ? { heading: true } : verses.read(piece)),
  };
}

// A verse follows its number, then Paramananda's comments. The peace chants have no number.
function upanishads(): Scheme {
  let book = '';
  let part = '';
  let verse = 0;
  let pending = false;
  return {
    start: /^Isa-Upanishad$/,
    read(piece) {
      const head = piece.match(/^(\w+)-Upanishad$/i);
      const inPart = piece.match(/^Part (\w+)$/i);
      if (head)
        [book, part, pending] = [`${head[1][0]}${head[1].slice(1).toLowerCase()} `, '', false];
      else if (inPart) part = `${ORDINALS.indexOf(inPart[1].toUpperCase()) + 1}.`;
      else if (/^[IVXL]+$/.test(piece)) [verse, pending] = [roman(piece), true];
      else if (pending) {
        pending = false;
        return { text: piece };
      }
      return { heading: true };
    },
    ref: () => ({ ref: `${book}${part}${verse}`, refUnit: `${book}${part}${verse}` }),
  };
}

// Johnston's comments follow each sutra, which opens with its number.
function yogaSutras(): Scheme {
  let book = 0;
  let sutra = 0;
  return {
    start: /^BOOK I$/,
    read(piece) {
      const head = piece.match(/^BOOK ([IV]+)$/);
      if (head) [book, sutra] = [roman(head[1]), 0];
      const m = piece.match(/^(\d+)\.? /);
      if (!m || +m[1] !== sutra + 1) return { heading: true };
      sutra++;
      return { text: piece.slice(m[0].length) };
    },
    ref: () => ({ ref: `${book}.${sutra}`, refUnit: `${book}.${sutra}` }),
    corrected: true,
  };
}

// The hymns in the order of the selection, whose headings give no book.
const RIG_VEDA_HYMNS =
  '1.1 1.32 1.89 1.113 1.154 1.164 2.12 3.62 5.85 7.86 7.89 10.10 10.14 10.18 10.34 10.71 10.72 10.81 10.82 10.90 10.117 10.121 10.125 10.129 10.130 10.146 10.151 10.168 10.190 10.191'.split(
    ' ',
  );

// Wikisource gives 10.34 in a version its editors revised, not in Griffith's words, and his notes
// after the first two hymns.
function rigVeda(): Scheme {
  let hymn = -1;
  let verse = 0;
  let notes = false;
  return {
    start: /^## Hymn 1$/,
    split: /\n(?=\s*\d+\.? )/,
    read(piece) {
      const head = piece.match(/^## Hymn (\d+)$/);
      if (head) {
        [verse, notes] = [0, false];
        if (RIG_VEDA_HYMNS[++hymn]?.split('.')[1] !== head[1])
          throw new Error(`rig-veda-hymns: hymn ${head[1]} is not where it is expected`);
      }
      if (head || !LOWER.test(piece)) return { heading: true };
      const m = piece.match(/^(\d+)\.? /);
      const next = !!m && +m[1] === verse + 1;
      notes ||= hymn < 2 && verse > 0 && !next;
      if (notes || RIG_VEDA_HYMNS[hymn] === '10.34') return { heading: true };
      if (next || !verse) verse++;
      return { text: next ? piece.slice(m[0].length) : piece };
    },
    ref() {
      const unit = `${RIG_VEDA_HYMNS[hymn]}.${verse}`;
      return { ref: unit, refUnit: unit };
    },
  };
}

// Gemmell's chapters are the 32 the Chinese text is traditionally divided into, and his notes follow
// each. He runs the third and the fourth together.
function diamondSutra(): Scheme {
  let unit = '';
  let notes = false;
  return {
    start: /^\[Chapter 1\]$/,
    read(piece) {
      const head = piece.match(/^\[Chapter (\d+)(?: and (\d+))?\]$/);
      if (head) [unit, notes] = [head[2] ? `${head[1]}-${head[2]}` : head[1], false];
      notes ||= /^\[\d+\]/.test(piece);
      return head || notes ? { heading: true } : { text: piece.replace(/\[\d+\]/g, '') };
    },
    ref: () => ({ ref: unit, refUnit: unit }),
  };
}

// Senzaki's cases run in the Chinese order, but for the 37th and the 38th, which he exchanges. His
// note on Mu closes the first.
function mumonkan(): Scheme {
  let unit = 0;
  return {
    start: /^## Joshu's Dog$/,
    read(piece) {
      if (piece.startsWith('## ')) {
        unit++;
        return { heading: true };
      }
      return /^(?:"Mu" is the negative symbol|See also:)/.test(piece)
        ? { heading: true }
        : { text: piece.replace(/ †/g, '') };
    },
    ref() {
      const ref = `${{ 37: 38, 38: 37 }[unit] ?? unit}`;
      return { ref, refUnit: ref };
    },
  };
}

// Mattison heads each saying with its number and a title of his own.
function gospelOfThomas(): Scheme {
  let unit = '';
  return {
    start: /^Prologue$/,
    end: /^The Gospel\n/,
    read(piece) {
      const head = piece.match(/^(?:(Prologue)$|Saying (\d+): )/);
      if (!head) return { text: piece };
      unit = head[1] ?? head[2];
      return { heading: true };
    },
    ref: () => ({ ref: unit, refUnit: unit }),
  };
}

const SCHEMES: Record<string, () => Scheme> = {
  'gospel-of-thomas': gospelOfThomas,
  mumonkan,
  'diamond-sutra': diamondSutra,
  upanishads,
  'yoga-sutras': yogaSutras,
  'rig-veda-hymns': rigVeda,
  'tao-te-ching': taoTeChing,
  analects,
  dhammapada,
  'bhagavad-gita': bhagavadGita,
  enchiridion,
  meditations,
  'art-of-war': artOfWar,
  'sermon-on-the-mount': bible,
  ecclesiastes: bible,
  job: bible,
  proverbs: bible,
  psalms: bible,
  'wisdom-of-solomon': bible,
  sirach,
  'pirkei-avot': pirkeiAvot,
  'letters-to-lucilius': lucilius,
  'on-benefits': stewart(/^BOOK I\.$/),
  'on-anger': stewart(/^Book I\.$/),
  'on-the-shortness-of-life': stewart(/^I\. The greater part of mankind/),
  'consolation-of-philosophy': consolation,
};

// Texts with no numbers, where each Chinese paragraph is followed by Legge's translation of it.
const ALIGNED = new Set(['great-learning', 'doctrine-of-the-mean', 'mencius']);

const HAN = /\p{Script=Han}/gu;
const bigrams = (s: string) => {
  const han = s.match(HAN) ?? [];
  return han.slice(1).map((c, i) => han[i] + c);
};

// The chapter a Chinese paragraph comes from, by the share of its character pairs found in it.
// A paragraph may run over into the next chapter: "14-15", "1A.6-7".
function locate(
  pairs: string[],
  units: { unit: string; pairs: Set<string> }[],
  previous: number,
): { at: number; unit: string } | null {
  const share = (i: number, of = pairs) =>
    of.filter((p) => units[i].pairs.has(p)).length / of.length;
  const scores = units.map((_, i) => share(i));
  const best = Math.max(...scores);
  if (best < 0.5) return null;
  // Short paragraphs can score as well elsewhere: stay closest to where the last one was.
  const at = scores
    .map((s, i) => (s >= best - 0.05 ? i : -1))
    .filter((i) => i >= 0)
    .sort((a, b) => Math.abs(a - previous - 0.5) - Math.abs(b - previous - 0.5))[0];
  const unit = units[at].unit;
  const rest = pairs.filter((p) => !units[at].pairs.has(p));
  if (rest.length < 3 || rest.length < pairs.length * 0.1) return { at, unit };
  const prefix = (u: string) => u.replace(/\d+$/, '');
  for (const next of [at - 1, at + 1]) {
    const other = units[next]?.unit;
    if (!other || prefix(other) !== prefix(unit) || share(next, rest) < 0.8) continue;
    const [a, b] = next < at ? [other, unit] : [unit, other];
    return { at, unit: `${a}-${b.match(/\d+$/)![0]}` };
  }
  return { at, unit };
}

function aligned(blocks: string[], source: ReadonlyMap<string, { body: string }>): Segment[] {
  const units = [...source].map(([unit, { body }]) => ({ unit, pairs: new Set(bigrams(body)) }));
  let previous = -1;
  let unit: string | null = null;
  return blocks.map((raw, n) => {
    const han = raw.match(HAN)?.length ?? 0;
    const chinese = han * 2 > raw.replace(/\s/g, '').length;
    if (raw.trim().startsWith('#') || (chinese && !/[，。：；！？、]/.test(raw))) unit = null;
    else if (chinese) {
      const found = locate(bigrams(raw), units, previous);
      if (found) previous = found.at;
      unit = found?.unit ?? null;
    }
    // The Chinese paragraphs are the source text, so only the translation is quotable.
    const at = chinese ? null : unit;
    return { n, part: 0, raw, text: raw, ref: at, refUnit: at, apparatus: !at };
  });
}

interface Layout {
  start: RegExp;
  end?: RegExp;
  /** A section left out, from the first heading up to the second. */
  skip?: [RegExp, RegExp];
  apparatus(text: string, raw: string): boolean;
  /** What a block says, without what the edition prints around it. */
  clean?(raw: string): string;
  /**
   * A scan's footnotes, which run from the first one on a page to the next page head, but for the
   * blocks of text that open like a note by margin noise, or follow one the scan misplaced.
   */
  footnotes?: {
    note(text: string, raw: string): boolean;
    head(text: string): boolean;
    text?: string[];
    /** Blocks that open a page's notes though they do not look like it. */
    notes?: string[];
  };
  /** The file breaks words at line and page ends. */
  hyphenated?: boolean;
  /** Misreadings in `data/corrections/<work>.json`, by block. */
  corrected?: boolean;
  /** An anchor gives its unit to its own block only, and the blocks without one are left out. */
  alone?: boolean;
}

const LOWER = /\p{Ll}/u;

// A scan's page head, page number or chapter heading: short and mostly capitals, though the OCR
// reads some of them in lowercase ("THl WOEKS OF MOTSE", "m THE WORKS OE HSt)]SrTZE . xvii").
function scanHead(text: string): boolean {
  const letters = text.match(/\p{L}/gu) ?? [];
  const capitals = letters.filter((c) => /\p{Lu}/u.test(c)).length;
  return (
    /^\W*(?:BOOK|CHAP)/.test(text) ||
    capitals >= letters.length * 0.7 ||
    (text.split(' ').length <= 9 && /W[OQ0][RBEK]{1,2}S O[FEPKR]\b/.test(text))
  );
}

// Legge's notes are set in smaller type, so their lines run longer than the text's, which never pass
// 56 characters; a block that opens with a paragraph number is still text.
function smallType(text: string, raw: string): boolean {
  if (/\p{L}{25}/u.test(text)) return false;
  const lines = raw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const full = (lines.length > 1 ? lines.slice(0, -1) : lines)
    .map((l) => l.length)
    .sort((a, b) => a - b);
  return full[full.length >> 1] > 56 && !/^(?:Chapter \S+ )?\d+(?:-\d+)?[.,] /.test(text);
}

// The I Ching's page heads ("SECT. I. THE KHWAN HEXAGRAM. 59", "62 THE Yi KING. TEXT.", "HEX. 3.
// APPENDIX I. 215", "CHAP. II, APPENDIX III. 351", "214 THE APPENDIXES. SECT. I.") and titles.
const LEGGE_HEAD =
  /^(?:S[\w?]{2,3}[.,?]? (?:\S{1,3}[.,]? )?(?:T\w{1,2} |APPENDIX)|HEX\W.{0,10}APPENDIX|CHAP\W.{0,8}APPENDIX|APPENDIX [IVXL]+\.? \S*\d|\W?\d+ T\S{1,3} (?:[Yy]\S{0,2} KING|APPEN\w+))/;
const LEGGE_TITLE =
  /^(?:[IVXLTl]+\.? T\S{1,2} \S.{0,28}|THE APPENDIXES\.|APPENDIX [IVXL]+\.(?: Treatise.*)?|Section \S+?[.,]?(?: \S+\.)?|TEXT\. SECTION.*|Tue GREAT APPENDIX.*|Treatise on .*|Supplementary .*|A P\.?\s?[BR]\s?E\s?N.*)$/;
const leggeHead = (text: string) => LEGGE_HEAD.test(text) || LEGGE_TITLE.test(text);
// Titles, page heads (but for one the scan runs into the first line of the page) and rules the
// scan reads as one long word.
const leggeApparatus = (text: string) =>
  LEGGE_TITLE.test(text) ||
  (LEGGE_HEAD.test(text) && !/(?:\p{Ll}+ ){4}/u.test(text)) ||
  /\p{L}{25}/u.test(text);

// Plato's translators give no Stephanus numbers, so each work is aligned on the Stephanus sections
// of the Perseus English translation, whose milestones are those of the Greek. Titles, book heads,
// the persons and scene of a dialogue, and the translator's notes are apparatus.
const plato = (start: RegExp, notes: string[] = []): Layout => ({
  start,
  apparatus: (text) =>
    !LOWER.test(text) ||
    /^(?:PERSONS OF THE DIALOGUE|SCENE:|PLACE OF THE NARRATION:)/.test(text) ||
    notes.some((n) => text.startsWith(n)),
});

// A scan's page heads, signature marks and stray letters.
const scanApparatus = (text: string) => scanHead(text) || (text.match(/\p{L}/gu)?.length ?? 0) < 4;

// A scan whose footnotes are left out by the anchors.
const scan = (start: RegExp, skip?: [RegExp, RegExp]): Layout => ({
  start,
  skip,
  apparatus: scanApparatus,
});

// Page heads, and Devanagari a scan reads as Latin letters: most of the block is not words.
function garbled(text: string): boolean {
  if (/^.{0,8}V\S{2,5}[AK]\S*(?:DA|CHU|D'A|DAA|M)\S*.{0,12}$/i.test(text)) return true;
  const words = text.match(/(?<![^\s('"“])[A-Za-z][a-z]{2,}(?=[\s,.;:?!)'"”-]|$)/g) ?? [];
  return (text.match(/\p{L}/gu)?.length ?? 0) < 4 || words.join(' ').length < text.length * 0.35;
}

const SAUNDERS: Omit<Layout, 'start'> = {
  apparatus: (text) =>
    !LOWER.test(text) ||
    /^(?:\[Footnote|Section \d\.--|CHAPTER)/.test(text) ||
    // The last paragraphs of three footnotes.
    /^(?:The fame of a great action|These remarks are applicable not|In one of the Vedic|Now the Old Testament)/.test(
      text,
    ),
  clean: (raw) =>
    raw
      .replace(/^(?:[A-Z ]+\.--)?SECTION \d+\.\s*/, '')
      .replace(/\[\d\]|_/g, '')
      .replace(/\[Greek:\s([^\]]*)\]/gi, '$1'),
};

const MAC_ROMAN: Record<string, string> = {
  š: 'ö',
  Ÿ: 'ü',
  Š: 'ä',
  Ž: 'é',
  '†': 'Ü',
  '•': 'ï',
  Ñ: '—',
};

// Translations with no numbers, aligned by hand on the source paragraphs, or Plato's as above.
// The later Greek works are aligned the same way on a Perseus or First1KGreek English
// translation, or on the translator's own chapter numbers.
const ANCHORED: Record<string, Layout> = {
  // Giles's notes and chapter arguments are indented, and titles have no lowercase.
  'chuang-tzu': {
    start: /^CHAPTER I\.$/,
    end: /^_INDEX_$/,
    apparatus: (text, raw) => raw.startsWith(' ') || text.startsWith('[') || !LOWER.test(text),
  },
  liezi: {
    start: /^## Book I$/,
    skip: [/^## Footnotes$/, /^## Book /],
    apparatus: (text) => /^(?:#|\*\*\*)/.test(text),
  },
  // A scan. Footnotes open with the OCR of their mark, or with its number; stray letters are noise.
  mozi: {
    start: /^BOOK I$/,
    apparatus: scanApparatus,
    footnotes: {
      note: (text) => /^(?:[*®^’•»°]|\d{1,2} \p{Lu})/u.test(text),
      head: scanHead,
      text: ['Examples of sucli are', '^ Chow of Yin in wine', '^ and none in the world'],
    },
  },
  // A scan, with folio numbers and margin summaries run into the text, even before a note's mark.
  xunzi: {
    start: /^BOOK I$/,
    end: /^CHINESE INDEX/,
    apparatus: scanApparatus,
    footnotes: {
      note: (text) => /^(?:[^\p{L}\d\s]?\p{L}?\s)?[*®^’•»°]|^1 \p{Lu}/u.test(text),
      head: scanHead,
      text: [
        'peaceful or uneasy, beneficial',
        'Wherein is it that man is truly man',
        'The young serve the old',
        'I desire to be mean and yet noble',
        'Li Sze ® questioned',
        "*'Ts‘u^ and Yueh® would not admit",
        'This is not so. T‘ang and Wu were the best',
        '^ laziness ; they provide for weeping',
        "^ ' wEen everyone’s powers",
        '^te^olioy of But the righteous king',
        '•not equal to that of the horse',
        '^ the clear water at the top',
        '’! purity, nothing can overturn it',
        'Yao ^ asked Shun',
        'Fan-jo and Chii-shu',
      ],
    },
  },
  // A scan. Notes run from the first one on a page to the next page head or title.
  'i-ching': {
    start: /^TEXT\. SECTION/,
    apparatus: (text) => leggeApparatus(text) || (text.match(/\p{L}/gu)?.length ?? 0) < 4,
    footnotes: {
      note: smallType,
      head: leggeHead,
      text: [
        'XI. ‘The little come and the great gone',
        'its correct place. (Its subject) occupies',
        'to the subject of the line), and its being',
        'Strength in A4ien',
      ],
      notes: ['XIV. Ta YG means', 'LI. Paragraph 1. See what'],
    },
  },
  // A scan: page numbers and section titles have no lowercase (or read "5i"), and notes open with *.
  'tao-te-ching-giles': {
    start: /^TAO IN ITS TRANSCENDENTAL ASPECT/,
    apparatus: (text) => text.startsWith('*') || !LOWER.test(text) || /^\d+[il]?$/.test(text),
  },
  euthyphro: plato(/^EUTHYPHRO: Why have you left the Lyceum/),
  apology: plato(/^How you, O Athenians, have been affected/),
  crito: plato(/^SOCRATES: Why have you come at this hour/),
  phaedo: plato(/^ECHECRATES: Were you yourself, Phaedo/, ['(Compare Milton', "'But when lust"]),
  theaetetus: plato(/^EUCLID: Have you only just arrived/),
  symposium: plato(/^Concerning the things about which you ask/),
  phaedrus: plato(/^SOCRATES: My dear Phaedrus, whence come you/),
  'alcibiades-i': plato(/^SOCRATES: I dare say that you may be surprised/),
  protagoras: plato(/^COMPANION: Where do you come from, Socrates/),
  gorgias: plato(/^CALLICLES: The wise man, as the proverb says/),
  meno: plato(/^MENO: Can you tell me, Socrates/),
  republic: plato(/^I went down yesterday to the Piraeus/),
  timaeus: plato(/^SOCRATES: One, two, three; but where/),
  laws: plato(/^ATHENIAN: Tell me, Strangers, is a God/),
  'seventh-letter': plato(/^plato to the kindred and friends of dion/),
  metaphysics: scan(/^1 ALL men by nature desire to know/),
  'nicomachean-ethics': {
    start: /^Every art, and every science reduced/,
    end: /^NOTES$/,
    apparatus: (text) => !LOWER.test(text) || /^(?:Chapter [IVXL]+\.|\[Illustration\])$/.test(text),
  },
  politics: {
    start: /^As we see that every city is a society/,
    end: /^INDEX$/,
    apparatus: (text) => !LOWER.test(text),
  },
  rhetoric: { start: /^Rhetoric is a counterpart/, apparatus: (text) => text.startsWith('#') },
  'discourses-selection': {
    start: /^OF THE THINGS WHICH ARE IN OUR POWER/,
    apparatus: (text) => !LOWER.test(text),
  },
  'epicurus-letters': { start: /^EPICURUS TO HERODOTUS/, apparatus: (text) => !LOWER.test(text) },
  'lives-of-eminent-philosophers': {
    start: /^I\. Some say that the study of philosophy/,
    end: /^FOOTNOTES$/,
    apparatus: (text) => !LOWER.test(text),
  },
  // Guthrie's notes close each volume, and his source notes and editorial asides are apparatus.
  enneads: {
    start: /^FIRST ENNEAD, BOOK SIXTH\.$/,
    end: /^PORPHYRY, COMMENTARIES OR OUTLINES/,
    skip: [/^FOOTNOTES:/, /^\w+ ENNEAD,(?:\[\d+\])? BOOK \w+\./],
    apparatus: (text) =>
      !LOWER.test(text) ||
      /^(?:Page \d+, line|Paragraph \d+ of this book|\(_.*_(?:\[\d+\])?\)\.?$)/.test(text),
  },
  'enneads-mackenna': scan(/^THE FIRST ENNEAD$/, [
    /^(?:NOTE ON THE ORDER OF THE TRACTATES|ACKNOWLEDGEMENTS?$)/,
    /^THE \w+:? ENNEAD$/,
  ]),
  // Titles are not indented, and rows of asterisks stand for lacunae, some right above a verse.
  'on-the-nature-of-things': {
    start: /^Mother of Rome, delight of Gods/,
    apparatus: (text, raw) => !raw.startsWith(' ') || !text,
    clean: (raw) => raw.replace(/^ *\*+ *(?:\n|$)/gm, ''),
  },
  'outlines-of-pyrrhonism': {
    start: /^It is probable that those who seek after anything/,
    apparatus: (text) => !LOWER.test(text) || /^_.*_$/.test(text),
  },
  // The translators' notes and the maxims they quote stand between the maxims, or close them.
  'maxims-la-rochefoucauld': {
    start: /^What we term virtue is often/,
    end: /^INDEX$/,
    apparatus: (text) => !LOWER.test(text) || /^(?:[[{*"]|So Junius|See also|[IVX]+\. )/.test(text),
    clean: (raw) =>
      raw
        .replace(/^(?:\d+|4ll|[IVXLC]+)\.--/, '')
        .replace(/\s+(?:\[[^\]]+\]|\((?:1[6{]|See|To|Maxim|Ms|Ibid|Repit)[^)]*\))$/, '')
        .replace(/[{}*]/g, ''),
  },
  'beyond-good-and-evil': {
    start: /^SUPPOSING that Truth is a woman/,
    end: /^End of Project Gutenberg/,
    apparatus: (text) => !LOWER.test(text) || /^(?:By F W|Translated by) /.test(text),
    clean: (raw) => raw.replace(/^\d+A?\.(?: |--)/, '').replace(/\s*\[FOOTNOTE:\s[^\]]*\]/gi, ''),
  },
  'thus-spake-zarathustra': {
    start: /^When Zarathustra was thirty years old/,
    end: /^APPENDIX\.$/,
    apparatus: (text) =>
      /^\d+\.$/.test(text) ||
      (!LOWER.test(text) &&
        /^(?:[IVXL]+\. |\(OR |.*\bPART\.$|ZARATHUSTRA’S DISCOURSES)/.test(text)),
  },
  // Jacobs' preface, bibliography and notes are his own.
  'art-of-worldly-wisdom': {
    start: /^No laws for the just/,
    end: /^NOTES$/,
    apparatus: (text) =>
      /^.{0,9}F W\S+ WISDOM.{0,5}$/i.test(text) || /^(?:[ivxlc]+|\P{L}*\p{L}?\P{L}*)$/u.test(text),
    clean: (raw) =>
      raw
        .replace(/^[ivxlcIVXLC]+\s+(?=\p{Lu})/u, '')
        .replace(/ +([;:!?])/g, '$1')
        .replace(/" +([^"]*?) +"/g, '"$1"')
        .replace(/(^|\s)" +(?=\w)/gm, '$1"'),
    hyphenated: true,
    corrected: true,
  },
  ethics: {
    start: /^PART I\. CONCERNING GOD/,
    end: /^End of the Ethics/,
    apparatus: (text) =>
      !LOWER.test(text) ||
      /^(?:\[\d+\]|Part II\.$|Of (?:Human Bondage|the Power of the Understanding), or )/.test(text),
  },
  'the-prince': {
    start: /^Those who strive to obtain the good graces of a prince/,
    apparatus: (text, raw) =>
      !LOWER.test(text) ||
      /^ \[\d\] /.test(raw) ||
      /^(?:CHAPTER XVIII|Christopher Pitt\.|Alexander never did what|Italian Proverb\.|Virtue against fury|Edward Dacre|And sent to his friends)/.test(
        text,
      ),
    clean: (raw) => raw.replace(/ ?\[\d+\]/g, '').replace(/_/g, ''),
  },
  utopia: {
    start: /^Henry VIII\., the unconquered King/,
    apparatus: (text) => !LOWER.test(text),
  },
  'praise-of-folly': {
    start: /^As I was coming awhile since out of Italy/,
    apparatus: (text) => !LOWER.test(text) || /^An oration, of feigned matter/.test(text),
  },
  'wisdom-of-life': { start: /^In these pages I shall speak of/, ...SAUNDERS },
  'counsels-and-maxims': { start: /^If my object in these pages/, ...SAUNDERS },
  kierkegaard: {
    start: /^What is a poet\?/,
    apparatus: (text, raw) => !LOWER.test(text) || /^(?:\[Footnote|_[A-F]_ |\()/.test(raw),
    clean: (raw) => raw.replace(/\[\d+\]|_/g, ''),
  },
  'essays-of-montaigne': {
    start: /^The most usual way of appeasing the indignation/,
    end: /^APOLOGY:/,
    skip: [/^ETEXT EDITOR/, /^CHAPTER /],
    apparatus: (text, raw) =>
      !LOWER.test(text) ||
      /^(?:\[|\*|his master had often|“Mandane, in Xenophon|Chapter XII\. Apology)/.test(
        raw.trim(),
      ),
    clean: (raw) =>
      raw
        .replace(/\*--\(The original has[^)]*\)|\*|__/g, '')
        .replace(/\s*-{0,2}\[[^\]]*\](?:--| --)|--\[[^\]]*\]|\s*\[[^\]]*D\.W\.\]/g, ' ')
        .replace(/ +(?=[.,;:?!]|$)/g, ''),
  },
  'guide-for-the-perplexed': {
    start: /^In the name of God, Lord of the Universe/,
    end: /^NOTES$/,
    apparatus: (text) =>
      !LOWER.test(text) ||
      /^\[(?:Letter of|PREFATORY|On Method)|^(?:(?:The )?\w+ (?:Argument|Proposition)|Proposition [IVX]+)\.$/.test(
        text,
      ),
  },
  confessions: {
    start: /^Great art Thou, O Lord, and greatly to be praised/,
    apparatus: (text) => !LOWER.test(text),
  },
  // The notes that close a chapter open with "(1)".
  'imitation-of-christ': {
    start: /^_He that followeth me shall not walk in darkness_/,
    apparatus: (text, raw) => !LOWER.test(text) || /^\s*\(\d+\) /.test(raw),
    clean: (raw) => raw.replace(/^\d+\. ?/, '').replace(/\(\d+\)/g, ''),
  },
  // Each fragment follows its number, and each section its title.
  pensees: {
    start: /^_The difference between the mathematical and the intuitive mind\._/,
    end: /^NOTES$/,
    apparatus: (text) => !LOWER.test(text),
    clean: (raw) => raw.replace(/\[\d+\]/g, ''),
  },
  // Titles are headings, or have no lowercase; paragraphs are numbered.
  'interior-castle': {
    start: /^RARELY has obedience/,
    end: /^## HERE ENDS/,
    apparatus: (text) => text.startsWith('#') || !LOWER.test(text),
    clean: (raw) => raw.replace(/^\d+\.? |\s*(?:\[\d+\]|_{9,}$)/g, ''),
  },
  'dark-night-of-the-soul': {
    start: /^The stanzas to be explained/,
    end: /^END OF THE DARK NIGHT/,
    hyphenated: true,
    corrected: true,
    clean: (raw) =>
      raw
        .replace(/^\W*\d{1,2}[.,]\s*(?=["“'A-Z])/, '')
        .replace(/[\^•■*]/g, '')
        // The mark of a note, after a stop or a comma that the scan has read with it.
        .replace(/\/(?=\s+[a-z])/g, ',')
        .replace(/\/(?=\s)/g, '.')
        .replace(/ +(?=[;:!?])/g, ''),
    apparatus: (text) => !LOWER.test(text) || text.length < 6,
  },
  'revelations-of-divine-love': {
    start: /^This is a Revelation of Love that Jesus Christ/,
    end: /POSTSCRIPT/,
    apparatus: (text, raw) =>
      /^\[\d+\]|^THE \w+ REVELATION|^CHAPTER [IVXL]+$/.test(text) || /^\s+\S/.test(raw),
    clean: (raw) => raw.replace(/_|\[\d+\]/g, ''),
  },
  // Bell's notes follow the poems, and each poem its number.
  'divan-of-hafez': {
    start: /^Arise, oh Cup-bearer, rise!/,
    end: /^NOTES$/,
    apparatus: (text) => !LOWER.test(text),
  },
  // Ross numbers the stories, and rows of asterisks stand for those he leaves out.
  gulistan: {
    start: /^I have heard of a king who made the sign/,
    apparatus: (text, raw) =>
      !LOWER.test(text) || /^(?:Of|On) (?:the|Love|Imb)[^.]{0,40}$/.test(raw),
  },
  // The first edition, then the fifth.
  rubaiyat: {
    start: /^First Edition$/,
    end: /^TAMAM\.$/,
    apparatus: (text) => !LOWER.test(text) || /^(?:First|Fifth) Edition$|^KUZA/.test(text),
  },
  'alchemy-of-happiness': {
    start: /^Know, O beloved, that man was not created/,
    skip: [/^## Notes$/, /^## Chapter/],
    apparatus: (text) =>
      !LOWER.test(text) ||
      /^(?:#|Regarding the Observances|The (?:Vision|Signs of the Love) of God$)/.test(text),
  },
  // The scan numbers every tenth line, and every page.
  'conference-of-the-birds': {
    start: /^Once on a time from all the Circles/,
    apparatus: (text) => !LOWER.test(text),
    clean: (raw) => raw.replace(/ (?:1 )?\d{1,4}\s*$/gm, '').replace(/ (?=[;!?])/g, ''),
    corrected: true,
  },
  // Whinfield's prose abstracts and headings are his own.
  masnavi: {
    start: /^HEARKEN to the reed-flute/,
    skip: [/^NOTES:$/, /^(?:#|==)/],
    apparatus: (text) => /^(?:#|==)|^.{111}/.test(text) && !text.startsWith('THE Composition'),
    clean: (raw) =>
      raw
        .replace(/(?<=[a-z.,;:!?"')])\s*(?<!\d)\d{1,2}(?=\s|$|:)/g, '')
        .replace(/(?<=[.,;:!?"'])\s*l$/, ''),
    corrected: true,
  },
  gitanjali: {
    start: /^Thou hast made me endless/,
    apparatus: (text) => /^\d+\.$/.test(text),
  },
  'theosophy-steiner': {
    start: /^When Johann Gottlieb Fichte/,
    end: /^THE END$/,
    // The scan has two pages twice.
    skip: [/^When Johann"|^46 THEOSOPHY$/, /^THEOSOPHY$|BEING 45$/],
    clean: (raw) =>
      raw
        .replace(/[\^*•■]/g, '')
        .replace(/\{/g, '(')
        .replace(/ +(?=[;:!?])/g, ''),
    apparatus: (text) =>
      (scanHead(text) && !/^LECTUAL-SOUL/.test(text)) ||
      /^.{0,30}(?:THEOSOPHY|HUMAN BEING|AND DESTINY|THREE WORLDS|KNOWLEDGE|INTRODUCTION) ?\S{0,4}$|oo[gt]l|ivaiiia/.test(
        text,
      ) ||
      /^\W*\w?\W*$/.test(text),
    hyphenated: true,
    corrected: true,
  },
  'story-of-my-life-steiner': {
    start: /^IN public discussions/,
    end: /^## CONCLUSION$/,
    skip: [/^--$/, /^\d+(?:-[ivx]+)?$|^IN public/],
    // The e-text reads some Mac Roman letters as Windows ones.
    clean: (raw) =>
      raw
        .replace(/ ?\(\d\)|\*| \d{1,3}$/g, '')
        .replace(/DeŸtsche/g, 'Deutsche')
        .replace(/[šŸŠŽ†•Ñ]/g, (letter) => MAC_ROMAN[letter]),
    apparatus: (text) => /^\d+(?:-[ivx]+)?$/.test(text),
  },
  // A scan whose verse numbers are misread or lost, and whose footnotes and noise the anchors leave
  // out. The last chapter only lists the others.
  'ashtavakra-gita': {
    start: /^\(1\) Said Janaka/,
    end: /^Chapter 21\.$/,
    apparatus: (text) => (text.match(/\p{L}/gu)?.length ?? 0) < 4,
    hyphenated: true,
    corrected: true,
  },
  // The printed verse numbers end what they number, and run one or two off the Sanskrit's in chapters
  // 1, 3, 6 and 8, so they are dropped and the anchors give the Sanskrit's.
  'mahanirvana-tantra': {
    start: /^THE enchanting summit/,
    end: /^website where this ebook/,
    clean: (raw) =>
      raw.replace(/[*^\\]/g, '').replace(/\s*\((?:4o|\d{1,3})(?:\s*[-–,]\s*\d{1,3})?\)/g, ''),
    apparatus: (text) =>
      /^(?:#|-{5}|End of (?:the )?\w+ Joyful|(?:The |THE )?(?:SHRI |Shri |Adorable )?\S+ said ?[:,.;]$)/.test(
        text,
      ) ||
      /^\(?(?:(?:The )?Mantras?|Dhyanam?|Stotra|Salutation|Supplication to the Guru|Reply of the Guru|Hymn Entitled Adya-Kali-Svarupa|The Protective Mantra|Known As Trailokya-Vijaya|Prayer to (?:the )?Guru|The Guru should then reply:)[:.]?\)?$/i.test(
        text,
      ) ||
      (text.match(/\p{L}/gu)?.length ?? 0) < 3,
    corrected: true,
  },
  // A scan, with its page heads, footnotes and Mead's commentary left out by the anchors, which also
  // mark 16.5 and 16.19: he prints no number for them. Brackets hold his own additions, and the
  // numbers of Ménard's chapters, which are dropped.
  'corpus-hermeticum': {
    start: /^It chanced once/,
    clean: (raw) =>
      raw
        .replace(/[^\S\n]+/g, ' ')
        .replace(/^\W?\d(?: ?\d)?\.? (?=\W*\p{Lu})/u, '')
        .replace(/\[[IVXLM. ]+\d?\] ?/g, '')
        .replace(/(?<![\p{L}\d'’])0(?= ?\[?\p{L})/gu, 'O')
        .replace(/ l(?=[ ;:,.!?\n]|$)/g, '')
        .replace(/ ?(?:(?<![\p{L}])\d+|(?<=\p{L}|[.,;:!?)\]"'])\d+|[*^•■])/gu, '')
        .replace(/(?<=\p{L})- (?=\p{L})/gu, '-')
        .replace(/ -(?=\p{L})/gu, '-')
        .replace(/\s*—\s*/g, '—')
        .replace(/ +(?=[;:!?,](?:\W|$)|(?<!\. )\.(?!\s*\.)(?:\s|$))/g, '')
        .replace(
          /([^"]*)"([^"]*)("|$)/g,
          (_, before, quoted, end) => `${before}"${end ? quoted.trim() : quoted.trimStart()}${end}`,
        ),
    apparatus: () => false,
    hyphenated: true,
    corrected: true,
    alone: true,
  },
  // Titles are in italics and set in from the margin, but for one.
  'emerald-tablet': {
    start: /^The wordes of the secrets/,
    clean: (raw) => raw.replace(/_/g, ''),
    apparatus: (_, raw) => /^ |^_[^_]*_$/.test(raw),
  },
  // Gunn prints no translation of section 32, and his own introduction stands before the
  // Instruction of Amenemhat.
  'instruction-of-ptah-hotep': {
    start: /^The Instruction of the Governor of his City/,
    end: /^AN EXPLANATION OF NAMES/,
    skip: [/^The Instruction of Amenemhe'et I\. is/, /^Beginneth here the Instruction made/],
    clean: (raw) => raw.replace(/\{\d+\}\s?|\[\d+\]|_/g, '').replace(/^(?:\d+|[A-D])\.\s+/, ''),
    apparatus: (text, raw) => !LOWER.test(text) || /^(?:\[\d|32\.)/.test(raw),
  },
  // A scan. Budge numbers the 551 lines of the papyrus, and the anchors give their columns and lines.
  // Chapter headings, his section numbers, notes and page heads are left out.
  'instruction-of-amenemope': {
    start: /^THE BEGINNING OF THE TEACHING/,
    clean: (raw) =>
      raw
        .replace(/\((?:Co[^ )]{1,2}|CoL\.|Cov\.\w*) ?[^)]{0,6}\)[,.]?\s*/g, '')
        .replace(/^[^\S\n]*(?:\d{1,3}|[1Izto]\w{1,2}|g[ot]|6s)[.,]+(?: |$)/gm, '')
        .replace(/^(?:[^\p{Ll}\s]+ *){1,3}(?:\n|$)/gmu, '')
        .replace(/(?<![\w.])[a-zA-Z0-9¢]\.\s?[e¢c]\.?(?=,)/g, 'i.e.')
        .replace(/‘‘ ?|(?<=“) /g, (quote) => (quote === ' ' ? '' : '“'))
        .replace(/ ?’’|”’/g, '”')
        .replace(/ +(?=[;:?!,.”](?:\s|$))/g, ''),
    apparatus: () => false,
    hyphenated: true,
    corrected: true,
    alone: true,
  },
  // Bellows orders some stanzas his own way, and the anchors give the numbers of the manuscript. He
  // parts each long line with a bar.
  havamal: {
    start: /^Within the gates/,
    end: /^NOTES$/,
    clean: (raw) => raw.replace(/^\d+\.\s+/, '').replace(/ +\| +/g, ' '),
    apparatus: (text) => !LOWER.test(text),
  },
  // A scan. Mills's arguments and notes have no anchor, and the marks of the notes are left out of
  // the stanzas.
  gathas: {
    start: /^THE GATHA\(A\) AHUNAVAITI/,
    clean: (raw) => {
      const text = raw.replace(/^(?:Y\. XLIX, 12 1|Y\. L, 1|\d{1,2}(?: \d)?|io?)\s?\.\s+/, '');
      if (/^[\d*] |\bY\. [XVIL]+,|\bPahl|\bNer\.|\bverse \d+[;,.)]/.test(text)) return raw;
      return text
        .replace(/\s*(?:[®°*\\]|\d+)(?=[\s;:!?,.)*]|$)/g, '')
        .replace(/ +(?=[;:!?,.)])/g, '');
    },
    apparatus: () => false,
    hyphenated: true,
    corrected: true,
    alone: true,
  },
  // The titles between its sections are Keene's.
  hojoki: {
    start: /^The flow of the river/,
    end: /^TRANSLATED BY/,
    apparatus: (text) => !/[.?!]”?$/.test(text),
  },
  // A scan, with its page heads and Sansom's footnotes left out by the anchors. He leaves out
  // sections 16, 34, 91, 118, 124, 144, 218-220 and 222-224, and the anchors give the Japanese
  // edition's section where his numbers run off it, in 16-18, 77 and 193.
  'essays-in-idleness': {
    start: /^To while away/,
    clean: (raw) =>
      raw
        .replace(/^(?:\d ?){1,3}[.,]? ?[-—]+(?: ?—)? ?(?=[“‘]?\p{Lu})/u, '')
        .replace(/([“‘(]) +/g, '$1')
        .replace(/ +(?=[,.;:?!)”’])/g, ''),
    apparatus: () => false,
    hyphenated: true,
    corrected: true,
    alone: true,
  },
  bodhicaryavatara: {
    start: /^Reverently bowing/,
    clean: (raw) => raw.replace(/\s+\(\d+\)|[ ]+(?=[;:!?,](?:\s|$))/g, ''),
    apparatus: () => false,
    hyphenated: true,
    corrected: true,
    alone: true,
  },
  // A scan in part, with its footnotes left out by the anchors. The verses of chapters 2 and 5 run
  // one behind the Sanskrit's from verses 27 and 63 on, so the anchors give the Sanskrit's.
  'lotus-sutra': {
    start: /^Thus have I heard/,
    clean: (raw) => raw.replace(/[*^]/g, '').replace(/ +(?=[;:!?,.](?:\s|$))/g, ''),
    apparatus: () => false,
    hyphenated: true,
    corrected: true,
    alone: true,
  },
  // A scan, with its page heads and footnotes left out by the anchors.
  'bardo-thodol': {
    start: /^To the Divine Body of Truth/,
    clean: (raw) =>
      raw
        .replace(/(?<=[.,;:]['’]?\]?)(?:[!?*®°"'‘+}:_]|\d)+(?=\s|$)/g, '')
        .replace(/ +(?=[;:!?](?:\s|$))/g, ''),
    apparatus: () => false,
    hyphenated: true,
    corrected: true,
    alone: true,
  },
  // A scan, with its page heads and footnotes left out by the anchors.
  milarepa: {
    start: /^\[HEREIN\] I wish to narrate/,
    clean: (raw) =>
      raw
        .replace(/^['‘]?\s*(?:\*+|[«“]+)+\s*(?=\S)/, (open) =>
          /[«“]|\*\*|‘\s*\*/.test(open) ? '‘“' : '‘',
        )
        .replace(/(?<=(?:^|\s)[‘“]) +(?=\S)/g, '')
        .replace(/(?<=[.,;:][’”]?\]?)(?:[!?*®°"'+}]|\d)+(?=\s|$)/g, '')
        .replace(/ +(?=[;:!?](?:\s|$))/g, ''),
    apparatus: () => false,
    hyphenated: true,
    corrected: true,
    alone: true,
  },
  'heart-sutra': {
    start: /^Adoration to the Omniscient/,
    clean: (raw) => raw.replace(/ +(?=[;:!?](?:\s|$))/g, ''),
    apparatus: (text) =>
      !LOWER.test(text) ||
      /^(?:\* L|\^ |P R A G|\(What is left out)|(?:LARGER|SMALLER) /.test(text),
    hyphenated: true,
    corrected: true,
  },
  // A scan, with its page heads and the pieces of its footnotes left out by the anchors.
  // Only the verses have a Sanskrit text to set beside them, so Avalon's introduction, the commentary
  // and the notes are left out. The file lacks verses 3, 5, 12, 31 and 55.
  'serpent-power': {
    start: /^Now I speak of the first sprouting shoot/,
    clean: (raw) => raw.replace(/[*^■®]/g, '').replace(/ +(?=[;:!?,.](?:\s|$))/g, ''),
    apparatus: () => false,
    hyphenated: true,
    corrected: true,
    alone: true,
  },
  'brahma-sutra-bhashya-thibaut': {
    start: /^1\. Then therefore the enquiry/,
    clean: (raw) =>
      raw
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .replace(/[‘’ʻ]/g, "'")
        .replace(/[“”„]/g, '"')
        .replace(/\s*—\s*/g, '--')
        .replace(/ +(?=[,;:?!](?:['\s)-]|$))/g, '')
        .replace(/\b(i|e)\. (?=[eg]\.)/g, '$1.')
        .replace(/(^|[\s(-])' (?=\p{L})/gmu, "$1'"),
    apparatus: (text) => (text.match(/\p{L}/gu)?.length ?? 0) < 4,
    hyphenated: true,
    corrected: true,
  },
  'vedanta-sutras-ramanuja': {
    start: /^MAY my mind be filled/,
    end: /^# INDEX OF SANSKRIT WORDS/,
    skip: [/^### Footnotes/, /^-{5}/],
    clean: (raw) => raw.replace(/\s*\u00a0\d(?=\W|$)/g, '').replace('[paragraph continues] ', ''),
    apparatus: (text) => /^(?:#|-{5}|Next: )/.test(text) || !LOWER.test(text),
    corrected: true,
  },
  // A scan. The verse numbers printed every fifth verse run up to two ahead of the Sanskrit's, so they
  // are dropped, and each block is placed by what it says.
  'crest-jewel-johnston': {
    start: /^To Him I make obeisance/,
    end: /^«О Шу»/,
    clean: (raw) => raw.replace(/\s*\(\d{1,3}\)(?=\W*(?:\s|$))/g, ''),
    apparatus: (text) => (text.match(/\p{L}/gu)?.length ?? 0) < 4,
    hyphenated: true,
    corrected: true,
  },
  // A scan. Each verse stands under its Devanagari, which the OCR garbles, and over its notes.
  vivekachudamani: {
    start: /^1\. I bow to Govinda/,
    apparatus: garbled,
    footnotes: {
      note: (text) => /^\W{0,4}[[{\\]|^[a-z] \[/.test(text),
      head: (text) => /^\d{1,3}(?: ?[-—] ?\d+)?\. /.test(text),
      notes: [
        'S^All works —',
        'highest beinjr in',
        'Caste — Brahmana',
        "j Nescience &'c.",
        'l^Five sheaths &c.',
        'undergo any change,',
        'L Acts —',
        "' Body and",
        "man's relative existence",
        'f Gross or',
        'r A U',
        'l^ Fictitious name',
        'S^ No cessation......',
        'y Jf ihtts',
        'learned or ignorant,',
        'What a terrible',
        '] Yajurveda «jV.',
        'Hearing — ihe',
        'The Veiling and',
        "r Truth — I'he",
        '; Gifts —',
        'I Suzerainty etc,',
        'Merged- — through',
        'concerned about t^e',
        'I" Different from',
        'and Bliss which',
        'Neither attached &c',
        '" This is',
        'this Alman immorul,',
        'JBody,. is a',
      ],
    },
    hyphenated: true,
    corrected: true,
  },
};

/** Where each unit starts, in order: a block's opening words, or after "…", words within one. */
export type Anchor = [unit: string | null, at: string];

const loadAnchors = (workId: string): Anchor[] =>
  JSON.parse(
    readFileSync(new URL(`../../data/alignments/${workId}.json`, import.meta.url), 'utf-8'),
  ) as Anchor[];

// "10.6" to "10.7" in one block is "10.6-7", as sourceUnits reads it, and Stephanus "70a" to "70c"
// is "70a-c", but "70d" to "71b" is "70d-71b".
function span(from: string, to: string): string {
  const [f, t] = [from, to].map((u) => u.match(/^(\d+)([a-e])$/));
  if (f || t) {
    if (!f || !t) throw new Error(`no range from ${from} to ${to}`);
    if (+t[1] < +f[1] || (t[1] === f[1] && t[2] <= f[2]))
      throw new Error(`no range from ${from} to ${to}`);
    return `${from}-${t[1] === f[1] ? t[2] : to}`;
  }
  // Cards of a poem, named by their lines: "1.62-79" to "1.80-101" is "1.62-101".
  const cards = [from, to].map((u) => u.match(/^(\d+)\.(\d+)-(\d+)$/));
  if (cards[0] && cards[1]) {
    const [[, book, first], [, book2, , last]] = cards as RegExpMatchArray[];
    if (book !== book2 || +last <= +first) throw new Error(`no range from ${from} to ${to}`);
    return `${book}.${first}-${last}`;
  }
  const [, prefix, a] = from.match(/^(.*?)(\d+)$/)!;
  const [, prefix2, b] = to.match(/^(.*?)(\d+)$/)!;
  if (prefix !== prefix2 || +b <= +a) throw new Error(`no range from ${from} to ${to}`);
  return `${from}-${b}`;
}

/**
 * Each block takes the unit of the last anchor before it, or a range when a unit starts within
 * it; an anchor with no unit leaves its block out. Every anchor must be found, in order.
 */
export function anchored(workId: string, blocks: string[], anchors: Anchor[]): Segment[] {
  const layout = ANCHORED[workId];
  const corrections = layout.corrected ? loadCorrections(workId) : {};
  const rejoin = layout.hyphenated ? dehyphenator(blocks) : (s: string) => s;
  const cleaned = blocks.map((b, n) =>
    correct(String(n), rejoin(layout.clean?.(b) ?? b), corrections),
  );
  const texts = cleaned.map(squash);
  const start = texts.findIndex((t) => layout.start.test(t));
  if (start < 0) throw new Error(`${workId}: main text start not found`);
  let k = 0;
  let unit: string | null = null;
  let ended = false;
  let skipping = false;
  let inNotes = false;
  const notes = blocks.map((b, n) => {
    if (!layout.footnotes) return false;
    const text = texts[n];
    if (layout.footnotes.head(text)) return (inNotes = false);
    const { note, text: notNotes = [], notes: opening = [] } = layout.footnotes;
    if (notNotes.some((o) => text.startsWith(o))) return (inNotes = false);
    return (inNotes ||= note(text, b) || opening.some((o) => text.startsWith(o)));
  });
  const segments = blocks.map((raw, n) => {
    const text = texts[n];
    ended ||= n > start && !!layout.end?.test(text);
    if (layout.skip?.[0].test(text)) skipping = true;
    else if (layout.skip?.[1].test(text)) skipping = false;
    let ref: string | null = null;
    if (layout.alone) unit = null;
    if (n >= start && !ended && !skipping && !notes[n] && !layout.apparatus(text, raw)) {
      let from = unit;
      let pos = -1;
      let left = false;
      for (; k < anchors.length; k++) {
        const [next, at] = anchors[k];
        const i = at.startsWith('…')
          ? text.indexOf(at.slice(1), pos + 1)
          : pos < 0 && text.startsWith(at)
            ? 0
            : -1;
        if (i < 0) break;
        pos = i;
        if (next === null) {
          left = true;
          k++;
          break;
        }
        if (i === 0) from = next;
        unit = next;
      }
      if (!left && unit) ref = from === unit ? unit : span(from!, unit);
    }
    return { n, part: 0, raw, text: cleaned[n], ref, refUnit: ref, apparatus: !ref };
  });
  if (k < anchors.length) throw new Error(`${workId}: anchor not found: ${anchors[k].join(' ')}`);
  if (layout.hyphenated) mend(segments, rejoin);
  return segments;
}

const letters = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

const sutta = (id: string) => id.split(':')[0];

/**
 * Sujato's translations, split on SuttaCentral's paragraphs: each block is found, in order, in the
 * run of segments of one sutta it was made from. Its reference is that segment range, and its unit
 * the root paragraphs they belong to. Titles, headings and colophons are apparatus.
 */
export function bilara(workId: string, blocks: string[], all: BilaraSegment[]): Segment[] {
  const segments = all.map((s) => ({ ...s, letters: letters(s.text) })).filter((s) => s.letters);
  let stream = '';
  const first = new Map<number, number>();
  const ends = new Map<number, number>();
  segments.forEach((s, i) => {
    first.set(stream.length, i);
    stream += s.letters;
    ends.set(stream.length, i);
  });
  const range = (a: string, b: string) => (a === b ? a : `${a}-${b.split(':')[1]}`);
  let cursor = 0;
  const missing: string[] = [];
  const out = blocks.map((raw, n) => {
    const none = { n, part: 0, raw, text: raw, ref: null, refUnit: null, apparatus: true };
    const needle = letters(raw.replace(/^#\s*/, ''));
    if (!needle) return none;
    const within = (at: number) => {
      const [a, b] = [first.get(at), ends.get(at + needle.length)];
      return a !== undefined && b !== undefined && sutta(segments[a].id) === sutta(segments[b].id);
    };
    let at = stream.indexOf(needle, cursor);
    while (at >= 0 && !within(at)) at = stream.indexOf(needle, at + 1);
    if (at < 0) {
      missing.push(squash(raw).slice(0, 60));
      return none;
    }
    cursor = at + needle.length;
    const run = segments.slice(first.get(at), ends.get(cursor)! + 1);
    if (run.every((s) => s.heading)) return none;
    const [a, b] = [run[0], run[run.length - 1]];
    return { ...none, ref: range(a.id, b.id), refUnit: range(a.unit, b.unit), apparatus: false };
  });
  if (missing.length)
    throw new Error(`${workId}: not in the SuttaCentral translation:\n${missing.join('\n')}`);
  return out;
}

// The printed number of the line each block of the translation starts at: the tablets are broken.
const TABLETS = {
  Pennsylvania: [1, 41, 81, 131, 171, 208],
  Yale: [11, 40, 57, 72, 96, 136, 181, 210, 229, 281],
};

/**
 * Jastrow and Clay's translation of the two tablets, line for line beside their transliteration,
 * in passages of whole sentences of at least six lines. In Yale 16-24 it runs one line behind.
 */
export function gilgamesh(blocks: string[]): Segment[] {
  const starts = Object.entries(TABLETS).flatMap(([tablet, lines]) =>
    lines.map((line) => ({ tablet, line })),
  );
  let translation = false;
  const segments = blocks.flatMap((raw, n): Segment[] => {
    if (/^[A-Z ]+\.$/.test(raw.trim())) translation = raw.trim() === 'TRANSLATION.';
    const none = { n, part: 0, raw, text: raw, ref: null, refUnit: null, apparatus: true };
    if (!translation || !starts.length || !/^\t/.test(raw)) return [none];
    const { tablet, line } = starts.shift()!;
    const shifted = (k: number) => (tablet === 'Yale' && k > 15 && k < 24 ? k + 1 : k);
    const lines = raw.split('\n');
    const pieces: string[][] = [[]];
    lines.forEach((l, i) => {
      const piece = pieces[pieces.length - 1];
      piece.push(l);
      if (piece.length > 5 && /[^.][.!?]["')\]]*(?: \[\d+\])?$/.test(l) && lines.length - i > 6)
        pieces.push([]);
    });
    let at = line;
    return pieces.map((piece, part) => {
      const from = shifted(at);
      at += piece.length;
      const ref = `${tablet} ${from}-${shifted(at - 1)}`;
      const text = piece.map((l) => l.replace(/ \[\d+\]/g, '').trim()).join('\n');
      return {
        n,
        part,
        raw: piece.join('\n'),
        text,
        ref,
        refUnit: ref,
        apparatus: false,
        verse: true,
      };
    });
  });
  if (starts.length) throw new Error(`no translation of ${starts[0].tablet} ${starts[0].line}`);
  return segments;
}

export function segment(
  workId: string,
  blocks: string[],
  source?: Pick<SourceText, 'units' | 'segments'>,
): Segment[] {
  if (workId === 'gilgamesh-old-babylonian') return gilgamesh(blocks);
  if (ENGLISH[workId]) return english(workId, blocks, ENGLISH[workId]());
  if (ANCHORED[workId]) return anchored(workId, blocks, loadAnchors(workId));
  if (source?.segments) return bilara(workId, blocks, source.segments);
  if (ALIGNED.has(workId)) {
    if (!source) throw new Error(`${workId}: references come from the source text`);
    return aligned(blocks, source.units);
  }
  const scheme = SCHEMES[workId]?.();
  if (!scheme) throw new Error(`no reference scheme for ${workId}`);

  const start = blocks.findIndex((b) => scheme.start.test(b.trim()));
  if (start < 0) throw new Error(`${workId}: main text start not found`);
  const after = scheme.end
    ? blocks.findIndex((b, i) => i > start && scheme.end!.test(b.trim()))
    : -1;
  const end = after < 0 ? blocks.length : after;

  const corrections = scheme.corrected ? loadCorrections(workId) : {};
  return blocks.flatMap((block, n) => {
    if (n < start || n >= end) {
      return [{ n, part: 0, raw: block, text: block, ref: null, refUnit: null, apparatus: true }];
    }
    const pieces = scheme.split ? block.split(scheme.split) : [block];
    return pieces.map((raw, part) => {
      const step = scheme.read(raw.trim());
      const at = step.heading ? null : scheme.ref();
      return {
        n,
        part,
        raw,
        text: step.heading ? raw : correct(String(n), step.text, corrections),
        ref: at?.ref ?? null,
        refUnit: at?.refUnit ?? null,
        apparatus: !at,
      };
    });
  });
}
