import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { cbetaText, koans } from '../dist/corpus/originals/cbeta.js';
import { copticSayings } from '../dist/corpus/originals/coptic.js';
import { parseChapter } from '../dist/corpus/originals/ebible.js';
import { poemText } from '../dist/corpus/originals/ganjoor.js';
import { tabletLines } from '../dist/corpus/originals/gilgamesh.js';
import { verseUnits } from '../dist/corpus/originals/gita.js';
import { gitaRange, gitaVerses } from '../dist/corpus/originals/gita-verses.js';
import { aozoraText, tsurezuregusa } from '../dist/corpus/originals/japanese.js';
import { meditationsChapters } from '../dist/corpus/originals/meditations.js';
import { group, parseCards, parseStephanus, parseTei } from '../dist/corpus/originals/perseus.js';
import { correct } from '../dist/corpus/originals/corrections.js';
import { divided, shankarabhashya, sribhashyaText } from '../dist/corpus/originals/bhashya.js';
import {
  loadSanskrit,
  numbered,
  paragraphs,
  stanzas,
  unaccented,
} from '../dist/corpus/originals/sanskrit.js';
import { scanText } from '../dist/corpus/originals/scans.js';
import { cleanVerse } from '../dist/corpus/originals/sefaria.js';
import { sirachVerses } from '../dist/corpus/originals/sirach.js';
import { paragraphsOf, versesOf } from '../dist/corpus/originals/suttacentral.js';
import { tlaLines, tlaSentences } from '../dist/corpus/originals/tla.js';

const TEI = `<TEI><teiHeader><title>skip me</title></teiHeader><text><body>
<div type="edition"><head>ΚΑΤΑ ΜΑΘΘΑΙΟΝ</head>
<div type="textpart" subtype="chapter" n="5">
<div type="textpart" subtype="verse" n="3"><p> <milestone unit="para"/> ΜΑΚΑΡΙΟΙ οἱ πτωχοὶ
τῷ πνεύματι,<note>a note</note> ὅτι &amp; <pb n="5"/></p></div>
<div type="textpart" subtype="verse" n="4"><p>μακάριοι οἱ πενθοῦντες</p></div>
</div></div></body></text></TEI>`;

test('perseus: leaf text by citation path, without notes or heads', () => {
  assert.deepEqual(
    [...parseTei(TEI)],
    [
      ['5.3', 'ΜΑΚΑΡΙΟΙ οἱ πτωχοὶ τῷ πνεύματι, ὅτι &'],
      ['5.4', 'μακάριοι οἱ πενθοῦντες'],
    ],
  );
});

test('perseus: grouping by the leading levels of the citation', () => {
  const texts = new Map([
    ['1.1.1', 'a'],
    ['1.2.1', 'b'],
    ['2.1.1', 'c'],
  ]);
  assert.deepEqual([...group(texts, 1, '.').keys()], ['1', '2']);
  assert.deepEqual(
    group(texts, 1, '.')
      .get('1')
      ?.map((p) => p.path),
    ['1.1.1', '1.2.1'],
  );
});

test('perseus: Stephanus sections from milestone to milestone, a line per speech', () => {
  const xml = `<TEI><text><body><div type="edition">
<div type="textpart" subtype="letter" n="6"><div type="textpart" subtype="section" n="323">
<p><milestone unit="section" resp="Stephanus" n="323d"/>ἔρρωσθε.</p></div></div>
<div type="textpart" subtype="letter" n="7"><head>Ζ</head>
<div type="textpart" subtype="section" n="323"><p><milestone unit="section" n="323d"/>Πλάτων
τοῖς Δίωνος <del>οἰκείοις</del> εὖ πράττειν.</p>
<p><del>ἐρρῶσθαι</del> <said who="#a"><label>ΣΩ.</label> ἐπεστείλατέ <milestone unit="page" n="324"/>
<milestone unit="section" resp="Stephanus" n="324a"/>μοι<note>a note</note>, <add>καὶ</add></said></p>
<milestone unit="para"/>ἐγὼ δέ</div></div></div></body></text></TEI>`;
  assert.deepEqual(
    [...parseStephanus(xml, '7')],
    [
      [
        '323d',
        {
          path: '7.323',
          body: 'Πλάτων τοῖς Δίωνος [οἰκείοις] εὖ πράττειν.\n[ἐρρῶσθαι]\nΣΩ. ἐπεστείλατέ',
        },
      ],
      ['324a', { path: '7.323', body: 'μοι, ⟨καὶ⟩\nἐγὼ δέ' }],
    ],
  );
  assert.throws(() => parseStephanus(xml), /section 323d twice/);
});

