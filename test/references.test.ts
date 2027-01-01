import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  gilgamesh,
  anchored,
  artOfWarUnit,
  avotUnit,
  bilara,
  roman,
  segment,
} from '../dist/corpus/references.js';

const refs = (workId: string, blocks: string[]) =>
  segment(workId, blocks).map((s) => [s.ref, s.refUnit, s.apparatus]);

test('roman numerals', () => {
  assert.deepEqual(['IV', 'IX', 'XIV', 'XLVII', 'LI'].map(roman), [4, 9, 14, 47, 51]);
});

test('front matter before the main text is apparatus', () => {
  assert.deepEqual(refs('dhammapada', ['THE DHAMMAPADA', 'Chapter I. The Twin-Verses', '1. All']), [
    [null, null, true],
    [null, null, true],
    ['1', '1', false],
  ]);
});

test('tao te ching: chapters, paragraphs, bare markers and part headings', () => {
  const blocks = [
    'PART 1.',
    'Ch. 1. 1. The Tao that can be trodden',
    '2. (Conceived of as) having no name',
    '3.',
    '  Always without desire\n  If its deep mystery',
    '2. 1. All in the world know',
    '3. The thirty spokes',
    '4.',
    '1.',
    "  Colour's five hues",
    'PART II.',
    '5. 1. Heaven and earth',
  ];
  assert.deepEqual(refs('tao-te-ching', blocks), [
    [null, null, true],
    ['1.1', '1', false],
    ['1.2', '1', false],
    [null, null, true],
    ['1.3', '1', false],
    ['2.1', '2', false],
    ['3', '3', false],
    [null, null, true],
    [null, null, true],
    ['4.1', '4', false],
    [null, null, true],
    ['5.1', '5', false],
  ]);
});

test('analects: chapters are split out of page blocks and counted', () => {
  const segs = segment('analects', [
    'CONFUCIAN ANALECTS.\nBOOK I.  HSIO R.',
    "CHAPTER I. 1. The Master said, 'Is it not\n        CHAP. II. 1. The philosopher Yu",
    "sequence.'\n        CHAP II. The Master said",
    'BOOK II. WEI CHANG.',
    "CHAP. I. The Master said, 'He who\n        CHAP. I. typo",
  ]);
  assert.deepEqual(
    segs.map((s) => [s.n, s.part, s.ref, s.text.slice(0, 10)]),
    [
      [0, 0, null, 'CONFUCIAN '],
      [1, 0, '1.1', '1. The Mas'],
      [1, 1, '1.2', '1. The phi'],
      [2, 0, '1.2', "sequence.'"],
      [2, 1, '1.3', 'The Master'],
      [3, 0, null, 'BOOK II. W'],
      [4, 0, '2.1', 'The Master'],
      [4, 1, '2.2', 'typo'],
    ],
  );
});

test('dhammapada: combined verses get a range', () => {
  assert.deepEqual(refs('dhammapada', ['Chapter I. Twin', '58, 59. As on a heap']).at(-1), [
    '58-59',
    '58-59',
    false,
  ]);
});

test('meditations: book.section refs and units, one skipped section allowed', () => {
  const blocks = [
    'THE FIRST BOOK',
    'I. Of my grandfather',
    'I learned more.',
    'THE SECOND BOOK',
    'I. Remember',
    'II. Let it be',
    'IV. Why should',
    'VII. Too far',
  ];
  assert.deepEqual(
    refs('meditations', blocks).map(([ref, unit]) => `${ref}@${unit}`),
    ['null@null', '1.1@1.1', '1.1@1.1', 'null@null', '2.1@2.1', '2.2@2.2', '2.4@2.4', '2.4@2.4'],
  );
});

test('enchiridion: footnote anchors on section numbers and the end of the text', () => {
  assert.deepEqual(
    refs('enchiridion', [
      'THE ENCHIRIDION',
      'I',
      'There are things',
      'XXIX[2]',
      'In every affair',
      'Footnotes',
      '[1]Happiness',
    ]),
    [
      [null, null, true],
      [null, null, true],
      ['1', '1', false],
      [null, null, true],
      ['29', '29', false],
      [null, null, true],
      [null, null, true],
    ],
  );
});

test('bible: verse numbers become chapter:verse', () => {
  const segs = segment('ecclesiastes', [
    'Book 21  Ecclesiastes',
    '21:001:004 One generation passeth away',
  ]);
  assert.deepEqual(
    segs.map((s) => [s.ref, s.text]),
    [
      [null, 'Book 21  Ecclesiastes'],
      ['1:4', 'One generation passeth away'],
    ],
  );
});

test('bible: the Apocrypha, without a verse the Greek lacks or the title of the prayer', () => {
  assert.deepEqual(
    refs('sirach', [
      '_A Prologue made by an uncertain Author_',
      '1:6 To whom hath the root of wisdom been revealed?',
      '1:7 [Unto whom hath the knowledge of wisdom been made manifest?]',
      '1:8 There is one wise and greatly to be feared',
      '[A Prayer of Jesus the son of Sirach.]',
    ]).map(([ref]) => ref),
    [null, '1:6', null, '1:8', null],
  );
});

test('guide: paragraphs of the Arabic, without the headings of arguments and propositions', () => {
  const blocks = [
    'INTRODUCTION',
    'In the name of God, Lord of the Universe.',
    'PART II',
    'Proposition I.',
    'The existence of an infinite magnitude is impossible. Proposition I. is known. We go on.',
    'NOTES',
  ];
  const anchors: Anchor[] = [
    ['Letter 1', 'In the name'],
    ['2 Introduction 2', 'The existence'],
    ['2 Introduction 3', '…We go on.'],
  ];
  assert.deepEqual(
    anchored('guide-for-the-perplexed', blocks, anchors).map((s) => s.refUnit),
    [null, 'Letter 1', null, null, '2 Introduction 2-3', null],
  );
});

