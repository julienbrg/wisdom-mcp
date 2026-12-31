import { readFileSync } from 'node:fs';
import { squash } from './source.js';

/** The opening words of each unit, in the text's order. */
type Openings = [unit: string, at: string][];

export const loadOpenings = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../data/divisions/${name}.json`, import.meta.url), 'utf-8'),
  ) as Openings;

/** Each unit runs from its opening words to the next unit's. */
export function divided(text: string, openings: Openings): [unit: string, body: string][] {
  let from = 0;
  const starts = openings.map(([unit, at]) => {
    const i = text.indexOf(at, from);
    if (i < 0) throw new Error(`${unit}: "${at}" not found`);
    from = i + at.length;
    return i;
  });
  return openings.map(([unit], i) => [unit, text.slice(starts[i], starts[i + 1]).trim()]);
}

const DISPLACED: [RegExp, string][] = [
  [/कायाÐन्दत/, 'कार्यान्वित'],
  [/वÐन्द#े/, 'वन्निर्दे'],
  [/न्तवÐर्तगु/, 'न्तर्वर्तिगु'],
  [/कुवÐन्त/g, 'कुर्वन्ति'],
  [/निÐम्ममाणः/, 'निर्मिमाणः'],
  [/विकारान्तवÐर्तन/, 'विकारान्तर्वर्तिन'],
  [/तÐस्मल्लोकाः/, 'तस्मिंल्लोकाः'],
  [/अचिर्#ः/, 'अर्चिः'],
  [/योनिर्#ः/, 'योनिः'],
  [/हि#ृय/, 'ह्रिय'],
  [/वि#ो-?ष/g, 'विशेष'],
  [/#्र(?=ह्म)/, 'ब्र'],
  [/#्र(?=तिबन्ध)/, 'प्र'],
  [/#ा(?=ब्द)/g, 'श'],
  [/Ðच्च/g, 'र्चि'],
  [/Ðत्व/g, 'र्त्वि'],
];

/**
 * The Sribhashya was converted from an old font, which left Latin letters and "#" where a sign was
 * lost, doubled or displaced. These are put right where the word leaves no doubt, and "#" is
 * dropped elsewhere.
 */
export function mendGlyphs(text: string): string {
  return DISPLACED.reduce((t, [wrong, right]) => t.replace(wrong, right), text)
    .replace(/छØ/g, 'छ्रु')
    .replace(/छÜ(?=य)/g, 'छ्रू')
    .replace(/छÜ/g, 'छ्रु')
    .replace(/([क-ह])िं्([क-ह])/g, '$1्$2िं')
    .replace(/कमर्(?!थ)/g, 'कर्म')
    .replace(/अथर्(?!व)/g, 'अर्थ')
    .replace(/कायर्/g, 'कार्य')
    .replace(/पूवर्/g, 'पूर्व')
    .replace(/धमर्(?!ह)/g, 'धर्म')
    .replace(/(?<![\u0900-\u097f][-#]?)#(?=ृ)/g, 'श')
    .replace(/(दृ|अनु)#(?=ा)/g, '$1श')
    .replace(/(त्र्|र्त्स्न्)#(?=[ा-ौ])/g, '$1य')
    .replace(/्#ि([क-ह])(?!्)/g, '्$1ि')
    .replace(/([क-ह])ि#्र/g, '$1्रि')
    .replace(/([क-ह])-#(?=[ँा-्])/g, '$1')
    .replace(/[िे]#([ीै])/g, '$1')
    .replace(/्#(?=[ा-ौ])/g, '')
    .replace(/([ा-ौ])#[ा-ौ]/g, '$1')
    .replace(/(?<![क-ह])#(?:्र|[ं-ः़-्]+)/g, '')
    .replace(/#/g, '');
}

// Page heads, running numbers and the titles of topics.
const HEADS =
  /^(?:[\d०-९. ]*ए?|श्रीभाष्यम्|\( ?इति महासिद्धान्त.*|.*संपुट.*|महासिद्धान्ते अविद्याभङ्गभाग उत्तरः|\S*धिकरण\S* \d\S*(?: शेषः)?|\d\.अधिकरणम्|ख्ढख्ढख)$/;

/** The text of one page, without a passage on fire and the Brahmins set within the end of 1.4.29. */
export const sribhashyaText = (raw: string) =>
  mendGlyphs(raw.slice(raw.indexOf('<poem>')).replace(/<\/?poem>|\{\{[\s\S]*?\}\}/g, ''))
    .split('\n')
    .map(squash)
    .filter((line) => !HEADS.test(line))
    .join('\n')
    .replace(/^भवत् ब्राह्मणो मनुष्येषु"[\s\S]*?(?=व्याख्याता इतिपदाभ्यासो)/m, '');

const TOPIC =
  /^[^()]*\bsū\. ?\d+(?: ?- ?\d+)?[. ]*$|^(?:\d+ )?\S*adhikaraṇam \/+$|^\d+-\d+$|^FN\W|pādaḥ \/$/;

/**
 * Shankara's commentary, a sutra at a time, without the edition's footnotes and the titles of its
 * topics. The variant of 1.1.8 is read with it.
 */
export function shankarabhashya(body: string): [unit: string, body: string][] {
  const text = body
    .replace(/<p>FN\W[\s\S]*?<\/p>/g, '')
    .replace(/<p>[[(]atr[^<]*<\/p>/g, '')
    .replace(/<[^>]*>/g, '\n')
    .split('\n')
    .map(squash)
    .filter((line) => line && !TOPIC.test(line))
    .join('\n');
  const [first, ...rest] = text.split(/(?=^[^\n]*\| BBs_\d,\d\.\d+ \|)/m);
  return rest.map((part, i) => {
    const [, chapter, pada, sutra] = part.match(/\| BBs_(\d),(\d)\.(\d+) \|/)!;
    const sutras = part.replace(/ BBs_[\d,.]+a? \|(?: \/)?/g, '');
    return [
      `${chapter}.${pada}.${sutra}`,
      `${i ? '' : first}${sutras}`.replace(/\/\/|\//g, '|').trim(),
    ];
  });
}
