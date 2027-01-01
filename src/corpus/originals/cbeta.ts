import { cached } from '../cache.js';
import { divided, loadOpenings } from './bhashya.js';
import { markupText } from './markup.js';
import type { SourceText } from './source.js';

const COMMIT = '7a838f655fbcc8232caccf9c155857e658452779';
const TEXTS: Record<string, string> = { 'diamond-sutra': 'T08n0235', mumonkan: 'T48n2005' };

const body = (xml: string) =>
  xml.slice(xml.indexOf('<body>'), xml.indexOf('</body>')).replace(/\n/g, '');

const text = (xml: string) =>
  markupText(xml, (tag) => /^(?:cb:(?:docnumber|juan|mulu)|byline|head|note|rdg)$/.test(tag));

/** The sutra alone: not the title, the translator's name, or a spell added at the end. */
export const cbetaText = (xml: string) =>
  text(body(xml).replace(/<(cb:div) type="w">[\s\S]*?<\/\1>/g, ''));

/**
 * The 48 cases that follow the contents, each up to its verse since Wumen's postface runs on from
 * the last, and the 49th that Amban adds, with the letter before it.
 */
export function koans(xml: string): [unit: string, body: string][] {
  const divisions = body(xml)
    .split(/(?=<cb:div )/)
    .map((d) => d.split('</cb:div>')[0]);
  const titled = (title: string) => divisions.findIndex((d) => d.includes(`>${title}</cb:mulu>`));
  const first = titled('目錄') + 1;
  const added = titled('第四十九則語');
  return [
    ...divisions.slice(first, first + 48).map((d) => d.replace(/<\/lg>[^]*$/, '</lg>')),
    divisions.slice(added - 1, added + 1).join(''),
  ].map((d, i) => [`${i + 1}`, text(d)]);
}

export async function loadCbeta(workId: string, cacheDir: string): Promise<SourceText> {
  const id = TEXTS[workId];
  const path = `T/${id.slice(0, 3)}/${id}.xml`;
  const file = await cached(
    cacheDir,
    `cbeta-${id}.xml`,
    `https://raw.githubusercontent.com/cbeta-org/xml-p5/${COMMIT}/${path}`,
  );
  const xml = file.toString('utf-8');
  const url = `https://cbetaonline.dila.edu.tw/zh/${id.replace(/^(T)\d+n/, '$1')}`;
  return {
    license: 'CC BY-NC-SA 4.0 (CBETA)',
    units: new Map(
      (workId === 'mumonkan' ? koans(xml) : divided(cbetaText(xml), loadOpenings(workId))).map(
        ([unit, body]) => [unit, { body, url }],
      ),
    ),
  };
}