test('perseus: a level left out of the unit, for sections numbered through each book', () => {
  const texts = new Map([
    ['10.1.121', 'a'],
    ['10.1.122', 'b'],
    ['10.2.123', 'c'],
  ]);
  assert.deepEqual([...group(texts, 3, '.', 1).keys()], ['10.121', '10.122', '10.123']);
});

test('perseus: Bekker columns from page milestone to page milestone, a column restated goes on', () => {
  const xml = `<TEI><text><body><div type="edition">
<div type="textpart" subtype="book" n="2"><div type="textpart" subtype="chapter" n="9">
<p><milestone unit="page" resp="Bekker" n="1109b"/>διὸ <milestone unit="line" n="25"/>ἔργον.</p></div></div>
<div type="textpart" subtype="book" n="3"><div type="textpart" subtype="chapter" n="1">
<p><milestone unit="page" resp="Bekker" n="1109b"/>τῆς ἀρετῆς <milestone unit="page" n="1110a"/>δή</p>
</div></div></div></body></text></TEI>`;
  assert.deepEqual(
    [...parseStephanus(xml, undefined, true)],
    [
      ['1109b', { path: '2.9', body: 'διὸ ἔργον.\nτῆς ἀρετῆς' }],
      ['1110a', { path: '3.1', body: 'δή' }],
    ],
  );
});

test('perseus: a Latin edition keeps its verses, corrections and lacunae, not its notes', () => {
  const xml = `<body><div type="edition"><div type="textpart" subtype="letter" n="1"><p>Magno
<choice><sic>milli</sic> <corr>mihi</corr></choice> animo<note n="1"/> ue-<milestone n="5"/>
nit,1<note>uenit <gap/> <hi>Hense</hi></note> <del>et</del> ait: <quote><l>Ferrum <add>acuant</add>^</l>
<l>portis*.</l></quote> <gap reason="lost"/></p></div></div></body>`;
  assert.deepEqual(
    [...parseTei(xml, true)],
    [['1', 'Magno mihi animo uenit, [et] ait:\nFerrum ⟨acuant⟩\nportis. * * *']],
  );
});

test('perseus: a card is named by its first and last lines', () => {
  const xml = `<body><div type="edition"><div type="textpart" subtype="book" n="1"><head>Liber</head>
<milestone unit="card" n="1"/><l n="1">a</l><l n="2">b</l>
<milestone unit="card" n="4"/><l n="3">c</l><l n="4">d</l></div>
<div type="textpart" subtype="book" n="2"><milestone unit="card" n="1"/><l n="1">e</l><l>f</l>
<l n="3a">g</l></div></div></body>`;
  assert.deepEqual(
    [...parseCards(xml)],
    [
      ['1.1-2', 'a\nb'],
      ['1.3-4', 'c\nd'],
      ['2.1-3', 'e\nf\ng'],
    ],
  );
});

test("perseus: a scan's misreading is corrected where it stands once, as a whole word", () => {
  const corrections: Record<string, [string, string][]> = { '1.P1': [['nitro', 'uitro']] };
  assert.equal(correct('1.P1', 'nitro nitroque', corrections), 'uitro nitroque');
  assert.equal(correct('1.P2', 'nitro', corrections), 'nitro');
  assert.equal(correct('1', 'the\nmam is', { 1: [['the mam', 'the man']] }), 'the man is');
  assert.throws(() => correct('1.P1', 'uitro', corrections), /1\.P1: "nitro" found 0 times/);
});

test('corrections: words read wrong everywhere, and a passage named by its ends', () => {
  const corrections: Record<string, [string, string][]> = {
    '*': [['tbe', 'the']],
    2: [['the garbled … words of', 'the words of']],
  };
  assert.equal(correct('1', 'tbe self, tbem', corrections), 'the self, tbem');
  assert.equal(
    correct('2', 'tbe garbled |||\n~~ words of tbe text', corrections),
    'the words of the text',
  );
});

