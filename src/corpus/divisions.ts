import type { Divisions } from './english.js';

const LOWER = /\p{Ll}/u;
const SMALL = /^(?:A|An|And|As|At|In|Its|Of|On|Or|The|To)$/;

/** A heading in capitals as a title: "THE OVER-SOUL" is "The Over-Soul". */
function titled(heading: string): string {
  return heading
    .replace(/[_.,:\s]+$/, '')
    .toLowerCase()
    .replace(/(^|[^\p{L}’'])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
    .replace(/(?<=[^:] )\p{L}+(?= )/gu, (w) => (SMALL.test(w) ? w.toLowerCase() : w));
}

const numeral = (s: string): number => {
  const v: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
  const n = [...s].map((c) => v[c]);
  return n.reduce((sum, x, i) => sum + (x < (n[i + 1] ?? 0) ? -x : x), 0);
};

const dotted = (division: string, paragraph: number) => `${division}.${paragraph}`;

/** The number that ends each verse of The Gospel of Buddha, set at the right margin. */
const VERSE_NUMBER = /\s+(\d+)(?=[^\S\n]*(?:\n|$)|(?<=\.\s\d+) \p{Lu})/gu;

/** A numbered division as "3.2", a named one as "Foreword 2". */
const numbered = (division: string, paragraph: number) =>
  /^\d/.test(division) ? dotted(division, paragraph) : `${division} ${paragraph}`;

/** What Alice Bailey's texts print around the words: page numbers, and signatures with a date. */
const unpaged = (raw: string) => raw.replace(/\s*\[\d+\]\s*$/, '').replace(/\s*\[\d+\]/g, '');
const SIGNED = /^(?:Alice A\. Bailey\.?|New York 1922\.|September|, 1922\.?)$/i;

/** A scan's text without its stray symbols and the marks of its notes. */
const scanned = (raw: string) =>
  raw
    .replace(/[‘“]{2,}/g, '“')
    .replace(/[’”]{2,}/g, '”')
    .replace(/¢(?=\.)/g, 'c')
    .replace(/[®©™°§«»<>{}|\\~^¢¥=#%@*_]+(?:\d{0,3}[®©™°*>]+)*/g, '')
    .replace(/(?<=\p{Ll}[.,;:?!’”]{1,3})\d{1,3}(?=\s|$)/gu, '')
    .replace(/\b8S?(?=\. ?D\.)/g, 'S')
    .replace(/(?<=\bD[.,]+ (?:[IVX]+, [\d, ]+; )?)(?:IT|TI)(?=[,.])/g, 'II')
    .replace(/\b(?:ITI|TIT|IIT|TII)\b/g, 'III')
    .replace(/(?<=\S)[^\S\n]+(?=[;?!,:](?:\s|$))/g, '')
    .replace(/ *(?:(?:\. ?){2,}\. *|\.\.(?=\p{L}))/gu, ' ... ')
    .replace(/^(?:['’"\-—,:;)]+|\.(?!\.))\s+|^['’"-](?=\p{Ll})/u, '')
    .replace(/(?<=\p{L}-)[ .:—-]+$|(?<!\.\.)\s+['’".:,—-]\s*$/u, '')
    .replace(/(?<=\p{Ll}[,;]?) ['’.—-](?=\s+\p{Ll})/gu, '')
    .replace(/(?<=\p{Ll}) ?\. ?\.(?= \p{Lu})/gu, '.')
    .replace(/(?<=(?:^|\s)[“‘])\s+(?=\p{L})/gu, '');

const RULE = /^(?:[*\s]+|[-‐]+|\\|\[Illustration.*\])$/;

// Project Gutenberg's Emerson: a title, mottoes, then the title again over the essay. Mottoes
// quoted from others are signed or in quotation marks.
function emerson(start: RegExp, title: RegExp, end?: RegExp): Divisions {
  let essay = '';
  return {
    start,
    end,
    read(text) {
      const opens = text.match(title);
      if (opens && essay !== `${titled(opens[1])}, motto`)
        return { open: (essay = `${titled(opens[1])}, motto`) };
      if (RULE.test(text) || /^(?:\[1\]|A LECTURE READ|Next Volume)/.test(text)) return 'apparatus';
      if (!LOWER.test(text) && !text.endsWith(',')) {
        return { open: (essay = titled(text.replace(/^[IVX]+\. /, '').replace('NONIM', 'NOMIN'))) };
      }
      const quoted = essay.endsWith('motto') && /^[“"_]/.test(text);
      return quoted ? 'apparatus' : 'text';
    },
    join: (d, p) => (d.endsWith('motto') ? d : `${d} ${p}`),
  };
}

const PROPHET: [RegExp, string][] = [
  [/^Then said Almitra, Speak to us of _Love/, 'On Love'],
  [/^Then Almitra spoke again/, 'On Marriage'],
  [/_Children_/, 'On Children'],
  [/_Giving_/, 'On Giving'],
  [/_Eating and Drinking_/, 'On Eating and Drinking'],
  [/_Work_/, 'On Work'],
  [/_Joy and Sorrow_/, 'On Joy and Sorrow'],
  [/_Houses_/, 'On Houses'],
  [/_Clothes_/, 'On Clothes'],
  [/_Buying and Selling_/, 'On Buying and Selling'],
  [/_Crime and Punishment_/, 'On Crime and Punishment'],
  [/_Laws_/, 'On Laws'],
  [/_Freedom_/, 'On Freedom'],
  [/_Reason and Passion_/, 'On Reason and Passion'],
  [/_Pain_/, 'On Pain'],
  [/_Self-Knowledge_/, 'On Self-Knowledge'],
  [/_Teaching_/, 'On Teaching'],
  [/_Friendship_/, 'On Friendship'],
  [/_Talking_/, 'On Talking'],
  [/_Time_/, 'On Time'],
  [/_Good and Evil_/, 'On Good and Evil'],
  [/_Prayer_/, 'On Prayer'],
  [/_Pleasure_/, 'On Pleasure'],
  [/_Beauty_/, 'On Beauty'],
  [/_Religion_/, 'On Religion'],
  [/_Death_/, 'On Death'],
];

/** What the papers' PDF files print around the text: page heads and feet, addresses, marginalia. */
const PAGE = new RegExp(
  `^(?:${[
    '(?:\\S{1,2} )*\\S{1,2}$',
    '\\((?:cid:35|\\w{1,3})\\)$',
    '\\*',
    '1 3$',
    '\\d{3,4}$',
    'Vol\\.:',
    'Animal Cognition \\(2023\\)',
    '(?:\\d* ?)Page \\d+ of 33',
    'Darwin’s agential materials: evolutionary implications of .*…',
    'M\\. Levin$',
    'https://doi',
    'Philosophies 2026',
    '\\d+ of 53$',
    '© 2022 The Linnean',
    'This is an Open Access article',
    'out by a process of neural decoding',
    'by a two-dimensional neural culture in an MEA',
    'to feed the brain\\. The collective',
    'motions to collect nearby loose cells',
    '\\(and others to be discovered; Bostrom',
    '\\d+ W\\. P\\. CLAWSON',
    'ENGINEERING NOVEL BODIES',
    '(?:334 Research|Ave\\., Suite|\\d Allen Discovery|\\d Wyss|at Harvard University)',
    '(?:ADDITIONAL )?KEYWORDS',
    'Keywords',
  ].join('|')})`,
);
const page = (text: string) => PAGE.test(text);

const printed = (raw: string) =>
  raw
    .replace(/(?:^|\n)1 3\s*(?:\f|$)/g, '\n')
    .replace(/[\u00a0\f]/g, ' ')
    .replace(/\s*\[\d+(?:[-–,\s]+\d+)*\]/g, '')
    // A citation that goes on in the next block.
    .replace(/\s*\[\d[\d–,\s-]*$|^[\d\s,–-]+\]/g, '')
    .replace(/(?<=\S) {2,}/g, ' ');

const CAPTION = /^(?:Fig\.|Figure) \d+/;

/**
 * A paper: its sections by their titles, shortened, each found by the title's opening words.
 * `split` captions go on in the next block.
 */
function paper(
  start: RegExp,
  end: RegExp,
  sections: [RegExp, string][],
  split?: RegExp,
): Divisions {
  let caption = '';
  return {
    start,
    end,
    notes: [/^Table \d/, (text) => page(text) || /^creating a new behaviour in/.test(text)],
    read(text) {
      const section = sections.find(([title]) => title.test(text));
      if (section) {
        return { open: section[1], text: /^(?:Abstract|The) ./.test(text) || undefined };
      }
      const goesOn = split?.test(caption);
      caption = CAPTION.test(text) ? text : '';
      return caption || goesOn || page(text) ? 'apparatus' : 'text';
    },
    clean: printed,
    opening: (text) => text.replace(/^Abstract\n/, ''),
    hyphenated: true,
  };
}

/** Notes end at a block that isn't indented, or at a heading in capitals. */
const NOTE_END = (text: string, raw: string) =>
  !/^ /.test(raw) || /^(?:SECTION|CHAP\.|PART|CONSID|THE END)/.test(text);

const PAGE_HEAD =
  /^(?:\w{1,3} )?(?:PROCESS AND REALITY|SPECULATIVE PHILOSOPHY|THE CATEGORE?I?C?AL SCHEME|SOME DERIVATIVE NOTIONS|FACT AND FORM|THE EXTENSIVE CONTINUUM|THE ORDER OF NATURE|ORGANISMS AND ENVIRONMENT|LOCKE ?AND ?HUME|FROM DESCARTES TO KANT|THE SUBJECTIVIST PRINCIPLE|SYMBOLIC REFERENCE|THE PROPOSITIONS|PROCESS|THE THEORY OF FEELINGS|THE PRIMARY FEELINGS|THE TRANSMISSION OF FEELINGS|PROPOSITIONS AND FEELINGS|(?:THE )?HIGHER PHASES OF EXPERIENCE|COORDINATE DIVISION|E ?XTENSIVE CONNECTION|DIAGRAMS I+|FLAT LOCI|STRAINS|MEASUREMENT|THE IDEAL OPPOSITES|GOD AND THE WORLD),?(?: \d+)?$/;

/** A note's number after a word or closing punctuation, but not one the text itself prints. */
const NOTE_MARK =
  /(?<!(?:Definition|Assumption|Section|Def\.|Ass\.|Def|Ass|July|paragraph|and|I,)\s?)(?<=\p{Ll}{2}|[a-z][.,;)][.,]?|[\]”’],?|’s)(?: ?\d(?: ?\d)?(?: \*)?| \*)(?=[\s.,;)])/gu;

/** Without the spaces a scan leaves inside brackets and before a closing quotation mark. */
const unspaced = (text: string) => text.replace(/(?<=\() (?=\p{L})|(?<=[\p{L}.]) (?=\))/gu, '');

const chapterNumeral = (text: string, heading: RegExp) => {
  const m = text.match(heading);
  return m ? numeral(m[1]) : null;
};

const WALDEN =
  /^(?:Economy|Where I Lived, and What I Lived For|Reading|Sounds|Solitude|Visitors|The Bean-Field|The Village|The Ponds|Baker Farm|Higher Laws|Brute Neighbors|House-Warming|Former Inhabitants and Winter Visitors|Winter Animals|The Pond in Winter|Spring|Conclusion)$/;

/** Each work's divisions, made anew for each reading, since they count as they go. */
export const ENGLISH: Record<string, () => Divisions> = {
  'emerson-essays-first-series': () =>
    emerson(/^HISTORY$|^I\. HISTORY$/, /^[IVX]+\. ([^\p{Ll}]+)$/u),

  'emerson-essays-second-series': () => emerson(/^THE POET\.$/, /^(?![IVX]+\. )([A-Z’ ,-]+\.)$/),

  walden: () => ({
    start: /^Economy$/,
    read(text) {
      if (/^(?:COMPLEMENTAL VERSES|THE END)$/.test(text)) return { open: null };
      if (text === 'ON THE DUTY OF CIVIL DISOBEDIENCE') return { open: 'Civil Disobedience' };
      if (RULE.test(text) || /^walden_pond_map$/.test(text)) return 'apparatus';
      return WALDEN.test(text) ? { open: text } : 'text';
    },
    clean: (raw) => raw.replace(/\s\*(?: +\*)+(?=\s|$)/g, ''),
  }),

  'the-prophet': () => {
    let speaking = false;
    return {
      start: /^Almustafa, the chosen and the beloved/,
      whole: true,
      read(text) {
        if (RULE.test(text)) return 'apparatus';
        const opens = PROPHET.find(([words]) => words.test(text));
        if (!speaking) {
          speaking = true;
          return { open: 'The Coming of the Ship', text: true };
        }
        if (/^And now it was evening/.test(text)) return { open: 'The Farewell', text: true };
        return opens ? { open: opens[1], text: true } : 'text';
      },
    };
  },

  'song-of-myself': () => ({
    start: /^1 I celebrate myself/,
    whole: true,
    read(text) {
      const section = text.match(/^(\d+) \S/);
      return section ? { open: section[1], text: true } : 'text';
    },
    clean: (raw) =>
      raw
        .replace(/^ +(?=\d+\n)/, '')
        .replace(/\n {5,}(?=\S)/g, ' ')
        .replace(/^ +/gm, ''),
    opening: (text) => text.replace(/^\d+\n/, ''),
  }),

  'theory-of-moral-sentiments': () => {
    let part = 0;
    let section = 0;
    const at = (chapter = '') => [part, section, chapter].filter(Boolean).join('.');
    return {
      start: /^PART I\. Of the PROPRIETY/,
      end: /^(?:FINIS|TRANSCRIBER)/,
      notes: [/^Footnote \d+:$/, NOTE_END],
      read(text) {
        if (/^PART [IVX]+\./.test(text)) {
          [part, section] = [part + 1, 1];
          return { open: null };
        }
        const heading = text.match(/^(SECTION|CHAP\.) ([IVX]+)\./);
        if (heading?.[1] === 'SECTION') section = numeral(heading[2]);
        if (heading) return { open: at(heading[1] === 'CHAP.' ? `${numeral(heading[2])}` : '') };
        if (text === 'INTRODUCTION.') return { open: at('intro') };
        if (/^CONSIDERATIONS Concerning the FIRST/.test(text)) return { open: 'Languages' };
        return RULE.test(text) || /^(?:Consisting of|THE END\.)/i.test(text) ? 'apparatus' : 'text';
      },
      join: (d, p) => (d === 'Languages' ? `${d} ${p}` : dotted(d, p)),
    };
  },

  'varieties-of-religious-experience': () => ({
    start: /^LECTURE I\. RELIGION AND NEUROLOGY\.$/,
    end: /^INDEX\.$/,
    read(text) {
      const lecture = text.match(/^LECTURES? ([IVX]+)(?:.*? AND ([IVX]+))?\. /);
      if (lecture) {
        const [from, to] = [lecture[1], lecture[2]].map((n) => n && numeral(n));
        return { open: to ? `${from}-${to}` : `${from}` };
      }
      if (text === 'POSTSCRIPT.') return { open: 'Postscript' };
      return RULE.test(text) || /^(?:Appendix|\(See note to p\..*|\d\.)$/.test(text)
        ? 'apparatus'
        : 'text';
    },
    clean: (raw) => raw.replace(/(?<=\S)\(\d{1,3}\)/g, '').replace(/‐/g, '-'),
    join: (d, p) => (d === 'Postscript' ? `${d} ${p}` : dotted(d, p)),
  }),

  'principles-of-psychology': () => ({
    start: /^PSYCHOLOGY\.$/,
    end: /^THE END\.$/,
    skip: [/^VOL II\.$/, /^PSYCHOLOGY\.$/],
    notes: [/^(?:FOOTNOTES:|\[\d+\] )/, (text) => /^CHAPTER [IVX]+\./.test(text)],
    read(text, raw) {
      const chapter = chapterNumeral(text, /^CHAPTER ([IVX]+)\./);
      if (chapter) return { open: `${chapter}` };
      const heading = !LOWER.test(text) || /^_[^_]+_$/.test(text) || /^\[Illustration/.test(text);
      const table = (raw.match(/\S {3,}\S/g)?.length ?? 0) > 1 || /[-=]{6}|\|.*\|/.test(raw);
      return heading || table || RULE.test(text) || /^(?:_?FIG\.|Fig\.) ?\d+/i.test(text)
        ? 'apparatus'
        : 'text';
    },
    clean: (raw) => raw.replace(/\[\d+\]/g, ''),
    join: dotted,
  }),

  'mysticism-underhill': () => {
    let part = 0;
    let heading = false;
    return {
      start: /^# PART ONE$/,
      end: /^# BIBLIOGRAPHY$/,
      notes: [/^(?:\^\d+\^ |NOTE TO THE TWELFTH)/, (text) => !/^(?:\^\d+\^|\\)/.test(text)],
      read(text) {
        const chapter = chapterNumeral(text, /^# CHAPTER ([IVX]+)$/);
        if (/^# PART (?:ONE|TWO)$/.test(text)) {
          part++;
          return { open: null };
        }
        if (chapter) heading = true;
        if (chapter) return { open: `${part}.${chapter}` };
        if (/^# (?:CONCLUSION|APPENDIX)$/.test(text)) return { open: titled(text.slice(2)) };
        if (/^#/.test(text) || RULE.test(text)) return 'apparatus';
        // The table of contents again, under each chapter's title.
        const summary = heading;
        heading = false;
        return summary ? 'apparatus' : 'text';
      },
      clean: (raw) =>
        raw
          .replace(/\^\d+\^/g, '')
          .replace(/\\/g, '')
          .replace(/---/g, '—')
          .replace(/\*/g, '')
          .replace(/\u00a0/g, ' ')
          .replace(/(?<=\p{Ll}{3}\.)(?=\p{Lu}\p{Ll})/gu, ' ')
          .replace(/(?<=\b(?:by|the))\.(?= \p{Ll})|(?<=\bpsycho-) /gu, ''),
      hyphenated: true,
      join: (d, p) => (/^\d/.test(d) ? dotted(d, p) : `${d} ${p}`),
    };
  },

  'process-and-reality-1929': () => {
    let [part, chapter, section] = [1, 1, 0];
    let noting = false;
    return {
      start: /^SPECULATIVE PHILOSOPHY SECTION I$/,
      end: /^Lir u\./,
      whole: true,
      read(text) {
        if (/^\S{1,4}$/.test(text) || PAGE_HEAD.test(text)) {
          noting = false;
          return 'apparatus';
        }
        if (/^(?:PART |DISCUSSIONS AND APPLICATIONS$)/.test(text)) {
          [part, chapter] = [part + 1, 0];
          return { open: null };
        }
        if (/^CHAPTER /.test(text)) [chapter, section] = [chapter + 1, 0];
        const heading = text.match(/(?:^| )SECTION ([IVXY]+)(?: The Categories)?$/);
        if (heading && chapter) {
          noting = false;
          return { open: `${part}.${chapter}.${++section}` };
        }
        if (/^CHAPTER /.test(text)) {
          return { open: text.endsWith('GOD AND THE WORLD') ? `5.2.${++section}` : null };
        }
        // The scan lost this heading; the table of contents gives "the Ultimate" to section II and
        // "Rationalism and Dogmatism" to section III.
        if (/^In its turn every philosophy will suffer/.test(text)) {
          return { open: `1.1.${++section}`, text: true };
        }
        noting ||= /^(?:(?:\d ?\d?|[‘’*'•]) (?=[A-Z‘“])|(?:\S{1,2} ){0,2}\/?Cf\b)/.test(text);
        // A note without its number.
        noting ||= /^Since this sentence was written/.test(text);
        return noting || !/\p{L}{3}/u.test(text) ? 'apparatus' : 'text';
      },
      clean: (raw) =>
        unspaced(raw)
          .replace(/ {2,}/g, ' ')
          .replace(/\n\s*\d ?\d? ?Cf\. [\s\S]*$/, '')
          .replace(/^\W*_ |[ .]_(?=\.?\s*$)| [_■<>] ?(?=\s)|[\^\\■]/g, '')
          .replace(/(?<=\w|'\w+[.,])\*/g, '’')
          .replace(/(?<=\p{L})\/(?=[\s’])’?/gu, ',’')
          .replace(/ +([;:,.])/g, '$1')
          .replace(/(?<=\p{L})\.\.(?=\s+\p{Lu}|\s*$)/gu, '.')
          .replace(/\((?:3|\})(?=[ .,)])/g, 'β')
          .replace(/wT(?=[a-z])/g, 'w')
          .replace(/\bverce\b/g, 'verae')
          .replace(NOTE_MARK, ''),
      hyphenated: true,
      corrected: true,
    };
  },

  'raja-yoga': () => {
    let sutras = 0;
    let aphorism = 0;
    return {
      start: /^RÂJA YOGA$/,
      end: /^APPENDIX\.$/,
      read(text) {
        const chapter = chapterNumeral(text, /^CHAPTER ([IVX]+)\.?$/);
        if (/^PATANJALI’S$/.test(text)) sutras = -1;
        if (sutras === -1 && text === 'INTRODUCTION.') return { open: 'Aphorisms, introduction' };
        if (chapter) {
          [sutras, aphorism] = [sutras ? chapter : 0, 0];
          return { open: sutras ? null : `${chapter}` };
        }
        if (!LOWER.test(text.replace('â', '')) || /^\*/.test(text)) return 'apparatus';
        const m = sutras > 0 && text.match(/^(\d+)[.,]? /);
        if (m && +m[1] === aphorism + 1) {
          return { open: `Sutra ${sutras}.${++aphorism}`, text: true };
        }
        return 'text';
      },
      clean: (raw) =>
        unspaced(raw)
          .replace(/(?<=\d[.,]?)\t/g, ' ')
          .replace(/\t */g, ' ')
          .replace(/ +(?=[;:?!,.])/g, '')
          .replace(/(?<=“) +/g, '')
          .replace(/(?<=\b[Pp]uru)[śfs]?ṣ?(?=as?\b)/g, 'ṣ')
          .replace(/\bSuumnâ+/g, 'Suṣumnâ')
          .replace(/(?<=\bPrâ)(?:ii)?(?=a\b)/g, 'ṇ')
          .replace(/(?<=\bYogî)(?=[a-z]{2}|a\b)/g, ' '),
      opening: (text) => text.replace(/^\d+[.,]? */, ''),
      corrected: true,
      join: (d, p) => (/^\d/.test(d) ? dotted(d, p) : /intro/.test(d) ? `${d} ${p}` : d),
    };
  },

  'shakti-and-shakta': () => {
    let chapter = 0;
    return {
      start: /^# Chapter One\./,
      read(text) {
        // Chapters V and X, and the notes to IV and VI, are by others.
        if (/^NOTE TO CHAPTER/.test(text)) return { open: null };
        if (/^# Chapter /.test(text)) {
          chapter++;
          return { open: chapter === 5 || chapter === 10 ? null : `${chapter}` };
        }
        return RULE.test(text) || /^\(J\. ?W\.\)$/.test(text) ? 'apparatus' : 'text';
      },
      clean: (raw) =>
        raw
          .replace(/\u00a0/g, ' ')
          .replace(/[*~\\]/g, '')
          .replace(/(?<!-)--(?!-)/g, '—')
          .replace(/(?<=\p{L})\.\.(?=\s+\p{Lu}|\s*$)/gu, '.'),
      hyphenated: true,
      corrected: true,
      join: dotted,
    };
  },

  'book-of-tea': () => ({
    start: /^I\. The Cup of Humanity$/,
    read(text) {
      const chapter = chapterNumeral(text, /^([IVX]+)\. [A-Z][\w -]+\.?$/);
      return chapter ? { open: `${chapter}` } : 'text';
    },
    join: dotted,
  }),

  bushido: () => ({
    start: /^BUSHIDO AS AN ETHICAL SYSTEM\.$/,
    end: /^明治/,
    notes: [/^\[Footnote \d+:/, () => true],
    read: (text) =>
      LOWER.test(text) ? 'text' : { open: titled(text).replace('Sword the', 'Sword, the') },
    clean: (raw) => raw.replace(/\*(?: \*)+/g, '…'),
  }),

  'essentials-of-mysticism': () => ({
    start: /^THE ESSENTIALS OF MYSTICISM$/,
    end: /^PRINTED IN GREAT BRITAIN/,
    notes: [/^Footnote \d+:$/, NOTE_END],
    read(text) {
      if (/^I+$/.test(text)) return 'apparatus';
      if (LOWER.test(text)) return 'text';
      const title = titled(text.replace(/^I+ /, '').replace(/[“”]/g, ''));
      return { open: title.replace('De L’enfant', 'de l’Enfant') };
    },
  }),

  'bioelectric-networks-levin': () => ({
    ...paper(
      /^Abstract/,
      /^Acknowledgements/,
      [
        [/^Abstract /, 'Abstract'],
        [/^Introduction: from/, 'Introduction'],
        [/^Beyond standard model organisms/, 'Beyond standard model organisms'],
        [/^Bioelectricity: the ancient/, 'Bioelectricity'],
        [/^Basal cognition without neurons/, 'Basal cognition without neurons'],
        [/^Memory and target morphology$/, 'Memory and target morphology'],
        [/^Re.writing morphogenetic memories/, 'Re-writing morphogenetic memories'],
        [/^Reprogrammability, external/, 'Reprogrammability'],
        [/^Creative problem.solving by/, 'Creative problem-solving'],
        [/^Navigation: an invariant/, 'Navigation'],
        [/^E pluribus unum$/, 'E pluribus unum'],
        [/^Interfacing with the collective/, 'Interfacing with the collective intelligence'],
        [/^Conclusion$/, 'Conclusion'],
      ],
      CAPTION,
    ),
    corrected: true,
  }),

  'darwins-agential-materials': () => ({
    ...paper(
      /^Abstract/,
      /^Acknowledgements/,
      [
        [/^Abstract /, 'Abstract'],
        [/^Introduction$/, 'Introduction'],
        [/^From genotype to phenotype/, 'From genotype to phenotype'],
        [/^Insights from collective intelligence/, 'Insights from collective intelligence'],
        [/^Developmental plasticity and evolution/, 'Developmental plasticity'],
        [/^Intelligence and evolution: the/, 'Intelligence and evolution'],
        [/^Scaling up from cellular competency/, 'Scaling up'],
        [/^Bioelectric control: a mechanism/, 'Bioelectric control'],
        [/^Morphogenetic control as a/, 'Morphogenetic control'],
        [/^Bioelectric networks as reprogrammable/, 'Bioelectric networks'],
        [/^Multiple modalities for/, 'Multiple modalities'],
        [/^Beginner’s mind: self/, 'Beginner’s mind'],
        [/^An evolutionary intelligence ratchet$/, 'An evolutionary intelligence ratchet'],
        [/^Implications of multiscale competency/, 'Implications of multiscale competency'],
        [/^Conclusion$/, 'Conclusion'],
        [/^Future directions for research$/, 'Future directions'],
        [/^Impacts beyond evolutionary biology$/, 'Impacts beyond evolutionary biology'],
      ],
      /^Fig\. 1 /,
    ),
    corrected: true,
  }),

  'endless-forms-2': () => ({
    ...paper(/^The rich variety of biological/, /^ACKNOWLEDGEMENTS/, [
      [/^The rich variety of biological/, 'Abstract'],
      [/^INTRODUCTION: OPEN/, 'Introduction'],
      [/^THE NEED TO GO BEYOND/, 'The need to go beyond standard model species'],
      [/^SYNTHETIC BEINGS: EXPANDING/, 'Synthetic beings'],
      [/^BASAL COGNITION AND DIVERSE/, 'Basal cognition and diverse intelligences'],
      [/^MULTI-SCALE COMPETENCY/, 'Multi-scale competency potentiates evolution'],
      [/^EVOLUTION HAS ALREADY/, 'Evolution has already learned to generalize'],
      [/^CHIMAERISM HELPS/, 'Chimaerism helps to dissolve outdated concepts'],
      [/^WHAT IS NEXT/, 'What is next'],
      [/^TOWARDS A NEW ETHICS/, 'Towards a new ethics'],
      [/^CONCLUSION/, 'Conclusion'],
    ]),
    skip: [/^My son, if you would/, /^Examples of novel/],
    corrected: true,
  }),

  'ingressing-minds': () => {
    const divisions = paper(/^Abstract$/, /^Funding:/, [[/^Abstract$/, 'Abstract']]);
    return {
      ...divisions,
      notes: [/^(?:Table \d|Academic Editors)/, (text) => page(text) || /^1\. Overview/.test(text)],
      read(text, raw) {
        const section = text.match(/^(\d(?:\.\d)?)\. [A-Z].*[^.]$/);
        return section && text.length < 120
          ? { open: `§${section[1]}` }
          : divisions.read(text, raw);
      },
      clean: (raw) => printed(raw).replace(/(?<=\p{Ll}{4})\d{1,2}(?=[\s.,;:)—–])/gu, ''),
      corrected: true,
      join: (d, p) => (d === 'Abstract' ? d : `${d} ¶${p}`),
    };
  },

  'iit-4-0': () => ({
    start: /./,
    cut: true,
    read: (text) => (page(text) ? 'apparatus' : 'text'),
    clean: (raw) =>
      printed(raw.replace(/(?:^|\n)PLOS COMPUTATIONAL BIOLOGY\n[^]*/, '')).replace(
        'causeeffect',
        'cause–effect',
      ),
    hyphenated: true,
  }),

  'claudes-constitution': () => ({
    start: /./,
    cut: true,
    read: () => 'text',
    clean: (raw) =>
      raw
        .replace(/(?:^|\n) *Claude’s Constitution—January 2026[^\n]*(?:\n\f?|$)/g, '\n')
        .replace(/[\f]/g, '')
        .replace(/big-\s+(?=picture)/, 'big-')
        .replace(/^ {12}/gm, ''),
    hyphenated: true,
  }),

  'openai-model-spec': () => ({
    start: /./,
    cut: true,
    whole: true,
    read: () => 'text',
    clean: (raw) => raw.replace(/\*+(?=\S)|(?<=\S)\*+/g, '').replace(/(?<!\S)\* /g, '• '),
  }),

  'consciousness-of-the-atom': () => ({
    start: /^FOREWORD$/,
    read(text) {
      const lecture = chapterNumeral(text, /^LECTURE ([IVX]+)$/);
      if (lecture) return { open: `${lecture}` };
      if (text === 'FOREWORD') return { open: 'Foreword' };
      return SIGNED.test(text) ? 'apparatus' : 'text';
    },
    clean: unpaged,
    corrected: true,
    join: numbered,
  }),

  'soul-and-its-mechanism': () => ({
    start: /^CHAPTER I - INTRODUCTION$/,
    end: /^BIBLIOGRAPHY$/,
    // Two tables of the glands, and an extract from another author.
    skip: [
      /^(?:Name|CENTRES|The following extract from a recent publication .*)$/,
      /^(?:Thus we have distributed|A second fact, even more|It has been interesting to note)/,
    ],
    read(text) {
      const chapter = chapterNumeral(text, /^CHAPTER ([IVX]+) - /);
      if (chapter) return { open: `${chapter}` };
      if (text === 'APPENDIX') return { open: 'Appendix' };
      return /^\d+$/.test(text) ? 'apparatus' : 'text';
    },
    clean: (raw) =>
      unpaged(raw)
        .replace(/\s*[[{][ivxlc]+[\]}]\s*\d+/g, '')
        .replace(/`/g, "'"),
    corrected: true,
    join: numbered,
  }),

  'initiation-human-and-solar': () => ({
    start: /^FOREWORD$/,
    // The glossary.
    end: /^Adept$/,
    // Tables of the rays, of the three departments and of the secrets of initiation.
    skip: [
      /^(?:1st Ray\.{3}.*|Consciousness|Secret of Initiation Logos)$/,
      /^(?:Remember carefully that we|All human beings belong|As the student will observe)/,
    ],
    read(text) {
      // The heading of chapter XVI has a lowercase L for its last numeral.
      const chapter = chapterNumeral(text.replace(/^(CHAPTER XV)l/, '$1I'), /^CHAPTER ([IVX]+) - /);
      if (chapter) return { open: `${chapter}` };
      if (text === 'FOREWORD') return { open: 'Foreword' };
      if (text === 'THE CONSTITUTION OF MAN') return { open: 'Constitution of Man' };
      return SIGNED.test(text) ||
        /^(?:Chart —|CHART:|Key to Diagram|RULES for APPLICANTS$)/.test(text)
        ? 'apparatus'
        : 'text';
    },
    clean: unpaged,
    corrected: true,
    join: numbered,
  }),

  'letters-on-occult-meditation': () => {
    let outline = false;
    return {
      start: /^LETTER I - /,
      end: /^GLOSSARY$/,
      // Tables of the rays and colours, and of the schools.
      skip: [
        /^(?:FIRST SOLAR SYSTEM|1\. ?Life Aspect .*|Exoteric Esoteric|Preparatory Grades Advanced School)$/,
        /^(?:In the activity system you have|This is but one of the ways|Only four as yet can be|There is also planned a)/,
      ],
      read(text) {
        const letter = chapterNumeral(text, /^LETTER ([IVX]+)(?:\.? -|$)/);
        if (letter) {
          outline = !/Part [23]$/.test(text);
          return { open: `${letter}` };
        }
        const dated =
          /^(?:Sunday, )?(?:May|June|July|August|September|October|November) \w+,? 19\d\d\.?$/;
        if (dated.test(text)) {
          outline = false;
          return 'apparatus';
        }
        return outline || text === '[See DIAGRAM]' ? 'apparatus' : 'text';
      },
      clean: unpaged,
      corrected: true,
      join: dotted,
    };
  },

  'gospel-of-buddha': () => {
    let chapter: number | null = null;
    let verse = 0;
    let paragraph = 0;
    return {
      start: /^PREFACE\.$/,
      end: /^TABLE OF REFERENCE\.$/,
      whole: true,
      read(text, raw) {
        if (text === 'PREFACE.') return { open: 'Preface' };
        if (text === 'PRONUNCIATION.') chapter = 0;
        if (chapter === null) {
          return RULE.test(text) || text === 'Paul Carus.'
            ? 'apparatus'
            : { open: `Preface ${++paragraph}`, text: true };
        }
        const heading = !LOWER.test(text);
        const opened = heading && chapterNumeral(text, /^([IVXLC]+)(?:\.|$)/);
        if (opened) [chapter, verse] = [opened, 0];
        if (!chapter) return { open: null };
        if (heading || RULE.test(text)) return 'apparatus';
        // Some verses have no number, some a misprinted one, and some blocks hold two.
        const [first, last = first] = [...raw.matchAll(VERSE_NUMBER)].map((m) => Number(m[1]));
        if (!last) return { open: `${chapter}.${verse + 1}`, text: true };
        const range = first < last ? `${first}-${last}` : `${Math.max(last, verse + 1)}`;
        verse = Math.max(last, verse + 1);
        return { open: `${chapter}.${range}`, text: true };
      },
      opening: (text) => text.replace(VERSE_NUMBER, ''),
      corrected: true,
    };
  },

  // A sutra and its commentary are one unit. The file holds the text three times; one is kept.
  'light-of-the-soul': () => ({
    start: /./,
    cut: true,
    whole: true,
    read: () => 'text',
    clean: unpaged,
    corrected: true,
  }),

  // A scan of the first edition, whose footnotes, page heads and charts are listed by block.
  'treatise-on-cosmic-fire': () => ({
    start: /./,
    cut: true,
    left: true,
    read: () => 'text',
    clean: scanned,
    hyphenated: true,
    corrected: true,
    join: (d, p) => (/\d$/.test(d) && /^[A-Z][a-z]/.test(d) ? dotted(d, p) : numbered(d, p)),
  }),
};