test('pirkei avot: sayings by number, several to a block, notes and recitations are apparatus', () => {
  assert.deepEqual(
    refs('pirkei-avot', [
      'SAYINGS OF THE FATHERS',
      'All Israel (1) have a portion in the world to come',
      'CHAPTER I',
      '1. Moses received the _Torah_ (4) from Sinai (5)',
      '      (4) The word _Torah_ is usually translated by "law."\n      See chapter II, 2. Also',
      '2. Simon, the Just (9), was of the last survivors\n(11).  3. Antigonus of\nSoko.  4.\nJose, the son of Joezer',
      'Rabbi Chanania (45), the son of Akashia, said',
      'CHAPTER V',
      'All Israel have a portion in the world to come',
      '1. With ten sayings the world was created.  2. There were ten\ngenerations from Adam to Noah.  3. There were ten generations',
      'CHAPTER VI',
      'THE ACQUISITION OF THE TORAH (1)',
      'The sages taught (the following).\n 1. R. Meir (2) said',
      '_____________________\n  TRANSCRIPTION NOTES',
    ]),
    [
      [null, null, true],
      [null, null, true],
      [null, null, true],
      ['1:1', '1:1', false],
      [null, null, true],
      ['1:2-4', '1:2-4', false],
      [null, null, true],
      [null, null, true],
      [null, null, true],
      ['5:1-3', '5:1-2', false],
      [null, null, true],
      [null, null, true],
      ['6:1', '6:1', false],
      [null, null, true],
    ],
  );
});

test("pirkei avot: Gorfinkle's sayings take the mishnayot they fall in", () => {
  assert.equal(avotUnit(2, 4, 4), '2:4');
  assert.equal(avotUnit(2, 5, 5), '2:4');
  assert.equal(avotUnit(2, 9, 12), '2:8');
  assert.equal(avotUnit(3, 21, 22), '3:17');
  assert.equal(avotUnit(5, 11, 11), '5:8-9');
  assert.equal(avotUnit(5, 12, 12), '5:9');
  assert.equal(avotUnit(5, 26, 26), '5:23');
});

test('gita: verse ranges counted per chapter, colophons and footnotes are apparatus', () => {
  assert.deepEqual(
    refs('bhagavad-gita', [
      'PREFACE',
      'CHAPTER I',
      '  Dhritirashtra:\n  Ranged',
      '  Sanjaya:\n  When he beheld',
      'HERE ENDETH CHAPTER I.',
      'CHAPTER II',
      '  Sanjaya:\n  Him, filled',
      '[FN#1] Some',
    ]),
    [
      [null, null, true],
      [null, null, true],
      ['1.1', '1.1', false],
      ['1.2-11', '1.2-11', false],
      [null, null, true],
      [null, null, true],
      ['2.1', '2.1', false],
      [null, null, true],
    ],
  );
});

test('art of war: sections by number, notes in brackets over several blocks', () => {
  assert.deepEqual(
    refs('art-of-war', [
      'Preface by Lionel Giles',
      'Chapter I. LAYING PLANS',
      '[Ts’ao Kung, in defining the meaning]',
      '1. Sun Tzŭ said: The art of war',
      '2, 3. It is a matter of life and death',
      '[True excellence being, as Tu Mu says, things that',
      '"the world’s coarse thumb\nAnd finger fail to plumb."',
      '4 These are: (1) The Moral Law',
      'If his forces are united, separate them.',
      'The latter defined as "places enclosed."]',
      '[1] "Words on Wellington," by Sir. W. Fraser.',
      'Chapter XII. THE ATTACK BY FIRE',
      '1. Sun Tzŭ said: There are five ways',
      '[Tu Mu says\n]\n2. In order to carry out an attack',
    ]),
    [
      [null, null, true],
      [null, null, true],
      [null, null, true],
      ['1.1', '1.1', false],
      ['1.2-3', '1.1', false],
      [null, null, true],
      [null, null, true],
      ['1.4', '1.1', false],
      ['1.4', '1.1', false],
      [null, null, true],
      [null, null, true],
      [null, null, true],
      ['12.1', '12.1', false],
      [null, null, true],
      ['12.2', '12.1', false],
    ],
  );
});

test('art of war: a section that runs over two source paragraphs takes both', () => {
  assert.equal(artOfWarUnit(1, 4, 4), '1.1');
  assert.equal(artOfWarUnit(1, 5, 6), '1.2');
  assert.equal(artOfWarUnit(6, 21, 21), '6.6');
  assert.equal(artOfWarUnit(6, 22, 22), '6.6-7');
  assert.equal(artOfWarUnit(6, 23, 23), '6.7');
  assert.equal(artOfWarUnit(13, 27, 27), '13.5');
});

test('aligned: each translation takes the chapter its Chinese paragraph comes from', () => {
  const source = new Map(
    Object.entries({
      '1A.1': '孟子見梁惠王。王曰：「叟不遠千里而來，亦將有以利吾國乎？」',
      '1A.2': '孟子見梁惠王，王立於沼上，顧鴻鴈麋鹿，曰：「賢者亦樂此乎？」',
      '1A.3': '梁惠王曰：「寡人之於國也，盡心焉耳矣。」',
    }).map(([unit, body]) => [unit, { body }]),
  );
  const segs = segment(
    'mencius',
    [
      '## chapter01',
      '梁惠王上',
      'Liang Hui Wang I',
      '孟子見梁惠王。王曰：「叟不遠千里而來，亦將有以利吾國乎？」',
      'Mencius went to see king Hui of Liang.',
      'He went on.',
      '王立於沼上，顧鴻鴈麋鹿。梁惠王曰：「寡人之於國也，盡心焉耳矣。」',
      'The king went and stood with him by a pond.',
      '## chapter02',
      'Liang Hui Wang II',
    ],
    { units: source },
  );
  assert.deepEqual(
    segs.map((s) => [s.ref, s.refUnit, s.apparatus]),
    [
      [null, null, true],
      [null, null, true],
      [null, null, true],
      [null, null, true],
      ['1A.1', '1A.1', false],
      ['1A.1', '1A.1', false],
      [null, null, true],
      ['1A.2-3', '1A.2-3', false],
      [null, null, true],
      [null, null, true],
    ],
  );
  assert.throws(() => segment('mencius', []), /source text/);
});

