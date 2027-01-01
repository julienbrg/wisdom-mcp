import { Inject, Injectable } from '@nestjs/common';
import { DB, type Db } from '../database/database.module.js';

export const MAX_IDS = 10;
const MAX_WORDS = 6000;

const ENGLISH = 'en';

const LANGUAGES: Record<string, string> = {
  ae: 'Avestan',
  lzh: 'Classical Chinese',
  pli: 'Pali',
  san: 'Sanskrit',
  bod: 'Tibetan',
  cop: 'Coptic',
  egy: 'Ancient Egyptian',
  akk: 'Akkadian',
  non: 'Old Norse',
  ja: 'Classical Japanese',
  grc: 'Ancient Greek',
  hbo: 'Ancient Hebrew',
  jrb: 'Judeo-Arabic',
  lat: 'Latin',
  fa: 'Persian',
  bn: 'Bengali',
  enm: 'Middle English',
  fr: 'French',
  es: 'Spanish',
  it: 'Italian',
  de: 'German',
  da: 'Danish',
  [ENGLISH]: 'English',
};

const SCHEMES: Record<string, string> = {
  lzh: 'Hanyu Pinyin, classical readings',
  cop: 'Library of Congress romanization',
  grc: 'romanization',
  hbo: 'romanization',
  san: 'IAST',
};

interface Unit {
  workId: string;
  refUnit: string;
  hits: { id: string; ref: string | null }[];
}

interface UnitRow {
  author: string;
  title: string;
  original_title: string | null;
  original_language: string;
  translator: string | null;
  year: number | null;
}

export interface ReadResult {
  text: string;
  truncated: boolean;
  missing: string[];
}

@Injectable()
export class PassagesService {
  private readonly passage;
  private readonly unit;
  private readonly original;
  private readonly aid;

  constructor(@Inject(DB) db: Db) {
    this.passage = db.prepare<[string], { work_id: string; ref_unit: string; ref: string | null }>(
      `select p.work_id, p.ref_unit, p.ref from passages p join texts t on t.id = p.text_id
       where p.id = ? and p.is_apparatus = 0 and t.quotable = 1 and p.ref_unit is not null`,
    );
    this.unit = db.prepare<[string], UnitRow>(
      `select w.author, w.title, w.original_title, w.original_language, t.translator, t.year
       from works w left join texts t on t.work_id = w.id and t.quotable = 1
       where w.id = ? limit 1`,
    );
    this.original = db.prepare<
      [string, string],
      {
        language: string;
        body: string;
        transcription: string | null;
        source_url: string;
        license: string;
      }
    >(
      `select language, body, transcription, source_url, license from originals
       where work_id = ? and ref_unit = ?`,
    );
    this.aid = db.prepare<[string, string], { id: string; body: string }>(
      `select p.id, p.body from passages p join texts t on t.id = p.text_id
       where p.work_id = ? and p.ref_unit = ? and p.is_apparatus = 0 and t.quotable = 1
       order by p.position`,
    );
  }

  /** One block per reference unit, so hits that share a unit are returned once. */
  read(ids: string[]): ReadResult {
    const units = new Map<string, Unit>();
    const missing: string[] = [];
    for (const id of new Set(ids)) {
      const p = this.passage.get(id);
      if (!p) {
        missing.push(id);
        continue;
      }
      const key = `${p.work_id}\0${p.ref_unit}`;
      if (!units.has(key)) units.set(key, { workId: p.work_id, refUnit: p.ref_unit, hits: [] });
      units.get(key)!.hits.push({ id, ref: p.ref });
    }

    const share = Math.floor(MAX_WORDS / Math.max(units.size, 1));
    let truncated = false;
    const blocks = [...units.values()].map((u) => {
      const block = this.format(u, share);
      truncated ||= block.truncated;
      return block.text;
    });
    if (missing.length) blocks.push(`Not found or not quotable: ${missing.join(', ')}.`);
    const isEnglish = [...units.values()].map((u) => this.isEnglish(u.workId));
    if (isEnglish.includes(false)) {
      blocks.push(
        `No authorised modern translation is stored for ${isEnglish.includes(true) ? 'the passages in other languages' : 'these passages'}: ` +
          'translate the original yourself and label the translation as your own.',
      );
    }
    if (isEnglish.includes(true)) {
      blocks.push(
        'Passages written in English need no translation: quote them as they stand. For a ' +
          'reader of another language, add your own translation, labelled as such.',
      );
    }
    return { text: blocks.join('\n\n'), truncated, missing };
  }

  private isEnglish(workId: string) {
    return this.unit.get(workId)!.original_language === ENGLISH;
  }