test('sefaria: paragraph markers and tags are dropped, ketiv and qere kept', () => {
  assert.equal(
    cleanVerse(
      'שְׁמֹ֣ר <span class="mam-kq"><span class="mam-kq-k">(רגליך)</span> <span class="mam-kq-q">[רַגְלְךָ֗]</span></span>&nbsp;<span class="mam-spi-pe">{פ}</span><br>',
    ),
    'שְׁמֹ֣ר (רגליך) [רַגְלְךָ֗]',
  );
});

test('sefaria: a large or small letter stays in its word', () => {
  assert.equal(cleanVerse('<big>ט֥</big>וֹב שֵׁ֖ם<br>מִשֶּׁ֣מֶן'), 'ט֥וֹב שֵׁ֖ם מִשֶּׁ֣מֶן');
});

test('suttacentral: verse lines without titles or the vagga colophon', () => {
  const verses = versesOf({
    'dhp58:0': 'Garahadinnavatthu ',
    'dhp58:1': 'Yathā saṅkāradhānasmiṁ, ',
    'dhp58:2': 'ujjhitasmiṁ mahāpathe; ',
    'dhp59:0.1': 'title',
    'dhp59:1': 'Evaṁ saṅkārabhūtesu, ',
    'dhp59:5': 'Pupphavaggo catuttho. ',
  });
  assert.deepEqual(
    [...verses],
    [
      [58, 'Yathā saṅkāradhānasmiṁ,\nujjhitasmiṁ mahāpathe;'],
      [59, 'Evaṁ saṅkārabhūtesu,'],
    ],
  );
});

test('suttacentral: one unit per root paragraph, verse lines kept, headings marked', () => {
  const sutta = {
    keys_order: [
      'iti1:0.1',
      'iti1:0.2',
      'iti1:2.1',
      'iti1:2.2',
      'iti1:3.1',
      'iti1:3.2',
      'iti1:4.2',
    ],
    html_text: {
      'iti1:0.1': "<article id='iti1'><header><ul><li class='division'>{}</li></ul>",
      'iti1:0.2': "<h1 class='sutta-title'>{}</h1></header>",
      'iti1:2.1': '<p>{}',
      'iti1:2.2': '{}</p>',
      'iti1:3.1': "<blockquote class='gatha'><p><span class='verse-line'>{}</span>",
      'iti1:3.2': "<span class='verse-line'>{}</span></p></blockquote>",
      'iti1:4.2': "<p class='endsutta'>{}</p></article>",
    },
    root_text: {
      'iti1:0.1': 'Itivuttaka 1 ',
      'iti1:0.2': 'Lobhasutta ',
      'iti1:2.1': '“Ekadhammaṁ, bhikkhave, pajahatha; ',
      'iti1:2.2': 'ahaṁ vo pāṭibhogo anāgāmitāya. ',
      'iti1:3.1': '“Yena lobhena luddhāse, ',
      'iti1:3.2': 'sattā gacchanti duggatiṁ; ',
      'iti1:4.2': 'Paṭhamaṁ. ',
    },
    translation_text: {
      'iti1:0.1': 'So It Was Said 1 ',
      'iti1:0.2': 'Greed ',
      'iti1:2.1': '“Mendicants, give up one thing ',
      'iti1:2.2': 'and I guarantee <j>you non-return. ',
      'iti1:3.1': '“When overcome by greed ',
      'iti1:3.2': 'beings go to a bad place. ',
      'iti1:4.2': '',
    },
  };
  const { units, segments } = paragraphsOf('iti1', sutta);
  assert.deepEqual(
    [...units].map(([unit, { body }]) => [unit, body]),
    [
      ['iti1:0.1', 'Itivuttaka 1'],
      ['iti1:0.2', 'Lobhasutta'],
      ['iti1:2.1', '“Ekadhammaṁ, bhikkhave, pajahatha; ahaṁ vo pāṭibhogo anāgāmitāya.'],
      ['iti1:3.1', '“Yena lobhena luddhāse,\nsattā gacchanti duggatiṁ;'],
      ['iti1:4.2', 'Paṭhamaṁ.'],
    ],
  );
  assert.equal(units.get('iti1:2.1')?.url, 'https://suttacentral.net/iti1/pli/ms');
  assert.deepEqual(
    segments.map((s) => [s.id, s.unit, s.heading]),
    [
      ['iti1:0.1', 'iti1:0.1', true],
      ['iti1:0.2', 'iti1:0.2', true],
      ['iti1:2.1', 'iti1:2.1', false],
      ['iti1:2.2', 'iti1:2.1', false],
      ['iti1:3.1', 'iti1:3.1', false],
      ['iti1:3.2', 'iti1:3.1', false],
    ],
  );
  assert.equal(segments[3].text, 'and I guarantee you non-return.');
});