test('anchored: units start at their anchors, and a unit starting within a block takes a range', () => {
  const blocks = [
    '## Introduction',
    'The history of Taoist philosophy',
    '## Book I',
    '### Cosmogony',
    'Our Master Lieh Tzŭ dwelt on a vegetable plot',
    '"There is a Creative  Principle\nwhich is itself uncreated."',
    '***',
    "The Master Lieh Tzŭ said: 'The inspired men of old. The virtue of Heaven and Earth.'",
    "The Master Lieh Tzŭ said: 'On one hand",
    '## Footnotes',
    'A fellow-disciple.',
    '## Book II',
    'The Yellow Emperor sat for fifteen years',
  ];
  const anchors: [string | null, string][] = [
    ['1.1', 'Our Master Lieh Tzŭ'],
    ['1.2', "The Master Lieh Tzŭ said: 'The"],
    ['1.3', '…The virtue of Heaven'],
    [null, "The Master Lieh Tzŭ said: 'On"],
    ['2.1', 'The Yellow Emperor'],
  ];
  assert.deepEqual(
    anchored('liezi', blocks, anchors).map((s) => s.refUnit),
    [null, null, null, null, '1.1', '1.1', null, '1.2-3', null, null, null, null, '2.1'],
  );
  assert.throws(
    () => anchored('liezi', blocks, [...anchors, ['2.2', 'Not there']]),
    /anchor not found: 2.2 Not there/,
  );
});

test('anchored: Plato by Stephanus section, over a page break, persons and titles apparatus', () => {
  const blocks = [
    'MENO',
    'INTRODUCTION.',
    'Meno asks Socrates whether virtue can be taught.',
    'MENO',
    'PERSONS OF THE DIALOGUE: Meno, Socrates, A Slave of Meno (Boy), Anytus.',
    'MENO: Can you tell me, Socrates, whether virtue is acquired by teaching',
    'SOCRATES: O Meno, there was a time when the Thessalians were famous. Here at Athens there is a dearth of the commodity, and all wisdom seems to have emigrated',
    'MENO: No, indeed.',
    'SOCRATES: Not only that, my dear boy.',
  ];
  const anchors: [string, string][] = [
    ['70a', 'MENO: Can you tell'],
    ['70b', '…when the Thessalians'],
    ['70c', '…Here at Athens'],
    ['71a', '…and all wisdom'],
    ['71b', 'MENO: No, indeed.'],
  ];
  assert.deepEqual(
    anchored('meno', blocks, anchors).map((s) => s.refUnit),
    [null, null, null, null, null, '70a', '70a-71a', '71b', '71b'],
  );
});

test('anchored: a scan by Bekker column, its heads apparatus and its footnotes left out', () => {
  const blocks = [
    'BOOK A',
    '1 ALL men by nature desire to know. An indication of 980° this is the delight we take in our senses',
    '1 Cf. Pl, Gorg. 448 C, 462 BC.',
    '981" METAPHYSICA',
    'a certain constitution, marked off in one class',
  ];
  const anchors: [string | null, string][] = [
    ['980a', '1 ALL men by'],
    ['980b', '…this is the delight'],
    [null, '1 Cf. Pl, Gorg.'],
    ['981a', 'a certain constitution, marked'],
  ];
  assert.deepEqual(
    anchored('metaphysics', blocks, anchors).map((s) => s.refUnit),
    [null, '980a-b', null, null, '981a'],
  );
});

test('anchored: a word cut by a page break goes back to the block it starts in', () => {
  const blocks = [
    'No laws for the just.',
    'ii Be wise : a man of ability is con-',
    'ART OF WORLDLY WISDOM 3',
    'tent, though content is rare.',
  ];
  assert.deepEqual(
    anchored('art-of-worldly-wisdom', blocks, [
      ['1', 'No laws'],
      ['2', 'Be wise'],
    ]).map((s) => [s.refUnit, s.text]),
    [
      ['1', 'No laws for the just.'],
      ['2', 'Be wise: a man of ability is content,'],
      [null, 'ART OF WORLDLY WISDOM 3'],
      ['2', 'though content is rare.'],
    ],
  );
});

test("anchored: a scan's footnotes run from the first one on a page to the next page head", () => {
  const blocks = [
    'BOOK  I',
    'CHAPTER',
    'BEMEKDINa  THE  LeABNED  ^',
    'If  one  does  not  preserve  the  learned  in  a state',
    'Formerly  Lord  Wen  was  once  in\nexile  and  yet  later',
    '^ This  and  the  two  following  chapters  are  judged  to  be  spurious',
    'unanimously  by  competent  textual  critics.',
    'THE  WORKS  OF  MOTSE',
    '2',
    'looked  upon  with  awe  by  the  princes  of  CHna.^',
    '^ Chow of Yin in wine, you go and attack him. We will surely',
    '[ let you destroy him.”',
    '^ These are the wicked helpers of the unsuccessful princes.',
    'Examples of sucli are Tuan Kan Mu,^ CKintse,® and Pu Yiieh.*',
    'it 1',
  ];
  const anchors: [string, string][] = [
    ['1.1', 'If one does not'],
    ['1.2', 'Formerly Lord Wen'],
  ];
  assert.deepEqual(
    anchored('mozi', blocks, anchors).map((s) => s.refUnit),
    [
      null,
      null,
      null,
      '1.1',
      '1.2',
      null,
      null,
      null,
      null,
      '1.2',
      '1.2',
      '1.2',
      null,
      '1.2',
      null,
    ],
  );
});

