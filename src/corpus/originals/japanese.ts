import { cached } from '../cache.js';
import { divided, loadOpenings } from './bhashya.js';
import { markupText } from './markup.js';
import type { SourceText } from './source.js';

const HOJOKI = 'https://www.aozora.gr.jp/cards/000196/files/975_15935.html';
const TSUREZUREGUSA = 'https://ja.wikisource.org/w/index.php?oldid=240240';

/**
 * An Aozora Bunko page without its variant readings, and with the common form of the one character
 * it can only describe. The 』 that closes each section of its edition is left out.
 */
export function aozoraText(html: string): string {
  const from = html.indexOf('<div class="main_text">');
  return markupText(
    html
      .slice(from, html.indexOf('<div class="bibliographical_information">', from))
      .replace(/※<span class="notes">［＃「(.)」の「.」に代えて「.」[^］]*］<\/span>/g, '$1'),
    () => false,
  ).replace(/（[^）]*）|』/g, '');
}

/**
 * Tsurezuregusa's sections by number, from a Wikisource page without its readings and the
 * annotator's notes, which it sets smaller.
 */
export function tsurezuregusa(wikitext: string): Map<string, string> {
  let text = wikitext
    .slice(wikitext.indexOf('\n1\n'), wikitext.indexOf('徒然草 終'))
    .replace(/\{\{([〱〲])\}\}/g, '$1')
    .replace(/\{\{(?:re|1|2)\}\}/g, '');
  for (let before = ''; before !== text;) {
    before = text;
    text = text
      .replace(/\{\{r\|([^{}|]*)\|[^{}|]*\}\}/g, '$1')
      .replace(/\{\{smaller\|[^{}]*\}\}/g, '');
  }
  const parts = text.split(/^(\d+)\s*$/m).slice(1);
  return new Map(
    parts.flatMap((unit, i) => (i % 2 ? [] : [[unit, parts[i + 1].trim()] as [string, string]])),
  );
}

const WORKS: Record<string, (cacheDir: string) => Promise<SourceText>> = {
  async hojoki(cacheDir) {
    const page = await cached(cacheDir, 'aozora-975.html', HOJOKI);
    const text = aozoraText(new TextDecoder('shift_jis').decode(page));
    return {
      license: 'Public domain (Aozora Bunko)',
      units: withUrl(divided(text, loadOpenings('hojoki')), HOJOKI),
    };
  },
  async 'essays-in-idleness'(cacheDir) {
    const page = await cached(cacheDir, 'ja-wikisource-240240.txt', `${TSUREZUREGUSA}&action=raw`);
    return {
      license: 'CC BY-SA 4.0 (Japanese Wikisource)',
      units: withUrl(tsurezuregusa(page.toString('utf-8')), TSUREZUREGUSA),
    };
  },
};

const withUrl = (units: Iterable<[string, string]>, url: string) =>
  new Map([...units].map(([unit, body]) => [unit, { body, url }]));

export const loadJapanese = (workId: string, cacheDir: string) => WORKS[workId](cacheDir);