  private format(u: Unit, share: number) {
    const w = this.unit.get(u.workId)!;
    const original = this.original.get(u.workId, u.refUnit);
    const translation = this.aid.all(u.workId, u.refUnit);
    const aidLabel = `${w.translator ?? 'unknown translator'}${w.year ? `, ${w.year}` : ''}, public domain`;
    const lines = [
      `${w.author}, ${w.title}${w.original_title ? ` (${w.original_title})` : ''}, ${u.refUnit}`,
      `Covers hits: ${u.hits.map((h) => (h.ref ? `${h.id} (${h.ref})` : h.id)).join(', ')}.`,
    ];

    if (!original) {
      const cut = cutAroundHit(translation, u.hits, share);
      lines.push(
        'No original is available for this passage: quote the translation below with its ' +
          'translator and year.',
        '',
        `TRANSLATION (quote this; ${aidLabel})`,
        cut.text +
          (cut.cut ? `\n[Cut at about ${share} words; reference ${u.refUnit} continues.]` : ''),
      );
      return { text: lines.join('\n'), truncated: cut.cut };
    }

    const language = LANGUAGES[original.language] ?? original.language;
    const orig = cutWords(original.body, share, true);
    // The transcription follows the original word for word, so it is cut to the same length.
    const transcription = original.transcription
      ? cutWords(original.transcription, countWords(orig.text)).text
      : '';
    // The stored text of a work written in English is its original, not a translation.
    const aidBudget = Math.max(share - countWords(orig.text) - countWords(transcription), 0);
    const aidCut = cutAroundHit(
      w.original_language === ENGLISH ? [] : translation,
      u.hits,
      aidBudget,
    );
    const aid = aidCut.text;

    lines.push(
      `Original language: ${language}. Source: ${original.source_url} (${original.license}).`,
      '',
      'ORIGINAL (quote this)',
      orig.text +
        (orig.cut
          ? `\n[Cut to stay within the size limit; reference ${u.refUnit} continues.]`
          : ''),
    );
    if (transcription) {
      const scheme = SCHEMES[original.language] ?? 'transcription';
      lines.push(
        '',
        `TRANSCRIPTION (pronunciation aid, ${scheme}; not the source, do not quote it as the original)`,
        transcription,
      );
    }
    if (aid) {
      lines.push(
        '',
        `AID TRANSLATION (${aidLabel})`,
        aid + (aidCut.cut ? '\n[Aid translation cut to stay within the size limit.]' : ''),
      );
    } else if (aidCut.cut) {
      lines.push('', '[Aid translation left out to stay within the size limit.]');
    }
    return { text: lines.join('\n'), truncated: orig.cut || aidCut.cut };
  }
}

/** From the start, or from the first hit when it lies past the limit. */
function cutAroundHit(
  passages: { id: string; body: string }[],
  hits: { id: string }[],
  max: number,
) {
  const join = (from: number, to?: number) =>
    passages
      .slice(from, to)
      .map((p) => p.body)
      .join('\n\n');
  const hit = Math.max(
    passages.findIndex((p) => hits.some((h) => h.id === p.id)),
    0,
  );
  if (!hit || countWords(join(0, hit + 1)) <= max) return cutWords(join(0), max);
  const { text } = cutWords(join(hit), max);
  return { text: text && `[Earlier passages left out.]\n${text}`, cut: true };
}

// Each Chinese character counts as a word, since Classical Chinese has no spaces.
const WORD = /\p{Script=Han}|[^\s\p{Script=Han}]*[\p{L}\p{N}][^\s\p{Script=Han}]*/gu;
const SENTENCE_END = /[.!?;:·。！？；：׃।॥|؟؛]["'”’»)\]]*(?=\s|$)|[。！？；]/gu;

export function countWords(text: string): number {
  return text.match(WORD)?.length ?? 0;
}

export function cutWords(text: string, max: number, atSentence = false) {
  let n = 0;
  let end = -1;
  for (const m of text.matchAll(WORD)) {
    if (++n > max) {
      end = m.index;
      break;
    }
  }
  if (end < 0) return { text, cut: false };

  let head = text.slice(0, end);
  if (atSentence) {
    const last = [...head.matchAll(SENTENCE_END)].at(-1);
    const sentence = last ? last.index + last[0].length : 0;
    // Persian verse has little punctuation, and its lines are the closest thing to sentences.
    const at = sentence < head.length / 2 ? Math.max(sentence, head.lastIndexOf('\n')) : sentence;
    if (at > 0) head = head.slice(0, at);
  }
  return { text: head.trimEnd(), cut: true };
}