test('anchored: margin noise before a mark still opens the notes, and long titles are heads', () => {
  const blocks = [
    'BOOK XV',
    'f the prince is a worthy person, his country is well-governed',
    '[ ^ King T‘ang.',
    "' * Book of Odes, IV, m, iv, 6.",
    'j The meaning is that T‘ang won heoanse his character impressed',
    'XV',
    'THE METHOD OE MAINTATNINa THE EAVOUR OF ONE’S LORD AND KEEPING IN OFFICE',
    'If your lord respects and Iionoiiis you',
    'Yao ^ asked Shun, How are the passions of man ?',
    'CHINESE INDEX AM) GLOSSARY',
    'Radical 1. — ',
  ];
  const anchors: [string, string][] = [
    ['15.7', 'f the prince'],
    ['15.8', 'If your lord'],
  ];
  assert.deepEqual(
    anchored('xunzi', ['BOOK I', ...blocks], anchors).map((s) => s.refUnit),
    [null, null, '15.7', null, null, null, null, null, '15.8', '15.8', null, null],
  );
});

test('anchored: legge’s notes are told by their longer lines, and run to the page head', () => {
  const note = [
    'I. Does king Wan ascribe four attributes here to K/ien, or only two?',
    'According to Appendix IV, always by Chinese writers assigned to',
    'Confucius, he assigns four.',
  ].join('\n');
  const blocks = [
    'TEXT. SECTION T.',
    'I. THe AwHien HEXAGRAM.',
    'Khien (represents) what is great and originating, \npenetrating, advantageous, correct and firm.',
    '1. In the first (or lowest) line, undivided, (we see \nits subject as) the dragon lying hid (in the deep). \nIt is not the time for active doing.',
    note,
    'creature’s proper home is in the water,',
    '58 THE Yf KING. TEXT,',
    '6. In the sixth (or topmost) line, undivided, (we \nsee its subject as) the dragon exceeding the proper \nlimits.',
    'sense esnnseenemeensnneeneenersnerenenenennnnnnenenenene eee,',
    'Il. THe Kuwikn Hexacram.',
    'KhwAn (represents) what is great and originating,',
    'F 2',
    'HEX. 3. APPENDIX I. 215',
  ];
  const anchors: [string, string][] = [
    ['1', 'Khien (represents)'],
    ['2', 'KhwAn (represents)'],
  ];
  assert.deepEqual(
    anchored('i-ching', blocks, anchors).map((s) => s.refUnit),
    [null, null, '1', '1', null, null, null, '1', null, null, '2', null, null],
  );
});

test('anchored: a translation whose main text is missing fails', () => {
  for (const workId of ['chuang-tzu', 'liezi', 'tao-te-ching-giles', 'mozi', 'xunzi', 'i-ching']) {
    assert.throws(() => segment(workId, ['nothing here']), /main text start not found/);
  }
});

const SEGMENTS = [
  { id: 'ud1.1:0.1', unit: 'ud1.1:0.1', text: 'Heartfelt Sayings 1.1', heading: true },
  { id: 'ud1.1:0.2', unit: 'ud1.1:0.2', text: 'Upon Awakening (1st)', heading: true },
  { id: 'ud1.1:1.1', unit: 'ud1.1:1.1', text: 'So I have heard.', heading: false },
  { id: 'ud1.1:1.2', unit: 'ud1.1:1.1', text: 'At one time the Buddha', heading: false },
  { id: 'ud1.1:2.1', unit: 'ud1.1:2.1', text: '“Yes, sir.”', heading: false },
  { id: 'ud1.1:3.1', unit: 'ud1.1:3.1', text: 'Then he said:', heading: false },
  { id: 'ud1.1:3.2', unit: 'ud1.1:3.1', text: '“Yes, sir.”', heading: false },
  { id: 'ud1.1:3.3', unit: 'ud1.1:3.1', text: '…', heading: false },
  {
    id: 'ud1.1:4.1',
    unit: 'ud1.1:4.1',
    text: 'The Heartfelt Sayings are finished.',
    heading: true,
  },
];

test('bilara: each block takes the segments it was made from, headings are apparatus', () => {
  const segs = bilara(
    'udana',
    [
      'Heartfelt Sayings 1.1',
      '# Upon Awakening (1st)',
      'So I have heard. At one time the Buddha',
      '“Yes, sir.”',
      'Then he said: “Yes, sir.” …',
      '---',
      'The Heartfelt Sayings are finished.',
    ],
    SEGMENTS,
  );
  assert.deepEqual(
    segs.map((s) => [s.ref, s.refUnit, s.apparatus]),
    [
      [null, null, true],
      [null, null, true],
      ['ud1.1:1.1-1.2', 'ud1.1:1.1', false],
      ['ud1.1:2.1', 'ud1.1:2.1', false],
      ['ud1.1:3.1-3.2', 'ud1.1:3.1', false],
      [null, null, true],
      [null, null, true],
    ],
  );
});

