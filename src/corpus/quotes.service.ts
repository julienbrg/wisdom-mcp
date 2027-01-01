import { Inject, Injectable } from '@nestjs/common';
import { DB, type Db } from '../database/database.module.js';
import { STOP_WORDS } from './search.service.js';
import { romanizeSanskrit, toDevanagari } from './transcription/sanskrit.js';

const FTS_CANDIDATES = 500;
/** Scoring is slower than looking for an exact match, so only the best ranked are scored. */
const SCORED = 50;
const RETURNED = 5;
const MIN_CHARS = 3;

export interface QuoteMatch {
  id: string;
  author: string;
  title: string;
  ref: string;
  text: 'original' | 'translation';
  /** 1 for an exact match, or the share of the quote's character trigrams found close together. */
  score: number;
}

export interface QuoteCheck {
  exact: QuoteMatch[];
  candidates: QuoteMatch[];
}

interface Row {
  id: string | null;
  work: string;
  unit: string;
  language: string;
  author: string;
  title: string;
  ref: string;
  body: string;
}

export class QuoteError extends Error {}

/**
 * Lowercased, without section markers, whitespace or punctuation; diacritics are kept. Latin
 * editions write "brevem" or "breuem", "iam" or "jam", so v is read as u and j as i; æ, œ and ß
 * are read as the two letters they join. Devanagari is read in transcription, as some of the
 * Sanskrit originals are, with the signs of ISO 15919 for ṃ and ḷ.
 */
export function canonical(text: string): string {
  return (
    text
      .normalize('NFKC')
      .replace(/[\u0900-\u097f]+/g, (run) => romanizeSanskrit(run).normalize('NFKC'))
      .replace(/\(\d+(?:\.\d+)*\)/g, '')
      .toLowerCase()
      .replace(/[\p{P}\p{S}\p{Z}\s]/gu, '')
      // Persian vowel marks, joiners and direction marks, and the Arabic forms of two letters.
      .replace(/[\u064b-\u0655\u0670\u0640\p{Cf}]/gu, '')
      .replace(/[يى]/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/ۀ/g, 'ه')
      .replace(/v/g, 'u')
      .replace(/j/g, 'i')
      .replace(/ṁ/g, 'ṃ')
      .replace(/ḻ/g, 'ḷ')
      .replace(/æ/g, 'ae')
      .replace(/œ/g, 'oe')
      .replace(/ß/g, 'ss')
  );
}

function trigrams(text: string): Set<string> {
  const chars = [...text];
  const set = new Set<string>();
  for (let i = 0; i + 3 <= chars.length; i++) set.add(chars.slice(i, i + 3).join(''));
  return set;
}

/**
 * The largest share of the trigrams found close together. A long text holds most of them
 * somewhere, so they count only within twice the length of the quote; never 1, as it isn't exact.
 */
function similarity(body: string, grams: Set<string>, length: number): number {
  let best = 0;
  for (let at = 0; at === 0 || at + length < body.length; at += length) {
    const near = body.slice(at, at + 2 * length);
    let found = 0;
    for (const g of grams) if (near.includes(g)) found++;
    best = Math.max(best, found / grams.size);
  }
  return Math.min(best, 0.99);
}

const phrase = (s: string) => `"${s.replace(/"/g, '""')}"`;

@Injectable()
export class QuotesService {
  private readonly originals;
  private readonly translations;
  private readonly works;

  constructor(@Inject(DB) db: Db) {
    this.originals = db.prepare<{ match: string; work: string | null; limit: number }, Row>(
      `select (select p.id from passages p join texts t on t.id = p.text_id
               where p.work_id = o.work_id and p.ref_unit = o.ref_unit
                 and p.is_apparatus = 0 and t.quotable = 1
               order by p.position limit 1) as id,
              o.work_id as work, o.ref_unit as unit, w.original_language as language,
              w.author, w.title, o.ref_unit as ref, o.body
       from originals_fts
       join originals o on o.id = originals_fts.rowid
       join works w on w.id = o.work_id
       where originals_fts match @match and (@work is null or o.work_id = @work)
       order by rank
       limit @limit`,
    );
    this.translations = db.prepare<{ match: string; work: string | null; limit: number }, Row>(
      `select p.id, p.work_id as work, p.ref_unit as unit, w.original_language as language,
              w.author, w.title, coalesce(p.ref, p.ref_unit) as ref, p.body
       from passages_fts
       join passages p on p.rowid = passages_fts.rowid
       join texts t on t.id = p.text_id
       join works w on w.id = p.work_id
       where passages_fts match @match and (@work is null or p.work_id = @work)
         and p.is_apparatus = 0 and t.quotable = 1 and p.ref_unit is not null
       order by bm25(passages_fts, 1.0, 0.0)
       limit @limit`,
    );
    this.works = db.prepare<
      [],
      { id: string; author: string; title: string; original_title: string | null }
    >('select id, author, title, original_title from works order by id');
  }

