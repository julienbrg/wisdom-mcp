import assert from 'node:assert/strict';
import { test } from 'node:test';
import { transcribe, transcribeOriginals } from '../dist/corpus/transcription/index.js';
import { toPinyin } from '../dist/corpus/transcription/pinyin.js';

test('Greek keeps accents and breathings, and writes the iota subscript', () => {
  assert.equal(
    transcribe('grc', 'ΜΑΚΑΡΙΟΙ οἱ πτωχοὶ τῷ πνεύματι, ὅτι αὐτῶν ἐστὶν ἡ βασιλεία τῶν οὐρανῶν.'),
    'MAKARIOI hoi ptōchoì tôi pneúmati, hóti autôn estìn hē basileía tôn ouranôn.',
  );
  assert.equal(transcribe('grc', 'ἐφʼ ἡμῖν; Ἁγιασθήτω·'), 'eph’ hēmîn? Hagiasthḗtō;');
  assert.equal(transcribe('grc', 'ῥῆμα ἄγγελος'), 'rhêma ángelos');
});

test('Coptic keeps the diaeresis only, and parts letters that would read as one', () => {
  assert.equal(
    transcribe('cop', 'ⲡⲉϫⲉⲓ︤ⲥ︥ ϫⲉϯⲙⲛ̄ⲧϩⲏⲕⲉ ⲡ[ⲥⲛⲁⲩ] ⲛ̄ϭⲓⲓ̈ⲁⲕⲱⲃⲟⲥ ⲡⲉⲧ⳿ϣⲓⲛⲉ ⲁ̣ⲩ̣ⲱ̣ ⲥⲟⲩⲱ⳯ⲧⲏⲛⲉ'),
    'pečeis četimntʹhēke p[ʹsnau] nkyiïakōbos petšine auō souōntēne',
  );
});

test('Hebrew is read from the points, without cantillation', () => {
  assert.equal(
    transcribe('hbo', 'דִּבְרֵי֙ קֹהֶ֣לֶת בֶּן־דָּוִ֔ד מֶ֖לֶךְ בִּירוּשָׁלָֽ͏ִם׃'),
    'divre qohelet ben-david melekh birushalaim.',
  );
  assert.equal(
    transcribe('hbo', 'הֲבֵ֤ל הֲבָלִים֙ אָמַ֣ר קֹהֶ֔לֶת הֲבֵ֥ל הֲבָלִ֖ים הַכֹּ֥ל הָֽבֶל׃'),
    'havel havalim amar qohelet havel havalim hakkol havel.',
  );
});

test('Sanskrit is written in IAST', () => {
  assert.equal(
    transcribe(
      'san',
      'धर्मक्षेत्रे कुरुक्षेत्रे समवेता युयुत्सवः।\nमामकाः पाण्डवाश्चैव किमकुर्वत सञ्जय।।1.1।।',
    ),
    'dharmakṣetre kurukṣetre samavetā yuyutsavaḥ|\nmāmakāḥ pāṇḍavāścaiva kimakurvata sañjaya||1.1||',
  );
  assert.equal(transcribe('san', 'एवमुक्त्वाऽर्जुनः संख्ये'), 'evamuktvā’rjunaḥ saṃkhye');
  assert.equal(transcribe('san', 'atha yogānuśāsanam'), null);
});

test('Pali and unknown languages get no transcription', () => {
  assert.equal(transcribe('pli', 'Manopubbaṅgamā dhammā'), null);
});

const ref = (pos: number, char: string, pinyin: string) => ({
  pos,
  char,
  pinyin,
  source: '經典釋文',
  note: '',
});

test('pinyin takes polyphone readings from the readings file', () => {
  assert.deepEqual(toPinyin('學而時習之，不亦說乎？', [ref(8, '說', 'yuè')]), {
    text: 'xué ér shí xí zhī, bù yì yuè hū?',
    missing: [],
  });
  assert.equal(
    toPinyin('子曰：「知者樂水，仁者樂山。」', [
      ref(4, '知', 'zhì'),
      ref(6, '樂', 'yào'),
      ref(11, '樂', 'yào'),
    ]).text,
    'zǐ yuē: “zhì zhě yào shuǐ, rén zhě yào shān.”',
  );
});

test('a character pinyin-pro does not know takes the reading given for it', () => {
  const reading = { pos: 2, char: '𦗚', pinyin: 'nǐ', source: 'no 音義', note: '' };
  assert.equal(toPinyin('何故𦗚？', [reading]).text, 'hé gù nǐ?');
});