test('bilara: a block across paragraphs spans their units; one not found or across suttas fails', () => {
  const segs = bilara('udana', ['At one time the Buddha “Yes, sir.”'], SEGMENTS);
  assert.deepEqual([segs[0].ref, segs[0].refUnit], ['ud1.1:1.2-2.1', 'ud1.1:1.1-2.1']);
  assert.throws(() => bilara('udana', ['So I have read.'], SEGMENTS), /So I have read/);
  // Only whole segments match: "Buddha" alone is part of one.
  assert.throws(() => bilara('udana', ['Buddha'], SEGMENTS), /not in the SuttaCentral/);
  const next = { id: 'ud1.2:1.1', unit: 'ud1.2:1.1', text: 'So I have heard.', heading: false };
  assert.throws(
    () =>
      bilara(
        'udana',
        ['The Heartfelt Sayings are finished. So I have heard.'],
        [...SEGMENTS, next],
      ),
    /not in the SuttaCentral/,
  );
});

test('letters to lucilius: sections by number, a letter ends with Farewell and its notes follow', () => {
  const segs = segment('letters-to-lucilius', [
    '## Letter 1',
    'I. ON SAVING TIME',
    '1. Continue to act thus. 2. What man can you show me?',
    'Therefore, Lucilius, do as you write me. 3. Nothing is ours, except time.',
    'Lands and cities are left astern,',
    '4. You may desire to know. Farewell.',
    'Hesiod, Works and Days, 369.',
    '## Index of proper names',
    'Academic School of Philosophy, xxix. 11',
    '## Letter 87',
    '1.Let us suppose. If not, let us speak more frankly.',
    'i.e., on my journey I travelled.',
    '## Letter 108',
    '1. The topic. Farewell.',
  ]);
  assert.deepEqual(
    segs.map((s) => s.ref),
    [
      ...[null, null, '1.1-2', '1.2-3', '1.3', '1.4', null, null, null],
      ...[null, '87.1', null, null, '108.1-39'],
    ],
  );
  assert.equal(segs[2].text, 'Continue to act thus. What man can you show me?');
  assert.equal(
    segs[3].text,
    'Therefore, Lucilius, do as you write me. Nothing is ours, except time.',
  );
  assert.equal(segs[10].text, 'Let us suppose. If not, let us speak more frankly.');
});

test('lucretius: titles and lacunae left out, a passage out of order has two ranges', () => {
  const segs = anchored(
    'on-the-nature-of-things',
    [
      'PROEM',
      '     Mother of Rome, delight of Gods and men,\n     Dear Venus',
      '     *****',
      '     *****\n     And since we mark the vital sense\n     And besides',
      '     Again, how often',
    ],
    [
      ['1.1-49', 'Mother of Rome,'],
      ['1.50-61', 'And since we mark'],
      ['1.62-79', '…And besides'],
      ['1.136-145, 1.80-101', 'Again, how often'],
    ],
  );
  assert.deepEqual(
    segs.map((s) => s.ref),
    [null, '1.1-49', null, '1.50-79', '1.136-145, 1.80-101'],
  );
  assert.equal(segs[3].text, '     And since we mark the vital sense\n     And besides');
});

test('stewart: chapters by number in each book, notes and page numbers left out', () => {
  const segs = segment('on-anger', [
    'OF ANGER.',
    'Book I.',
    'You have demanded of me, Novatus.',
    'II. No plague has cost the human race {50} more dear:[1]',
    '    “The boar his wrath forgets.”',
    '[1] Here a leaf or more has been lost.',
    'A note goes on.',
    '{76}',
    'Book II.',
    'My first book, Novatus.',
  ]);
  assert.deepEqual(
    segs.map((s) => s.ref),
    [null, null, '1.1', '1.2', '1.2', null, null, null, null, '2.1'],
  );
  assert.equal(segs[3].text, 'No plague has cost the human race more dear:');
  assert.deepEqual(
    segment('on-the-shortness-of-life', [
      'OF THE SHORTNESS OF LIFE.',
      'I. The greater part of mankind, my Paulinus,',
      'II. Why do we complain?',
    ]).map((s) => s.ref),
    [null, '1', '2'],
  );
  const benefits = segment('on-benefits', [
    'BOOK I.',
    'I.',
    'Among the numerous faults',
    'II. He leaves him behind: [Footnote: a dead heat.]',
  ]);
  assert.deepEqual(
    benefits.map((s) => [s.ref, s.text]),
    [
      [null, 'BOOK I.'],
      [null, 'I.'],
      ['1.1', 'Among the numerous faults'],
      ['1.2', 'He leaves him behind:'],
    ],
  );
});

test('consolation: prose and songs by number in each book, summaries and notes left out', () => {
  const segs = segment('consolation-of-philosophy', [
    'PREFACE.',
    'BOOK I.',
    '     SUMMARY.',
    "     Boethius' complaint (Song I.).",
    'BOOK I.',
    'SONG I.[A]',
    "BOETHIUS' COMPLAINT.",
    '    Who wrought my studious numbers',
    'I.',
    'While I was thus mutely pondering[B]',
    'FOOTNOTES:',
    '[B] A note.',
    'BOOK II.',
    'II.',
    'Then she.',
    'EPILOGUE.',
    'Within a short time',
  ]);
  assert.deepEqual(
    segs.map((s) => s.ref),
    [
      ...[null, null, null, null, null, null, null, '1.M1', null, '1.P1'],
      ...[null, null, null, null, '2.P2', null, null],
    ],
  );
  assert.equal(segs[9].text, 'While I was thus mutely pondering');
});

test('upanishads: a verse after its number, comments and peace chants left out', () => {
  const segs = segment('upanishads', [
    'Isa-Upanishad',
    'Peace Chant',
    'OM! That is whole.',
    'II',
    'If one should desire to live',
    'If a man still clings to long life',
    'KENA-UPANISHAD',
    'Part First',
    'I',
    'By whom commanded',
  ]);
  assert.deepEqual(
    segs.map((s) => s.ref),
    [null, null, null, null, 'Isa 2', null, null, null, null, 'Kena 1.1'],
  );
});