test('gita: one unit per chapter.verse, blank lines dropped', () => {
  const verses = verseUnits([
    { chapter_number: '1', verse_number: '1', text: 'धृतराष्ट्र उवाच\n\nधर्मक्षेत्रे\n ' },
    { chapter_number: 18, verse_number: 66, text: 'c' },
  ]);
  assert.deepEqual(
    [...verses],
    [
      ['1.1', 'धृतराष्ट्र उवाच\nधर्मक्षेत्रे'],
      ['18.66', 'c'],
    ],
  );
});

test('meditations: Casaubon sections map onto the Perseus chapters they translate', () => {
  assert.deepEqual(meditationsChapters('1.1'), ['1.1', '1.2', '1.3', '1.4']);
  assert.deepEqual(meditationsChapters('1.15'), ['2.1']);
  assert.deepEqual(meditationsChapters('2.6'), ['2.9']);
  assert.deepEqual(meditationsChapters('12.3'), ['12.4']);
  assert.deepEqual(meditationsChapters('12.15'), ['12.19', '12.20', '12.21']);
  assert.throws(() => meditationsChapters('2.5'), /no section/);
  assert.throws(() => meditationsChapters('12.28'), /no section/);
});

test('gita: Arnold passages map onto the verse ranges they render', () => {
  assert.equal(gitaRange(1, 1), '1');
  assert.equal(gitaRange(18, 26), '64-65');
  assert.equal(gitaRange(18, 31), '74-78');
  assert.throws(() => gitaRange(18, 32), /no passage/);
  assert.deepEqual(gitaVerses('18.64-65'), ['18.64', '18.65']);
  assert.deepEqual(gitaVerses('2.70'), ['2.70']);
});

test('ebible: the verses of a chapter, without the page around them', () => {
  const html = `<ul class='tnav'><li>ΣΟΦΙΑ</li></ul><div class='chapterlabel' id="V0"> 1</div>
<div class='p'> <span class="verse" id="V1">1&#160;</span>ἀγαπήσατε   <span class="verse" id="V2">2&#160;</span>ὅτι
</div><div class='p'>εὑρίσκεται</div><ul class='tnav'><li>1</li></ul><div class="footnote"></div>`;
  assert.deepEqual(
    [...parseChapter(html)],
    [
      ['1', 'ἀγαπήσατε'],
      ['2', 'ὅτι εὑρίσκεται'],
    ],
  );
});

test("sirach: the KJV's verses in the order and numbering of the Greek", () => {
  assert.deepEqual(sirachVerses('6:14'), ['6:14']);
  assert.deepEqual(sirachVerses('1:22'), ['1:21', '1:22']);
  assert.deepEqual(sirachVerses('12:16'), ['12:16', '12:17']);
  assert.deepEqual(sirachVerses('30:25'), ['34:1']);
  assert.deepEqual(sirachVerses('31:31'), ['34:31', '35:1']);
  assert.deepEqual(sirachVerses('32:24'), ['35:24']);
  assert.deepEqual(sirachVerses('33:16'), ['36:16', '30:25']);
  assert.deepEqual(sirachVerses('36:26'), ['36:31']);
});

test('ganjoor: a hemistich per line, without the vowel marks', () => {
  const raw = JSON.stringify({
    Verses: [
      { Text: '* \u200eدی کوزه‌گری بدیدم اندر بازار ' },
      { Text: '' },
      { Text: 'بر پاره گِلی لگد همی‌زد' },
    ],
  });
  assert.equal(poemText(raw), 'دی کوزه‌گری بدیدم اندر بازار\nبر پاره گلی لگد همی‌زد');
});

test('scans: the verses of a proofread page, from and to a labelled section', () => {
  const pages = [
    '<noinclude>{{rh|৪৭১|আগমন|}}</noinclude>অন্য<section end="A" />\n<section begin="B" />{{c|{{larger|১২}}}}\n{{Block center/s|width=30em}}\n<poem>::ভিক্ষা করে{{gap|1em}}ফিরতেছিলেম\n{{overfloat left|আমি|depth=4em}}মাের</poem>',
    '<poem>{{SIC|পথ|পথে}} পথে,</poem>\nগিরিডি\n২৬ ভাদ্র, [১৩১২]\nশান্তিনিকেতন\n<section end="A" />\n<section begin="B" />অন্য',
  ];
  assert.equal(scanText(pages, ['B', 'A']), 'ভিক্ষা করে ফিরতেছিলেম\nআমি মোর\nপথে পথে,');
  assert.throws(() => scanText(pages, ['C', 'A']), /no section C/);
});

