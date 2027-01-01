import { cached } from '../cache.js';
import { divided, loadOpenings } from './bhashya.js';
import type { SourceText } from './source.js';

/** Pages of the Tibetan Wikipedia, by revision, each with the units that start on it. */
const PAGES: Record<string, { revision: number; units: RegExp }[]> = {
  'bardo-thodol': [
    { revision: 132522, units: /^1\./ },
    { revision: 132544, units: /^2\./ },
    { revision: 132532, units: /^Root / },
  ],
  milarepa: [{ revision: 136453, units: /./ }],
};

export async function loadTibetan(workId: string, cacheDir: string): Promise<SourceText> {
  const openings = loadOpenings(workId);
  const units: SourceText['units'] = new Map();
  for (const page of PAGES[workId]) {
    const text = await cached(
      cacheDir,
      `bo-wikipedia-${page.revision}.txt`,
      `https://bo.wikipedia.org/w/index.php?action=raw&oldid=${page.revision}`,
    );
    const url = `https://bo.wikipedia.org/w/index.php?oldid=${page.revision}`;
    const own = openings.filter(([unit]) => page.units.test(unit));
    for (const [unit, body] of divided(text.toString('utf-8'), own)) units.set(unit, { body, url });
  }
  return { license: 'CC BY-SA 4.0 (Tibetan Wikipedia)', units };
}