test('rig veda: a verse per number, in the order of the selection, notes left out', () => {
  const segs = segment('rig-veda-hymns', [
    '## Hymn 1',
    'I laud Agni',
    '2 Worthy is Agni',
    'The first two hymns of this Book',
    '8 Law eternal.',
    '## Hymn 32',
    'I will declare',
    '## Hymn 89',
    '1. MAY powers auspicious\ncome to us\n2. May the auspicious favour',
  ]);
  assert.deepEqual(
    segs.map((s) => s.ref),
    [null, '1.1.1', '1.1.2', null, null, null, '1.32.1', null, '1.89.1', '1.89.2'],
  );
});

test('diamond sutra: chapters by number, two run together, notes left out', () => {
  const segs = segment('diamond-sutra', [
    'PREFACE',
    '[Chapter 1]',
    'Thus have I heard',
    '[1] A note',
    'that goes on.',
    '[Chapter 3 and 4]',
    'The Lord Buddha',
  ]);
  assert.deepEqual(
    segs.map((s) => s.ref),
    [null, null, '1', null, null, null, '3-4'],
  );
});

test('mumonkan: cases by the Chinese number, the 37th and 38th exchanged, notes left out', () => {
  const titles = Array.from({ length: 49 }, (_, i) => [
    i ? `## Case ${i + 1}` : "## Joshu's Dog",
    `Text ${i + 1} †`,
  ]);
  titles[0].push('"Mu" is the negative symbol in Chinese', 'See also: article on Mu');
  const segs = segment('mumonkan', ['## The Gateless Gate', ...titles.flat()]);
  assert.deepEqual(
    segs.slice(0, 5).map((s) => s.ref),
    [null, null, '1', null, null],
  );
  assert.equal(segs[2].text, 'Text 1');
  const refs = segs.flatMap((s) => s.ref ?? []);
  assert.deepEqual(refs.slice(35), [
    ...['36', '38', '37', '39', '40', '41', '42', '43', '44', '45', '46', '47', '48', '49'],
  ]);
});

test('gospel of thomas: the prologue and the sayings, without their titles', () => {
  const blocks = [
    'Symbols\n[ ] Gap in the text',
    'Prologue',
    'These are the hidden sayings',
    'Saying 1: True Meaning',
    'And he said',
    'Saying 47: The Parables of Divided Loyalties,\nNew Wine in Old Wineskins',
    'Jesus said',
    '"No one drinks old wine',
    'The Gospel\nAccording to Thomas',
  ];
  assert.deepEqual(
    refs('gospel-of-thomas', blocks).map(([ref]) => ref),
    [null, null, 'Prologue', null, '1', null, '47', '47', null],
  );
});

test('anchored: the Corpus Hermeticum, without the notes and numbers of its page', () => {
  const blocks = [
    'CORPUS HERMETICUM I.',
    '1. It chanced once on a time my mind was medi-\ntating on the things that are,1',
    '1 A note of the translator.',
    '5. [VII. M.] For thus the Demiurge—I mean',
  ];
  assert.deepEqual(
    anchored('corpus-hermeticum', blocks, [
      ['1.1', 'It chanced'],
      ['16.5', 'For thus'],
    ]).map((s) => [s.ref, s.text]),
    [
      [null, 'CORPUS HERMETICUM I.'],
      ['1.1', 'It chanced once on a time my mind was meditating on the things that are,'],
      [null, 'A note of the translator.'],
      ['16.5', 'For thus the Demiurge—I mean'],
    ],
  );
});

test('anchored: the Instructions of Ptahhotep and Amenemhat, without notes or page numbers', () => {
  const blocks = [
    'THE INSTRUCTION OF PTAH-HOTEP',
    'The Instruction of the Governor of his City, the Vizier',
    '2.  If thou find an arguer, let thine arms {43} fall, bend thy back,[3] be not angry',
    '{54}',
    '32.  [Concerning continence].',
    '[1] The King.',
    "The Instruction of Amenemhe'et I. is here given as a contrast",
    'This King was the founder',
    'Beginneth here the Instruction made by the Majesty',
    'AN EXPLANATION OF NAMES OCCURRING IN THIS BOOK.',
    'HEUNI . . . _I have smitten_.',
  ];
  assert.deepEqual(
    anchored('instruction-of-ptah-hotep', blocks, [
      ['Ptahhotep Title', 'The Instruction'],
      ['Ptahhotep 2', 'If thou'],
      ['Amenemhat Title', 'Beginneth'],
    ]).map((s) => [s.ref, s.text.slice(0, 80)]),
    [
      [null, blocks[0]],
      ['Ptahhotep Title', blocks[1]],
      ['Ptahhotep 2', 'If thou find an arguer, let thine arms fall, bend thy back, be not angry'],
      [null, ''],
      [null, '[Concerning continence].'],
      [null, ' The King.'],
      [null, blocks[6]],
      [null, blocks[7]],
      ['Amenemhat Title', blocks[8]],
      [null, blocks[9]],
      [null, 'HEUNI . . . I have smitten.'],
    ],
  );
});

test("anchored: the Hovamol by the manuscript's stanzas, without the bars of its lines", () => {
  const blocks = [
    'HOVAMOL',
    '1.  Within the gates   |   ere a man shall go,\n      (Full warily',
    '39. None so free with gifts   |   or food',
    '*    *    *',
    'NOTES',
    '1. This stanza is quoted by Snorri',
  ];
  assert.deepEqual(
    anchored('havamal', blocks, [
      ['1', 'Within the gates ere'],
      ['39', 'None so free with gifts or'],
    ]).map((s) => [s.ref, s.text.slice(0, 40)]),
    [
      [null, 'HOVAMOL'],
      ['1', 'Within the gates ere a man shall go,\n   '],
      ['39', 'None so free with gifts or food'],
      [null, '*    *    *'],
      [null, 'NOTES'],
      [null, 'This stanza is quoted by Snorri'],
    ],
  );
});