test('sanskrit: units that end with their number', () => {
  const text = 'atha yogānuśāsanam || YS_1.1 ||\nyogaś cittavṛttinirodhaḥ / x // YS_1.2 //\n';
  assert.deepEqual(
    [...numbered(text, /(?:\|\||\/\/) YS_([\d.]+) (?:\|\||\/\/)/)],
    [
      ['1.1', 'atha yogānuśāsanam'],
      ['1.2', 'yogaś cittavṛttinirodhaḥ | x'],
    ],
  );
});

test('sanskrit: the paragraphs of each chapter, between its numbered verses', () => {
  const tei =
    '<p>Saddhp_2: upāyakauśalyaparivartaḥ |</p><p>atha khalu <hi>bhagavān</hi> (<hi rend="bold">Vaidya 21</hi>)</p>' +
    '<lg><l>aprameyā mahāvīrā /</l><l>loke // Saddhp_2.1 //</l></lg><p>punaḥ</p>' +
    '<p>Saddhp_21: dhāraṇīparivartaḥ |\natha khalu</p>';
  assert.deepEqual(
    [...paragraphs(tei)],
    [
      ['2 §1', 'atha khalu bhagavān'],
      ['2.1', 'aprameyā mahāvīrā |\nloke'],
      ['2 §2', 'punaḥ'],
      ['21 §1', 'atha khalu'],
    ],
  );
});

test('sanskrit: stanzas by their id, without accents', () => {
  const tei = `<lg xml:id="RV_1.001.02"><l n="1.001.02a">a<orig>̱</orig>gniḥ pūrve |</l>
    <l n="1.001.02c">sa devām̐ eha ||</l></lg><note><lg><l>agniḥ</l></lg></note>`;
  assert.deepEqual([...stanzas(tei)], [['1.1.2', 'agniḥ pūrve |\nsa devām̐ eha']]);
  const digits =
    '<lg xml:id="RV_7.086.02"><l>tanvā<orig>̱</orig>3 saṁ camvo3r vindatī3m̐ ||</l></lg>';
  assert.deepEqual([...unaccented(digits)], [['7.86.2', 'tanvā saṁ camvor vindatī3m̐']]);
});

