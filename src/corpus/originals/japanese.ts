import { cached } from '../cache.js';
import { divided, loadOpenings } from './bhashya.js';
import { markupText } from './markup.js';
import type { SourceText } from './source.js';

const HOJOKI = 'https://www.aozora.gr.jp/cards/000196/files/975_15935.html';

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

export async function loadJapanese(workId: string, cacheDir: string): Promise<SourceText> {
  const html = new TextDecoder('shift_jis').decode(
    await cached(cacheDir, 'aozora-975.html', HOJOKI),
  );
  return {
    license: 'Public domain (Aozora Bunko)',
    units: new Map(
      divided(aozoraText(html), loadOpenings(workId)).map(([unit, body]) => [
        unit,
        { body, url: HOJOKI },
      ]),
    ),
  };
}