test("anchored: the Instruction of Amenemope, without Budge's numbers, headings or notes", () => {
  const blocks = [
    '1. (Cot. I). THE BEGINNING OF THE TEACHING \nCONCERNING LIFE (t.e., of how to live), ',
    'THE TEACHING OF AMEN-EM-APT 159',
    '250. Make not thy mind to be divided \nXLVIL. \n252. Be weighty (7.e., dignified) \n253. (Cor. XIV). Put',
    '202. Shall say, ‘‘ Great is Ra.”’ ',
  ];
  assert.deepEqual(
    anchored('instruction-of-amenemope', blocks, [
      ['1.1', 'THE BEGINNING'],
      ['13.17-19, 14.1', 'Make not'],
      ['7.8', 'Shall'],
    ]).map((s) => [s.ref, s.text]),
    [
      ['1.1', 'THE BEGINNING OF THE TEACHING \nCONCERNING LIFE (i.e., of how to live), '],
      [null, 'THE TEACHING OF AMEN-EM-APT 159'],
      ['13.17-19, 14.1', 'Make not thy mind to be divided \nBe weighty (i.e., dignified) \nPut'],
      ['7.8', 'Shall say, “Great is Ra.” '],
    ],
  );
});

test('gilgamesh: whole sentences of the translation, by the lines of the two tablets', () => {
  const lines = (n: number, last = 'the end') =>
    Array.from({ length: n }, (_, i) => `\t${i === n - 1 ? last : 'word'}`).join('\n');
  const blocks = [
    'TRANSLITERATION.',
    lines(40),
    'TRANSLATION.',
    `${lines(6, 'its feet." [142]')}\n${lines(34)}`,
    ...[39, 37, 31, 30, 36].map((n) => lines(n)),
    'COMMENTARY ON THE PENNSYLVANIA TABLET.',
    '\t"Huwawa heard"',
    'TRANSLATION.',
    ...[13, 6, 11, 20, 40, 45, 24, 17, 49, 12].map((n) => lines(n)),
  ];
  const segments = gilgamesh(blocks);
  assert.deepEqual(
    segments.slice(0, 6).map((s) => [s.n, s.part, s.ref]),
    [
      [0, 0, null],
      [1, 0, null],
      [2, 0, null],
      [3, 0, 'Pennsylvania 1-6'],
      [3, 1, 'Pennsylvania 7-40'],
      [4, 0, 'Pennsylvania 41-79'],
    ],
  );
  assert.equal(segments[3].text, 'word\nword\nword\nword\nword\nits feet."');
  assert.deepEqual(
    segments.slice(-12).map((s) => s.ref),
    [
      null,
      null,
      ...['11-24', '40-45', '57-67', '72-91', '96-135', '136-180', '181-204', '210-226'].map(
        (l) => `Yale ${l}`,
      ),
      'Yale 229-277',
      'Yale 281-292',
    ],
  );
});

test('anchored: the Gathas, without the marks of the notes or the numbers of the stanzas', () => {
  const blocks = [
    'THE GATHA(A) AHUNAVAITI(I).',
    '1. Accustomed to instruct the masses',
    'i. Unto you the Soul of \nthe Kine cried aloud: \nby 1 whom did ye \nfashion me ? (my \nhope of welfare 5 )!',
    '2 The Pahlavi',
    'herds) asked of Right¬ \neousness 1 : Zarathurtra 3 * !',
  ];
  assert.deepEqual(
    anchored('gathas', blocks, [
      ['Yasna 29.1', 'Unto you'],
      ['Yasna 29.2', 'herds) asked'],
    ]).map((s) => [s.ref, s.text]),
    [
      [null, 'THE GATHA(A) AHUNAVAITI(I).'],
      [null, 'Accustomed to instruct the masses'],
      [
        'Yasna 29.1',
        'Unto you the Soul of \nthe Kine cried aloud: \nby whom did ye \nfashion me? (my \nhope of welfare)!',
      ],
      [null, '2 The Pahlavi'],
      ['Yasna 29.2', 'herds) asked of Righteousness: Zarathustra!'],
    ],
  );
});

test('anchored: the Emerald Tablet and its commentary, without their titles', () => {
  const blocks = [
    'The Smaragdine Table',
    'The wordes of the secrets of _Hermes_',
    '        CHAP. V.',
    '_That the coniunction is called Conception._',
    '_And as all things_ haue proceeded',
    ' _That the Stone hath Father and Mother._',
  ];
  assert.deepEqual(
    anchored('emerald-tablet', blocks, [
      ['Tablet', 'The wordes'],
      ['Commentary 3', 'And as'],
    ]).map((s) => s.ref),
    [null, 'Tablet', null, null, 'Commentary 3', null],
  );
});

test('anchored: the sections of Hojoki, without its titles and notes', () => {
  const blocks = [
    'An introduction.',
    'The flow of the river is ceaseless.',
    'The Great Fire',
    'How much had been wasted on them!',
    'TRANSLATED BY DONALD KEENE',
    'A note.',
  ];
  assert.deepEqual(
    anchored('hojoki', blocks, [
      ['1.1', 'The flow'],
      ['2.1', 'How much'],
    ]).map((s) => s.ref),
    [null, '1.1', null, '2.1', null, null],
  );
});