  check(quote: string, work?: string): QuoteCheck {
    const q = canonical(quote);
    if ([...q].length < MIN_CHARS) {
      throw new QuoteError(`The quote needs at least ${MIN_CHARS} letters to check.`);
    }
    const workId = work ? this.resolveWork(work) : null;
    const grams = trigrams(q);

    const found = new Map<string, QuoteMatch>();
    const add = (rows: Row[], stored: QuoteMatch['text']) => {
      for (const [i, r] of rows.entries()) {
        // The passages of a work written in English are its original, already matched by unit.
        const text = r.language === 'en' ? 'original' : stored;
        const key = text === 'original' ? `${r.work}\0${r.unit}` : r.id;
        if (!r.id || !key || found.get(key)?.score === 1) continue;
        const body = canonical(r.body);
        const exact = body.includes(q);
        if (!exact && i >= SCORED) continue;
        const score = exact ? 1 : similarity(body, grams, q.length);
        if (score <= (found.get(key)?.score ?? -1)) continue;
        found.set(key, { id: r.id, author: r.author, title: r.title, ref: r.ref, text, score });
      }
    };

    // Trigrams within each run of letters, so an altered word still finds its neighbours.
    const runs = quote
      .normalize('NFKC')
      .toLowerCase()
      .split(/[\p{P}\p{S}\p{Z}\s]+/u);
    const iast = /[āīūṛṝṅñṭḍṇśṣṃṁḥ]/.test(quote.normalize('NFKC').toLowerCase());
    const spellings = runs.flatMap((r) => {
      const folded = canonical(r);
      const latin = romanizeSanskrit(r).replace(/ṁ/g, 'ṃ');
      const devanagari = iast ? [toDevanagari(latin)] : [];
      return [r, latin, folded, folded.replace(/u/g, 'v'), ...devanagari];
    });
    const segments = new Set(spellings.flatMap((r) => [...trigrams(r)]));
    if (segments.size) {
      add(
        this.originals.all({
          match: [...segments].map(phrase).join(' OR '),
          work: workId,
          limit: FTS_CANDIDATES,
        }),
        'original',
      );
    }

    const words = (quote.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(
      (w) => w.length > 1 && !STOP_WORDS.has(w),
    );
    if (words.length) {
      add(
        this.translations.all({
          match: `body : (${[...new Set(words)].map(phrase).join(' OR ')})`,
          work: workId,
          limit: FTS_CANDIDATES,
        }),
        'translation',
      );
    }

    const matches = [...found.values()];
    const exact = matches.filter((m) => m.score === 1).slice(0, RETURNED);
    if (exact.length) return { exact, candidates: [] };
    const candidates = matches
      .filter((m) => m.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, RETURNED);
    return { exact, candidates };
  }

  /** Accepts a work id, or part of its title, original title or author. */
  private resolveWork(work: string): string {
    const all = this.works.all();
    const needle = work.trim().toLowerCase();
    const byId = all.find((w) => w.id === needle);
    if (byId) return byId.id;
    const found = all.filter((w) =>
      [w.title, w.original_title, w.author].some((f) => f?.toLowerCase().includes(needle)),
    );
    if (found.length === 1) return found[0].id;
    const ids = (found.length ? found : all).map((w) => w.id).join(', ');
    throw new QuoteError(
      found.length
        ? `"${work}" matches several works: ${ids}. Pass one of these ids.`
        : `No work matches "${work}". Known works: ${ids}.`,
    );
  }
}
