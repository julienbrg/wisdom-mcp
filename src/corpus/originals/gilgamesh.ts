import { cached } from '../cache.js';
import { markupText } from './markup.js';
import type { SourceText } from './source.js';

/**
 * The lines of the two tablets in Jastrow and Clay's transliteration, by the number they print
 * beside each: "Yale 41". The signs that only classify a word, which they raise, stand in braces.
 */
export function tabletLines(html: string): Map<string, string> {
  const lines = new Map<string, string>();
  for (const tablet of ['Pennsylvania', 'Yale']) {
    const from = html.indexOf('Transliteration.</h3>', html.indexOf(`<h2>${tablet} Tablet.</h2>`));
    const text = html.slice(from, html.indexOf('Translation.</h3>', from));
    for (const [, line, words] of text.matchAll(
      /<span class="linenum">(\d+)<\/span>([\s\S]*?)<\/p>/g,
    ))
      lines.set(
        `${tablet} ${line}`,
        markupText(words.replace(/<sup>(.*?)<\/sup>/g, '{$1}'), (_, attributes) =>
          /pagenum|noteref/.test(attributes),
        ),
      );
  }
  return lines;
}

export async function loadGilgamesh(cacheDir: string): Promise<SourceText> {
  const html = await cached(
    cacheDir,
    'gutenberg-11000.html',
    'https://www.gutenberg.org/cache/epub/11000/pg11000-images.html',
  );
  const url = 'https://www.gutenberg.org/ebooks/11000';
  const lines = [...tabletLines(html.toString('utf-8'))];
  return {
    license: 'Public domain in the USA (Project Gutenberg)',
    units: new Map(lines.map(([line, body]) => [line, { body, url }])),
  };
}