test('pinyin lists polyphones that have no reading', () => {
  assert.deepEqual(toPinyin('知者樂水').missing, [
    { pos: 0, char: '知' },
    { pos: 2, char: '樂' },
  ]);
  assert.throws(() => toPinyin('知者樂水', [ref(1, '樂', 'yào')]), /reading at 1 is for 樂/);
});

test('an original in another language than its work gets no transcription of the work', () => {
  const originals = [
    { refUnit: '2.1', body: 'Πᾶν' },
    { refUnit: 'Asclepius 1', body: 'Deus', language: 'lat' },
  ];
  assert.deepEqual(transcribeOriginals('corpus-hermeticum', 'grc', originals), ['Pân', null]);
});

test('the Analects take their readings from data/pinyin/analects.json', () => {
  const body = '子曰：「學而時習之，不亦說乎？有朋自遠方來，不亦樂乎？人不知而不慍，不亦君子乎？」';
  assert.deepEqual(transcribeOriginals('analects', 'lzh', [{ refUnit: '1.1', body }]), [
    'zǐ yuē: “xué ér shí xí zhī, bù yì yuè hū? yǒu péng zì yuǎn fāng lái, bù yì lè hū? ' +
      'rén bù zhī ér bù yùn, bù yì jūn zǐ hū?”',
  ]);
});

test('a unit spanning two source units takes the readings of each', () => {
  const parts = [
    {
      unit: '1.1',
      body: '子曰：「學而時習之，不亦說乎？有朋自遠方來，不亦樂乎？人不知而不慍，不亦君子乎？」',
    },
    { unit: '1.3', body: '子曰：「巧言令色，鮮矣仁。」' },
  ];
  const body = parts.map((p) => p.body).join('\n');
  assert.throws(() => transcribeOriginals('analects', 'lzh', [{ refUnit: '1.1-3', body }]), /說/);
  assert.deepEqual(transcribeOriginals('analects', 'lzh', [{ refUnit: '1.1-3', body, parts }]), [
    'zǐ yuē: “xué ér shí xí zhī, bù yì yuè hū? yǒu péng zì yuǎn fāng lái, bù yì lè hū? ' +
      'rén bù zhī ér bù yùn, bù yì jūn zǐ hū?”\nzǐ yuē: “qiǎo yán lìng sè, xiǎn yǐ rén.”',
  ]);
});

test('於 reads yú, and 夫 opening a clause is the particle fú', () => {
  const body =
    '民之饑，以其上食稅之多，是以饑。民之難治，以其上之有為，是以難治。' +
    '民之輕死，以其上求生之厚，是以輕死。夫唯無以生為者，是賢於貴生。';
  const [text] = transcribeOriginals('tao-te-ching', 'lzh', [{ refUnit: '75', body }]);
  assert.match(text!, /fú wéi wú yǐ shēng wéi zhě, shì xián yú guì shēng\.$/);
});

test('鮮 meaning few reads xiǎn, and 孫 meaning yielding reads xùn', () => {
  const body = '子曰：「巧言令色，鮮矣仁。」';
  assert.deepEqual(transcribeOriginals('analects', 'lzh', [{ refUnit: '1.3', body }]), [
    'zǐ yuē: “qiǎo yán lìng sè, xiǎn yǐ rén.”',
  ]);
  const [text] = transcribeOriginals('analects', 'lzh', [
    { refUnit: '7.35', body: '子曰：「奢則不孫，儉則固；與其不孫也，甯固。」' },
  ]);
  assert.match(text!, /bù xùn, jiǎn zé gù; yǔ qí bù xùn yě/);
});

test('适 in a name reads kuò, not shì as the simplified 適', () => {
  const body =
    '南宮适問於孔子曰：「羿善射，奡盪舟，俱不得其死然。禹稷躬稼而有天下。」' +
    '夫子不答。南宮适出，子曰：「君子哉若人！尙德哉若人！」';
  const [text] = transcribeOriginals('analects', 'lzh', [{ refUnit: '14.6', body }]);
  assert.match(text!, /^nán gōng kuò wèn/);
  assert.match(text!, /nán gōng kuò chū/);
});

test('the import fails and lists polyphones that have no reviewed reading', () => {
  assert.throws(
    () => transcribeOriginals('analects', 'lzh', [{ refUnit: '0.0', body: '知者樂水' }]),
    /2 polyphones have no reviewed reading[\s\S]*analects 0\.0 @0 知\nanalects 0\.0 @2 樂/,
  );
});