test('anchored: only the anchored blocks of Essays in Idleness are text, without their number', () => {
  const blocks = [
    '12 TRANSACTIONS',
    'To while away ( the idle hours',
    '( 2 ) a note',
    '2.—Happy is he',
  ];
  assert.deepEqual(
    anchored('essays-in-idleness', blocks, [
      ['1', 'To while'],
      ['2', 'Happy'],
    ]).map((s) => [s.ref, s.text]),
    [
      [null, '12 TRANSACTIONS'],
      ['1', 'To while away (the idle hours'],
      [null, '(2) a note'],
      ['2', 'Happy is he'],
    ],
  );
});

test('anchored: marks of the scan and printed verse numbers are dropped from the verses', () => {
  const read = (work: string, blocks: string[], anchors: [string | null, string][]) =>
    anchored(work, blocks, anchors).map((s) => [s.refUnit, s.text]);
  assert.deepEqual(
    read(
      'mahanirvana-tantra',
      ['THE enchanting summit (1).', 'Shri Parvati said:', 'O Deva (2-4)! hear^ me'],
      [
        ['1.1', 'THE enchanting'],
        ['1.2-4', 'O Deva'],
      ],
    ),
    [
      ['1.1', 'THE enchanting summit.'],
      [null, 'Shri Parvati said:'],
      ['1.2-4', 'O Deva! hear me'],
    ],
  );
  assert.deepEqual(
    read(
      'crest-jewel-johnston',
      ['To Him I make obeisance (1)', '- 7 -', 'Hard to win. (2)'],
      [
        ['1', 'To Him'],
        ['2', 'Hard'],
      ],
    ),
    [
      ['1', 'To Him I make obeisance'],
      [null, '- 7 -'],
      ['2', 'Hard to win.'],
    ],
  );
});

test('anchored: a scan is read in the spelling its correct words are kept in', () => {
  const [segment] = anchored(
    'brahma-sutra-bhashya-thibaut',
    ['1. Then therefore the enquiry into Brahman — ‘that’ , as Khândogya says'],
    [['1.1.1', '1. Then']],
  );
  assert.equal(
    segment.text,
    "1. Then therefore the enquiry into Brahman--'that', as Chandogya says",
  );
});

test('anchored: the path of light without its note marks', () => {
  const blocks = Array.from({ length: 138 }, () => '');
  blocks[136] =
    '~T)EVERENTLY  bowing  before  the  Blessed \n•*-»  Ones (1),  I  will  tell  the  way ;';
  assert.deepEqual(
    anchored('bodhicaryavatara', blocks.slice(0, 137), [['1.1-3', 'Reverently bowing']])
      .filter((s) => s.ref)
      .map((s) => [s.ref, s.text.replace(/\s+/g, ' ')]),
    [['1.1-3', 'Reverently bowing before the Blessed Ones, I will tell the way;']],
  );
});

test('anchored: the Lotus Sutra by the numbers of its Sanskrit, without its footnotes', () => {
  const blocks = [
    'Thus have I heard. Once upon a time the Lord',
    'Perhaps, a spurious passage.',
    '28. The  Lord of men ;',
  ];
  assert.deepEqual(
    anchored('lotus-sutra', blocks, [
      ['1 §1-2', 'Thus have I heard.'],
      ['2.28-29', '28. The Lord'],
    ]).map((s) => [s.ref, s.text]),
    [
      ['1 §1-2', 'Thus have I heard. Once upon a time the Lord'],
      [null, 'Perhaps, a spurious passage.'],
      ['2.28-29', '28. The  Lord of men;'],
    ],
  );
});

test('anchored: the Tibetan Book of the Dead without its note marks', () => {
  const blocks = Array.from({ length: 854 }, () => '');
  blocks[852] = 'To the Divine Body of Truth,! the Incomprehensible, Bound-\nless Light ;';
  blocks[853] =
    'To the Divine Body of Perfect Endowment,? Who are the Lotus and the \nPeaceful and the Wrathful Deities ; 3';
  assert.deepEqual(
    anchored('bardo-thodol', blocks, [
      ['1.1', 'To the Divine Body of Truth'],
      ['1.1', 'To the Divine Body of Perfect'],
    ])
      .filter((s) => s.ref)
      .map((s) => [s.ref, s.text.replace(/\s+/g, ' ')]),
    [
      ['1.1', 'To the Divine Body of Truth, the Incomprehensible, Boundless Light;'],
      [
        '1.1',
        'To the Divine Body of Perfect Endowment, Who are the Lotus and the Peaceful and the Wrathful Deities;',
      ],
    ],
  );
});

test('anchored: the quote marks that open the verses of Milarepa', () => {
  const blocks = [
    '[HEREIN] I wish to narrate the history of a Great Yogi',
    '‘«“ The price mine aunt brought for my field is things wrung \nout of avarice ;',
    '* Tender-hearted folk spoke to Jetsiin of “ the \nland ”.? ',
  ];
  assert.deepEqual(
    anchored('milarepa', blocks, [
      ['Introduction 1', '[HEREIN] I'],
      ['10.31', '‘“The price'],
      ['2.5', '‘Tender-hearted folk'],
    ]).map((s) => s.text.replace(/\s+/g, ' ').trim()),
    [
      '[HEREIN] I wish to narrate the history of a Great Yogi',
      '‘“The price mine aunt brought for my field is things wrung out of avarice;',
      '‘Tender-hearted folk spoke to Jetsün of “the land ”.',
    ],
  );
});

test('anchored: where only some blocks are quotable, each anchor is for its own', () => {
  const blocks = [
    'PREFACE',
    'Now I speak of the first sprouting shoot ^ .',
    'Commentary',
    'Over it shines the sleep-\ning one ;',
    'like a shell',
    'Note',
  ];
  assert.deepEqual(
    anchored('serpent-power', blocks, [
      ['0', 'Now I speak'],
      ['10, 11', 'Over it'],
      ['10, 11', 'like a'],
    ]).map((s) => s.refUnit),
    [null, '0', null, '10, 11', '10, 11', null],
  );
});
