import { cached } from '../cache.js';
import { divided, loadOpenings } from './bhashya.js';
import { markupText } from './markup.js';
import type { SourceText } from './source.js';

const COMMIT = '7a838f655fbcc8232caccf9c155857e658452779';
const TEXTS: Record<string, string> = { 'diamond-sutra': 'T08n0235' };

/** The sutra alone: not the title, the translator's name, or a spell added at the end. */
export const cbetaText = (xml: string) =>
  markupText(
    xml
      .slice(xml.indexOf('<body>'), xml.indexOf('</body>'))
      .replace(/\n/g, '')
      .replace(/<(cb:div) type="w">[\s\S]*?<\/\1>/g, ''),
    (tag) => /^(?:cb:(?:docnumber|juan|mulu)|byline|head|note|rdg)$/.test(tag),
  );

export async function loadCbeta(workId: string, cacheDir: string): Promise<SourceText> {
  const id = TEXTS[workId];
  const path = `T/${id.slice(0, 3)}/${id}.xml`;
  const xml = await cached(
    cacheDir,
    `cbeta-${id}.xml`,
    `https://raw.githubusercontent.com/cbeta-org/xml-p5/${COMMIT}/${path}`,
  );
  const url = `https://cbetaonline.dila.edu.tw/zh/${id.replace(/^(T)\d+n/, '$1')}`;
  return {
    license: 'CC BY-NC-SA 4.0 (CBETA)',
    units: new Map(
      divided(cbetaText(xml.toString('utf-8')), loadOpenings(workId)).map(([unit, body]) => [
        unit,
        { body, url },
      ]),
    ),
  };
}
