import { readFileSync } from 'node:fs';
import { cached } from '../cache.js';
import type { SourceText } from './source.js';

const DATA =
  'https://raw.githubusercontent.com/ganjoor/ganjoor-data/0d9c1d9d0dbb1c2cad5c27a3f253bb3a1f0a0805/poets';
const DOWNLOADS = 16;

/**
 * A Ganjoor poem or section, one hemistich or paragraph per line. Its vowel marks are left out:
 * readers add them, and no edition prints them. So are the direction marks, and the asterisk that
 * opens some of Hedayat's quatrains.
 */
export function poemText(raw: string): string {
  const { Verses } = JSON.parse(raw) as { Verses: { Text: string }[] };
  return Verses.map(({ Text }) =>
    Text.replace(/[\u064b-\u0652\u0670\u200e\u200f]/g, '')
      .replace(/^\s*\*\s*/, '')
      .replace(/\s+/g, ' ')
      .trim(),
  )
    .filter(Boolean)
    .join('\n');
}

/** The poems or sections listed in `data/divisions/<work>.json`, with their path on Ganjoor. */
export async function loadGanjoor(workId: string, cacheDir: string): Promise<SourceText> {
  const divisions = JSON.parse(
    readFileSync(new URL(`../../../data/divisions/${workId}.json`, import.meta.url), 'utf-8'),
  ) as [unit: string, path: string][];
  const units: SourceText['units'] = new Map();
  for (let i = 0; i < divisions.length; i += DOWNLOADS) {
    const loaded = await Promise.all(
      divisions.slice(i, i + DOWNLOADS).map(async ([unit, path]) => {
        const file = `ganjoor-${path.replace(/\//g, '-')}.json`;
        const raw = await cached(cacheDir, file, `${DATA}/${path}.json`);
        const body = poemText(raw.toString('utf-8'));
        return [unit, { body, url: `https://ganjoor.net/${path}` }] as const;
      }),
    );
    for (const [unit, part] of loaded) units.set(unit, part);
  }
  return {
    license: 'CC BY-NC-SA 4.0 (Ganjoor)',
    units,
    cards: divisions.every(([unit]) => /^(?:\d+\.)?\d+-\d+$/.test(unit)),
  };
}