test('sanskrit: the verses of the Mahanirvana Tantra, without the commentary between them', async () => {
  const rule = `\n${'_'.repeat(20)}\n`;
  const raw = [
    'प्रथमोल्लासः\nगिरीन्द्रशिखरे रम्ये ।\nनानारत्नोपशोभिते ॥ १ ॥',
    'टीका ॥ ९ ॥',
    'नानावृक्ष ॥ २ ॥ लताकीर्णे ॥ सर्व्वर्त्तुकुसुमैः ॥ ४ ॥ सदा',
    'टीका',
    'शीतले ॥ ५ ॥',
    'द्वितीयोल्लासः\nश्रुत्वा ॥ १ ॥',
  ].join(rule);
  const dir = mkdtempSync(join(tmpdir(), 'wisdom-'));
  try {
    writeFileSync(join(dir, 'sa-wikisource-415052.txt'), raw);
    const { units, license } = await loadSanskrit('mahanirvana-tantra', dir);
    assert.match(license, /CC BY-NC 4\.0/);
    assert.deepEqual(
      [...units].map(([unit, { body }]) => [unit, body]),
      [
        ['1.1', 'गिरीन्द्रशिखरे रम्ये ।\nनानारत्नोपशोभिते'],
        ['1.2', 'नानावृक्ष'],
        ['1.3', 'लताकीर्णे'],
        ['1.4', 'सर्व्वर्त्तुकुसुमैः'],
        ['1.5', 'सदा\nशीतले'],
        ['2.1', 'श्रुत्वा'],
      ],
    );
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test('sanskrit: the verses of The Serpent Power kept in the repository', async () => {
  const { units } = await loadSanskrit('serpent-power', 'not-used');
  assert.equal(units.size, 64);
  assert.deepEqual([...units.keys()].slice(31, 34), ['31', '31a', '32']);
  assert.match(units.get('P7')!.body, /^पादुकापञ्चकस्तोत्रं पञ्चवक्त्राद्विनिर्गतम् ।\n.*[^।॥\s]$/);
});

test("shankarabhashya: a sutra and its commentary, without the edition's notes and topics", () => {
  const tei = `<p>śrīgaṇeśāya namaḥ</p><p>1 janmādyadhikaraṇam //</p>
<p>athāto brahmajijñāsā | BBs_1,1.1 |</p><p>tatrāthaśabdaḥ / kasmāt //</p><p>FN 1: note</p>
<p>janmādyasya yataḥ | BBs_1,1.2 |</p><p>janmotpattiḥ //</p>`;
  assert.deepEqual(shankarabhashya(tei), [
    ['1.1.1', 'śrīgaṇeśāya namaḥ\nathāto brahmajijñāsā |\ntatrāthaśabdaḥ | kasmāt |'],
    ['1.1.2', 'janmādyasya yataḥ |\njanmotpattiḥ |'],
  ]);
});

test('sribhashya: page heads are dropped and lost signs put right', () => {
  const raw = '{{header}}<poem>श्रीभाष्यम्\nविधिवि#ोषः कमर्\n१२\nब्रह्म</poem>';
  assert.equal(sribhashyaText(raw), 'विधिविशेषः कर्म\nब्रह्म');
});

test('divided: a text cut at the opening words of its units, all of them in order', () => {
  assert.deepEqual(
    divided('a b c a d', [
      ['1', 'a b'],
      ['2', 'a'],
    ]),
    [
      ['1', 'a b c'],
      ['2', 'a d'],
    ],
  );
  assert.throws(() => divided('a b', [['1', 'x']]), /1: "x" not found/);
});

test('cbeta: the sutra without its title, translator, notes or added spell', () => {
  const xml = `<text><body><cb:juan><cb:jhead>金剛經</cb:jhead></cb:juan><byline>鳩摩羅什譯</byline>
<p>如是我聞：<note>案</note>「一時，\n佛在</p><p>舍衛國。」</p><cb:div type="w"><p>真言</p></cb:div></body></text>`;
  assert.equal(cbetaText(xml).replace(/\s/g, ''), '如是我聞：「一時，佛在舍衛國。」');
});

test('cbeta: the cases of the Gateless Gate by number, then the one Amban adds', () => {
  const division = (title: string, text: string) =>
    `<cb:div type="other"><cb:mulu level="1">${title}</cb:mulu><head>${title}</head>${text}</cb:div>`;
  const cases = Array.from({ length: 48 }, (_, i) =>
    division(
      `題${i + 1}`,
      `<p>則${i + 1}</p><lg><l>頌</l></lg>${i === 47 ? '<p>從上佛祖</p>' : ''}`,
    ),
  );
  const xml = `<body><cb:div type="xu"><cb:mulu>序</cb:mulu><p>佛語心</p></cb:div>
${division('目錄', '<p>趙州狗子</p>')}${cases.join('\n')}
<cb:div type="w">${division('禪箴', '<p>循規</p>')}</cb:div>
<cb:div type="w"><cb:mulu>安晚居士書</cb:mulu><p>無門老禪</p>
${division('第四十九則語', '<p>經云</p><lg><l>語火是燈，</l><l>一問即承。</l></lg>')}<p>舊板</p></cb:div></body>`;
  const units = koans(xml);
  assert.equal(units.length, 49);
  assert.deepEqual(units[0], ['1', '則1\n頌']);
  assert.deepEqual(units[47], ['48', '則48\n頌']);
  assert.deepEqual(units[48], ['49', '無門老禪\n經云\n語火是燈，\n一問即承。']);
});

test('aozora: the text without its variant readings, section marks and colophon', () => {
  const html = `<div class="metadata">方丈記</div><div class="main_text"><br />
或はこぞ破れ（やけイ）て。』五※<span class="notes">［＃「穀」の「禾」に代えて「釆」、544-14］</span>みのらず。<br />
</div><div class="bibliographical_information">底本</div>`;
  assert.equal(aozoraText(html), '或はこぞ破れて。五穀みのらず。');
});

test('wikisource: Tsurezuregusa by section, without its readings and notes', () => {
  const wikitext = `{{header}}
上
1
つれ{{〲}}なるまゝに、{{r|硯|すゞり}}にむかひて{{smaller|{{r|筆|ふで}}の事}}{{re}}
2
いにしへの{{r|聖|ひじり}}の

徒然草 終
解説`;
  assert.deepEqual(
    [...tsurezuregusa(wikitext)],
    [
      ['1', 'つれ〲なるまゝに、硯にむかひて'],
      ['2', 'いにしへの聖の'],
    ],
  );
});

test('Coptic Scriptorium sayings: bound groups joined, and the closing title left out', () => {
  const tei = `<teiHeader>x</teiHeader><body><pb/><div1 n="76"><p n="1"><s>
<phr>
<w type="PREP" lemma="ⲛⲥⲁ">
ⲛ̄
<lb n="20"/>
ⲥⲁ
</w>
<w type="PPOS">
ⲡⲉ
{ϥ}
</w>
<w><hi rend="superscript">
\\bⲉ/
</hi>
ϩⲟ
</w>
</phr>
<phr>
<w>
ⲥⲛo
</w>
</phr>
</s></p></div1><div1 n="114"><p n="1"><phr><w>ⲁ:</w></phr></p><p n="2"><phr><w>ⲃ</w></phr></p>
<p n="1"><phr><w>ⲡⲉⲩⲁⲅⲅⲉⲗⲓⲟⲛ</w></phr></p></div1></body>`;
  assert.deepEqual(
    [...copticSayings(tei)],
    [
      ['76', 'ⲛ̄ⲥⲁⲡⲉ{ϥ}ⲃⲉϩⲟ ⲥⲛⲟ'],
      ['114', 'ⲁ ⲃ'],
    ],
  );
});

test('Thesaurus Linguae Aegyptiae: sentences with their editorial marks, suffixes joined', () => {
  const tei = `<teiHeader><s>x</s></teiHeader><body><ab><s xml:id="a">
<lb n="[4,1]"/><w>jr</w> <w>gmi̯</w> <w>=k</w>
<w><supplied reason="defective">j</supplied>m</w> <note>a note</note>
<w><supplied reason="lost">mꜣj</supplied></w> <w><supplied reason="lost">.w</supplied></w>
</s><s xml:id="b"><w><surplus>r</surplus><unclear>nb</unclear></w> <gap reason="lost"/>
<w><supplied reason="omitted">jb</supplied></w> <w><supplied reason="omitted">=f</supplied></w>
</s><s xml:id="c"><w>wn</w> <w>-<supplied reason="omitted"><supplied reason="defective">Verb</supplied></supplied>-</w>
<w>ḥꜣ,t</w> <gap reason="lost" /></s></ab></body>`;
  assert.deepEqual(tlaSentences(tei), [
    'jr gmi̯=k (j)m [mꜣj .w]',
    '{r}⸮nb? / 〈jb=f〉',
    'wn 〈...〉 ḥꜣ,t [...]',
  ]);
});

test('Thesaurus Linguae Aegyptiae: the lines of a papyrus, over its sentences', () => {
  const tei = `<body><s xml:id="a"><lb n="[3.9]"/><w>jmm</w> <w>ꜥnḫ</w><w>=k</w></s>
<s xml:id="b"><w>sḏm</w> <lb n="[3.10]"/><w>jmm</w></s></body>`;
  assert.deepEqual(
    [...tlaLines(tei)],
    [
      ['3.9', 'jmm ꜥnḫ=k sḏm'],
      ['3.10', 'jmm'],
    ],
  );
});

test('gilgamesh: the transliteration by tablet and line, without page numbers', () => {
  const line = (n: number, words: string) =>
    `<p class="line"><span class="linenum">${n}</span><span class="poetryline">${words}</span></p>`;
  const html = ['Pennsylvania', 'Yale']
    .map(
      (tablet) => `<h2>${tablet} Tablet.</h2><h3>Transliteration.</h3>
${line(24, '<sup>d</sup>Giš i-ta-mar<span class="pagenum">[<a href="#x">63</a>]</span>')}
<h3>Translation.</h3>${line(24, 'He slept')}`,
    )
    .join('');
  assert.deepEqual(
    [...tabletLines(html)],
    [
      ['Pennsylvania 24', '{d}Giš i-ta-mar'],
      ['Yale 24', '{d}Giš i-ta-mar'],
    ],
  );
});
