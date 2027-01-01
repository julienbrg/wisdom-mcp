[![Corpus](https://img.shields.io/badge/corpus-143%20texts%20%C2%B7%20213%2C810%20passages-45a2f8?labelColor=8c1c84)](#corpus)
[![CI](https://github.com/julienbrg/wisdom-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/julienbrg/wisdom-mcp/actions/workflows/ci.yml)
[![NestJS](https://img.shields.io/badge/NestJS-v12-E0234E?logo=nestjs)](https://nestjs.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript)](https://www.typescriptlang.org/)
[![pnpm](https://img.shields.io/badge/pnpm-10.28-F69220?logo=pnpm)](https://pnpm.io/)
[![Node.js](https://img.shields.io/badge/Node.js-24-339933?logo=node.js)](https://nodejs.org/)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](https://www.gnu.org/licenses/gpl-3.0)

# Wisdom MCP

An MCP server for agentic hybrid search over philosophical and spiritual texts, built on Kevin Owocki's [Wisdom Context Window](https://wisdom.owocki.com/). The server only retrieves: your own model searches, reads, quotes and translates. See the [design write-up](https://julienberanger.com/wisdom-mcp-agentic-hybrid-search).

## Motivation

Ask a model what the Stoics or the Daodejing say about anger and it will often paraphrase, or invent a plausible line with a plausible reference. For texts like these, the exact words and where they come from matter.

Wisdom MCP gives the model tools instead of answers. It searches a curated corpus with keywords and embeddings, then returns the original text with a precise reference. The model does the reasoning and translation, and quotes what it actually read. The corpus can grow without retraining anything, and every quote can be checked against its source.

## Setup

```sh
pnpm install
cp .env.example .env
pnpm build
pnpm start
```

The database is created at `DATABASE_PATH` on first boot, and migrations in `migrations/` are applied in order.

Settings come from `.env` and the environment, which takes precedence, and are validated at startup by the server and the corpus scripts alike. Without `MISTRAL_API_KEY`, search falls back to keywords only.

| Variable                | Default                 | Purpose                                                   |
| ----------------------- | ----------------------- | --------------------------------------------------------- |
| `NODE_ENV`              | `development`           | `production` turns off Swagger UI at `/docs`              |
| `PORT`                  | `3000`                  | HTTP port, bound to `127.0.0.1`                           |
| `PUBLIC_URL`            | `http://localhost:3000` | Public origin; the only host and origin allowed on `/mcp` |
| `DATABASE_PATH`         | `./data/app.db`         | SQLite file                                               |
| `CORPUS_CACHE`          | `./data/cache`          | Downloaded texts and cached index results                 |
| `MISTRAL_API_KEY`       |                         | Mistral API key for keywords and embeddings               |
| `EMBEDDING_MODEL`       | `mistral-embed`         | Embedding model (1,024 dimensions)                        |
| `KEYWORDS_MODEL`        | `ministral-8b-latest`   | Model that writes search keywords                         |
| `RATE_LIMIT_PER_MINUTE` | `30`                    | Tool calls per client IP per minute on `/mcp`             |
| `SEARCH_LIMIT_PER_DAY`  | `200`                   | `search_passages` calls per client IP per day             |

Over either rate limit, `/mcp` answers 429 with a JSON-RPC error and a `Retry-After` header. Clients are told apart by IP, taken from `X-Forwarded-For` as set by the reverse proxy in front of the server. Counters are kept in memory, so a restart resets them.

`/mcp` rejects JSON-RPC batches, request bodies over 16 KB, and a `Host` or `Origin` header naming another host than `PUBLIC_URL`. Requests without `Origin`, as sent by non-browser clients, pass.

## Corpus

```sh
pnpm corpus:import
```

This imports the 143 pilot works from the Wisdom Context Window, with their original-language texts, and its concept graph: 208 concepts, each with a summary, key passages and links to parallel, opposing, related and broader concepts. Downloads are cached in `CORPUS_CACHE`, so later runs work offline, and each run replaces the works and concepts it imports.

The cached Wisdom Context Window dump is never downloaded again on its own. To see what changed on the site first:

```sh
pnpm corpus:diff
```

This downloads the latest dump, without touching the cached copy, and lists the full texts on the site that are not in `PILOT_WORKS` yet, then the imported works a re-import would change: a different number of passage blocks, or passages no longer in the block their id points to (`edited`). Passage ids such as `analects:123` are positional, so those works' ids would shift. It reads the database and changes nothing. Then re-import from the latest dump:

```sh
pnpm corpus:import --refresh
```

`--refresh` downloads the dump again and overwrites the cached copy. The original-language texts and the concept graph stay cached.

The corpus badge at the top of this README is static: after an import changes the counts, update it with `select count(*) from texts` and `select count(*) from passages`.

| Work                                 | Translation                | Reference                 | Original                    |
| ------------------------------------ | -------------------------- | ------------------------- | --------------------------- |
| Tao Te Ching                         | James Legge                | chapter.para              | Chinese Wikisource (王弼本) |
| Sayings of Lao Tzŭ                   | Lionel Giles               | chapter                   | Chinese Wikisource (王弼本) |
| Analects                             | James Legge                | book.chapter              | Chinese Wikisource          |
| Great Learning                       | James Legge                | chapter                   | Chinese Wikisource (章句)   |
| Doctrine of the Mean                 | James Legge                | chapter                   | Chinese Wikisource (章句)   |
| Mencius                              | James Legge                | book.chapter              | Chinese Wikisource (集注)   |
| Chuang Tzŭ                           | Herbert A. Giles           | chapter.para              | Chinese Wikisource          |
| Book of Lieh Tzŭ                     | Lionel Giles               | book.para                 | Chinese Wikisource          |
| Yi King (I Ching)                    | James Legge                | hexagram, App.            | Chinese Wikisource          |
| Art of War                           | Lionel Giles               | chapter.para              | Chinese Wikisource          |
| Works of Motse                       | Yi-Pao Mei                 | chapter.para              | Chinese Wikisource          |
| Works of Hsüntze                     | Homer H. Dubs              | book.para                 | Chinese Wikisource          |
| Dhammapada                           | F. Max Müller              | verse                     | SuttaCentral                |
| Core Suttas                          | Bhikkhu Sujato             | segment range             | SuttaCentral (bilara)       |
| Sutta Nipāta                         | Bhikkhu Sujato             | segment range             | SuttaCentral (bilara)       |
| Udāna                                | Bhikkhu Sujato             | segment range             | SuttaCentral (bilara)       |
| Itivuttaka                           | Bhikkhu Sujato             | segment range             | SuttaCentral (bilara)       |
| Bhagavad Gita                        | Edwin Arnold               | chapter.verses            | gita/gita dataset, by verse |
| Upanishads (Isa, Katha, Kena)        | Swami Paramananda          | Upanishad chapter.verse   | GRETIL, Kena: Wikisource    |
| Rig Veda (selected hymns)            | Ralph T. H. Griffith       | book.hymn.verse           | GRETIL                      |
| Yoga Sutras of Patanjali             | Charles Johnston           | book.sutra                | GRETIL                      |
| Vedanta-Sutras, with Shankara        | George Thibaut             | chapter.pada.sutra        | GRETIL                      |
| Vedanta-Sutras, with Ramanuja        | George Thibaut             | chapter.pada.sutra        | Sanskrit Wikisource         |
| Vivekachudamani                      | Swami Madhavananda         | verse                     | GRETIL                      |
| Crest Jewel of Wisdom                | Charles Johnston           | verse                     | GRETIL                      |
| Ashtavakra Gita                      | Lala Baijnath              | chapter.verse             | GRETIL                      |
| Mahanirvana Tantra                   | Arthur Avalon              | chapter.verses            | Muktabodha, via Wikisource  |
| The Serpent Power                    | Arthur Avalon              | verse                     | Scan (Internet Archive)     |
| Diamond Sutra                        | William Gemmell            | chapter                   | CBETA (Kumārajīva)          |
| Heart Sutra, larger and smaller      | F. Max Müller              | version and para          | GRETIL                      |
| Lotus Sutra                          | H. Kern                    | chapter.verse or § para   | GRETIL (Vaidya)             |
| Bodhicaryavatara                     | L. D. Barnett (abridged)   | chapter.verses            | GRETIL                      |
| Tibetan Book of the Dead             | Kazi Dawa-Samdup           | book.section              | Tibetan Wikipedia           |
| Milarepa                             | Kazi Dawa-Samdup           | chapter.section           | Tibetan Wikipedia           |
| The Gateless Gate                    | Senzaki and Reps           | case                      | CBETA                       |
| Essays in Idleness                   | G. B. Sansom               | section                   | Japanese Wikisource         |
| An Account of My Hut (Hōjōki)        | Donald Keene               | section.para              | Aozora Bunko                |
| Enchiridion                          | Thomas Wentworth Higginson | section                   | Perseus                     |
| Meditations                          | Meric Casaubon             | book.section              | Perseus, by section         |
| Euthyphro                            | Benjamin Jowett            | Stephanus                 | Perseus (Burnet)            |
| Apology                              | Benjamin Jowett            | Stephanus                 | Perseus (Burnet)            |
| Crito                                | Benjamin Jowett            | Stephanus                 | Perseus (Burnet)            |
| Phaedo                               | Benjamin Jowett            | Stephanus                 | Perseus (Burnet)            |
| Theaetetus                           | Benjamin Jowett            | Stephanus                 | Perseus (Burnet)            |
| Symposium                            | Benjamin Jowett            | Stephanus                 | Perseus (Burnet)            |
| Phaedrus                             | Benjamin Jowett            | Stephanus                 | Perseus (Burnet)            |
| Alcibiades I                         | Benjamin Jowett            | Stephanus                 | Perseus (Burnet)            |
| Protagoras                           | Benjamin Jowett            | Stephanus                 | Perseus (Burnet)            |
| Gorgias                              | Benjamin Jowett            | Stephanus                 | Perseus (Burnet)            |
| Meno                                 | Benjamin Jowett            | Stephanus                 | Perseus (Burnet)            |
| Republic                             | Benjamin Jowett            | Stephanus                 | Perseus (Burnet)            |
| Timaeus                              | Benjamin Jowett            | Stephanus                 | Perseus (Burnet)            |
| Laws                                 | Benjamin Jowett            | Stephanus                 | Perseus (Burnet)            |
| Seventh Letter                       | George Burges              | Stephanus                 | Perseus (Burnet)            |
| Metaphysics                          | W. D. Ross                 | Bekker                    | Perseus (Ross)              |
| Nicomachean Ethics                   | D. P. Chase                | Bekker                    | Perseus (Bywater)           |
| Politics                             | William Ellis              | Bekker                    | Perseus (Ross)              |
| Rhetoric                             | John Henry Freese          | Bekker                    | Perseus (Ross)              |
| Discourses (selection)               | George Long                | book.chapter              | Perseus (Schenkl)           |
| Letters of Epicurus                  | C. D. Yonge                | book.section              | Perseus (Hicks)             |
| Lives of the Philosophers            | C. D. Yonge                | book.section              | Perseus (Hicks)             |
| Enneads                              | Kenneth Sylvan Guthrie     | ennead.treatise.chapter   | First1KGreek (Volkmann)     |
| Enneads                              | Stephen MacKenna           | ennead.treatise.chapter   | First1KGreek (Volkmann)     |
| Outlines of Pyrrhonism               | Mary Mills Patrick         | book.section              | First1KGreek (Mutschmann)   |
| On the Nature of Things              | William Ellery Leonard     | book.lines                | Perseus                     |
| Letters to Lucilius                  | Richard M. Gummere         | letter.section            | Perseus (Gummere)           |
| On Anger                             | Aubrey Stewart             | book.chapter              | Latin Wikisource            |
| On Benefits                          | Aubrey Stewart             | book.chapter              | Perseus (Basore)            |
| On the Shortness of Life             | Aubrey Stewart             | chapter                   | Latin Wikisource (Basore)   |
| Consolation of Philosophy            | H. R. James                | book.prose or poem        | Perseus (Stewart, Rand)     |
| Sermon on the Mount                  | King James Version         | chapter:verse             | Perseus                     |
| Ecclesiastes                         | King James Version         | chapter:verse             | Sefaria                     |
| Job                                  | King James Version         | chapter:verse             | Sefaria                     |
| Proverbs                             | King James Version         | chapter:verse             | Sefaria                     |
| Psalms                               | King James Version         | chapter:verse             | Sefaria                     |
| Pirkei Avot                          | Joseph I. Gorfinkle        | chapter:saying            | Sefaria (Torat Emet)        |
| Emerson, Essays: First Series        | None, written in English   | essay para                | Project Gutenberg           |
| Emerson, Essays: Second Series       | None, written in English   | essay para                | Project Gutenberg           |
| Walden, Civil Disobedience           | None, written in English   | chapter para              | Project Gutenberg           |
| The Prophet                          | None, written in English   | chapter                   | Project Gutenberg           |
| Song of Myself                       | None, written in English   | section                   | Project Gutenberg           |
| Theory of Moral Sentiments           | None, written in English   | part.section.chapter.para | Project Gutenberg           |
| Varieties of Religious Experience    | None, written in English   | lecture.para              | Project Gutenberg           |
| Principles of Psychology             | None, written in English   | chapter.para              | Project Gutenberg           |
| Underhill, Mysticism                 | None, written in English   | part.chapter.para         | Internet Archive scan       |
| Essentials of Mysticism              | None, written in English   | essay para                | Project Gutenberg           |
| Process and Reality                  | None, written in English   | part.chapter.section      | Internet Archive scan       |
| Raja Yoga                            | None, written in English   | chapter.para or sutra     | Internet Archive scan       |
| Shakti and Shakta                    | None, written in English   | chapter.para              | Internet Archive scan       |
| The Book of Tea                      | None, written in English   | chapter.para              | Project Gutenberg           |
| Bushido                              | None, written in English   | chapter para              | Project Gutenberg           |
| Gospel of Buddha (Carus)             | None, written in English   | chapter.verse             | Project Gutenberg           |
| Initiation, Human and Solar          | None, written in English   | chapter.para              | Internet Archive scan       |
| Letters on Occult Meditation         | None, written in English   | letter.para               | Internet Archive scan       |
| Consciousness of the Atom            | None, written in English   | lecture.para              | Internet Archive scan       |
| Treatise on Cosmic Fire              | None, written in English   | section.para              | Internet Archive scan       |
| Light of the Soul                    | None, written in English   | book.sutra                | Internet Archive (loan)     |
| Soul and Its Mechanism               | None, written in English   | chapter.para              | HathiTrust scan             |
| Levin, Bioelectric Networks          | None, written in English   | section para              | Publisher (CC BY 4.0)       |
| Levin, Darwin’s Agential Materials   | None, written in English   | section para              | Publisher (CC BY 4.0)       |
| Clawson and Levin, Endless Forms 2.0 | None, written in English   | section para              | Publisher (CC BY 4.0)       |
| Levin, Ingressing Minds              | None, written in English   | section para              | Publisher (CC BY 4.0)       |
| IIT 4.0                              | None, written in English   | section para              | Publisher (CC BY 4.0)       |
| Claude’s Constitution                | None, written in English   | section para              | Anthropic (CC0 1.0)         |
| OpenAI Model Spec                    | None, written in English   | section                   | OpenAI (CC0 1.0)            |
| Montaigne, Essays                    | Charles Cotton             | book.essay.para           | Gutenberg (1595 text)       |
| La Rochefoucauld, Maxims             | Willis Bund and Friswell   | maxim                     | Gutenberg                   |
| Art of Worldly Wisdom                | Joseph Jacobs              | aphorism                  | Spanish Wikisource          |
| Praise of Folly                      | John Wilson                | para                      | Latin Wikisource            |
| Utopia                               | Gilbert Burnet             | book.para                 | Latin Wikisource (1518)     |
| The Prince                           | W. K. Marriott             | chapter.para              | Italian Wikisource          |
| Spinoza, Ethics                      | R. H. M. Elwes             | part and proposition      | Latin Wikisource            |
| Wisdom of Life                       | T. Bailey Saunders         | chapter.para              | Gutenberg                   |
| Counsels and Maxims                  | T. Bailey Saunders         | section.para              | Gutenberg                   |
| Beyond Good and Evil                 | Helen Zimmern              | section                   | Gutenberg                   |
| Thus Spake Zarathustra               | Thomas Common              | discourse.para            | Gutenberg                   |
| Kierkegaard, Selections              | Lee M. Hollander           | work and para             | SKS (CC0 1.0)               |
| Steiner, Theosophy                   | E. D. S.                   | chapter.para              | Internet Archive (1922)     |
| Steiner, Story of My Life            | Ed. Harry Collison         | chapter.para              | Internet Archive scan       |
| Sirach                               | King James Version         | KJV chapter:verse         | First1KGreek (Hart, 1909)   |
| Wisdom of Solomon                    | King James Version         | KJV chapter:verse         | eBible.org (Brenton)        |
| Guide for the Perplexed              | M. Friedländer             | part.chapter.para         | Sefaria (Munk, 1856)        |
| Augustine, Confessions               | E. B. Pusey                | book.section              | Latin Wikisource (Migne)    |
| Imitation of Christ                  | William Benham             | book.chapter.para         | Latin Wikisource            |
| Pascal, Pensées                      | W. F. Trotter              | fragment (Brunschvicg)    | French Wikisource           |
| Interior Castle                      | Benedictines of Stanbrook  | mansion.chapter.para      | Internet Archive scan       |
| Dark Night of the Soul               | David Lewis                | book.chapter.para         | Internet Archive scan       |
| Revelations of Divine Love           | Grace Warrack              | chapter.para              | EEBO-TCP (Cressy, 1670)     |
| Gospel of Thomas                     | Mark M. Mattison           | saying                    | Coptic Scriptorium          |
| Corpus Hermeticum and Asclepius      | G. R. S. Mead              | treatise.section          | Internet Archive scans      |
| The Emerald Tablet                   | Anonymous (1597)           | text and section          | Internet Archive (1541)     |
| Ptahhotep, Kagemni, Amenemhat        | Battiscombe Gunn           | section                   | TLA (AED-TEI)               |
| Instruction of Amenemope             | E. A. Wallis Budge         | column.line               | TLA (AED-TEI)               |
| Gilgamesh (Old Babylonian)           | Jastrow and Clay           | tablet and lines          | Project Gutenberg           |
| The Gathas                           | L. H. Mills                | Yasna chapter.stanza      | Internet Archive (1929)     |
| Hávamál                              | Henry Adams Bellows        | stanza                    | Bugge (1867)                |
| Hafez, Divan                         | Gertrude Bell              | poem (Ganjoor)            | Ganjoor                     |
| Saadi, Gulistan                      | James Ross                 | chapter.story             | Ganjoor                     |
| Khayyam, Rubaiyat                    | Edward FitzGerald          | quatrain (Ganjoor)        | Ganjoor                     |
| Alchemy of Happiness                 | Claud Field (abridged)     | part.section              | Ganjoor                     |
| Conference of the Birds              | Edward FitzGerald          | couplets                  | Ganjoor                     |
| Rumi, Masnavi                        | E. H. Whinfield (abridged) | book.couplets             | Ganjoor                     |
| Tagore, Gitanjali                    | Rabindranath Tagore        | poem                      | Bengali Wikisource          |

Every quotable passage has a reference and an original. Front matter, translators' notes, indexes and headings are kept but flagged `is_apparatus`.

The Great Learning, the Doctrine of the Mean and Mencius come from Zhu Xi's 《四書章句集注》, and follow his chapters as Legge does: the Great Learning counts from 0, the text of Confucius, then ten chapters of commentary, and Mencius is book, part and chapter (`1A.1`). The Wisdom Context Window gives these three with no numbers, each Chinese paragraph followed by Legge's translation of it. So each Chinese paragraph is matched to the chapter whose text it shares the most character pairs with, and the translation after it takes that chapter. The Chinese paragraphs are flagged `is_apparatus`, and a paragraph that runs over into the next chapter takes a range, such as `14-15`.

The three Giles translations have no numbers either, and no Chinese, so they are aligned by hand in `data/alignments/<work>.json`: in order, the opening words of the block where each unit starts, or `…` and words within a block, which then takes a range such as `10.6-7`. Chuang Tzŭ is a full translation and goes by chapter and Wikisource paragraph (`17.12`). The Book of Lieh Tzŭ is a selection, by book and paragraph of the Chinese (Giles's Book VII is the Chinese book 8, 說符, so it is `8.x`). The Sayings of Lao Tzŭ rearranges sayings by theme, each taking the 王弼本 chapter it comes from, so it shares the Legge Tao Te Ching's original and readings. Giles's notes, page numbers and section titles are flagged `is_apparatus`.

The Art of War keeps Giles's section numbers (`6.22`), and each section takes the Wikisource paragraph of its chapter it falls in, or a range of them (`6.6-7`); his bracketed notes are apparatus. Mei's Motse and Dubs's Hsüntze are scans with footnotes, page heads and margin summaries run into the text, aligned by hand like the Giles translations, by chapter (or book) and Wikisource paragraph: a footnote runs from the first one on a page to the next page head. Dubs translates 19 of the 32 books and the eulogy that ends book 32. Legge's Yi King is also a scan, whose notes are told from the text by their smaller type, which the OCR gives as longer lines. The Text goes by hexagram (`15`); the appendixes by Legge's numbering: the 彖 and 象 by hexagram (`App. I.15`, `App. II.15`), the 繫辭 by section and chapter (`App. III.1.5`), the 文言 by hexagram and chapter (`App. IV.1.2`), the 說卦 by chapter (`App. V.5`), the 序卦 by part (`App. VI.2`) and the 雜卦 whole (`App. VII`). The originals are the Wikisource pages of the hexagrams and of the 易傳.

Sujato's translations of the Core Suttas (SN 56.11, MN 10, MN 118, Snp 1.8, AN 3.65, DN 31), the Sutta Nipāta, the Udāna and the Itivuttaka are split on SuttaCentral's [bilara](https://github.com/suttacentral/bilara-data) segments, the same segments as the Pali root text. Each block is found, in order, in the run of segments it was made from, and takes that range as its reference (`ud1.1:2.1-2.13`) and the root text paragraphs it covers as its original. The suttas come from the SuttaCentral API (`bilarasuttas/<uid>/sujato`). Titles, chapter headings and colophons are flagged `is_apparatus`.

Plato's works go by Stephanus section (`514a`), and their Greek is Burnet's, split at the section milestones of the Perseus edition. Jowett's and Burges's translations give no Stephanus numbers, so each is aligned in `data/alignments/<work>.json`, like the Giles translations, on the section milestones of the Perseus English translation, which are those of the Greek. The anchors were found by matching the words the two English translations share, in order, and setting each speech of a dialogue on the speech it translates. A passage that runs over several sections takes a range (`514a-b`, `70d-71b`). Jowett's introductions, the persons and scene of each dialogue and book heads are flagged `is_apparatus`.

Aristotle's works go by Bekker column (`1094a`), and their Greek is Bywater's Ethics and Ross's Metaphysics, Politics and Rhetoric, split at the Bekker page milestones of the Perseus edition. The translations are aligned in `data/alignments/<work>.json` like Plato's, on the milestones of the Perseus English translation (Rackham, Tredennick, Freese); where Ellis prints a column in brackets (`[1256a]`) near where the alignment puts it, his mark wins. A passage over several columns takes a range (`1094a-b`, `1094b-1095a`). Ross's Metaphysics is a scan: its page heads and stray letters are flagged `is_apparatus`, and its footnotes, found by their marks and citations and by sharing no words with Tredennick's translation, are left out by `null` anchors. Diogenes Laertius and the letters of Epicurus go by book and section (`10.124`), aligned on Hicks's translation; the Outlines of Pyrrhonism the same way (`1.12`), on Bury's in First1KGreek, with Mutschmann's Greek from First1KGreek. Long's selection from the Discourses goes by chapter (`1.1`), the finest unit his translation shares with the Greek, and his Encheiridion by Encheiridion section (`Ench. 5`), his L covering the Greek 50 and 51. The Enneads go by ennead, treatise and chapter (`1.6.9`), with Volkmann's Greek from First1KGreek: Guthrie's chapter numbers are read where they agree with Volkmann's, and his treatises 3.5, 3.7, 3.9, 4.3, 6.1, 6.4 and 6.8, which divide some chapters otherwise, are mapped onto Volkmann's by hand; MacKenna's scan is aligned on Guthrie's chapters, and his own chapter numbers win where the OCR reads them a few paragraphs away at most. Burnet's Early Greek Philosophy is left out: it is mostly Burnet's own account, and its fragments have no open Greek edition to take them from.

The Latin works go by the numbers their translations print: Seneca's letters by section (`47.1`, `1.2-3`), his On Benefits, On Anger and On the Shortness of Life by chapter (`3.17`, `7`), and Boethius by prose chapter or poem (`2.P4`, `2.M5`). Leonard's Lucretius has no numbers, so it is aligned in `data/alignments/on-the-nature-of-things.json` on the cards of the Perseus edition, runs of lines (`3.830-869`); where he follows an editor who moves lines, a passage takes a wider range, or two (`1.136-145, 1.50-61`). Editors' deletions are in [ ] and their additions in ⟨ ⟩. The Latin of Perseus's Letters, On Benefits and Boethius is a scan with misreadings (_eum_ for _cum_, _aha_ for _alia_), corrected in `data/corrections/<work>.json`: per unit, the words as printed there and as they should read, each of which must be found exactly once or the import fails. Most were confirmed on another scan of the same edition and on an independent text; some misreadings may remain. `check_quote` reads v as u, j as i, æ as ae, œ as oe and ß as ss, so either spelling of a quote is found.

Ecclesiastes, Job, Proverbs and Psalms go by KJV chapter and verse, and their Hebrew is Sefaria's Miqra according to the Masorah. Where the KJV numbers verses differently, each verse takes the Hebrew one it translates: the Hebrew counts most psalm titles as a verse, or two, which the KJV leaves unnumbered and the Wisdom Context Window leaves out, Ecclesiastes 5:1 is the Hebrew 4:17, and Job 41:1-8 the Hebrew 40:25-32. Pirkei Avot keeps Gorfinkle's saying numbers (`2:5`), which follow Taylor's, and each saying takes the mishnayot of Sefaria's Torat Emet edition it falls in (`2:4`), or a range of them (`5:8-9`). His notes, and the sayings recited before and after each chapter (“All Israel have a portion…”, “Rabbi Chanania…”), are flagged `is_apparatus`.

The works written in English are their own originals, so their text comes from the Wisdom Context Window, is stored as `en`, and is never repeated as a translation; the table names the edition it was made from, which `originals.source_url` links to. They go by the author's own divisions, and within one by paragraph, counted from its start (`Self-Reliance 7`, `Economy 11`, `2.9.7`); a quotation set apart, or a paragraph a page break cuts in two, goes with the paragraph it belongs to. The Prophet, Song of Myself, Process and Reality and the Model Spec take a whole chapter or section (`On Children`, `6`, `5.1.4`). The sutras in Raja Yoga go by number (`Sutra 1.33`), those in The Light of the Soul by book and number (`1.33`), each with Bailey's commentary, and lectures James gave as one go together (`6-7.41`). The Gospel of Buddha goes by chapter and the verses it prints (`1.3`), and A Treatise on Cosmic Fire by part, division and section (`1A.3`, `2D.II.4`), with its postulates, stanzas and introductory questions apart (`Stanza 1.1`, `Question 1.3`). An author's own foreword or preface can be quoted in the Bailey works and The Gospel of Buddha (`Foreword 2`, `Preface 3`). How each work is divided is in `src/corpus/divisions.ts`, or, for the five whose headings the text doesn't mark, in `data/divisions/<work>.json`. Front matter, contents, headings, notes, captions, page heads, bibliographies and chapters by other hands are flagged `is_apparatus`, as are the tables and scan debris of A Treatise on Cosmic Fire listed in `data/apparatus/`. Words broken at line ends are joined, and misreadings are corrected by passage in `data/corrections/<work>.json`; in the scans, some may remain. The Wisdom Context Window has the three Bailey books of 1922 in a later printing, with British spellings and small changes of wording from the edition the table names. The Gospel of Buddha is Paul Carus's own compilation of 1894, drawn from Buddhist sources and partly written by him, not a canonical text. The works from before 1931 are in the public domain in the USA; the licence of each is in `originals.license`.

The modern European works are read beside one open edition of each original, in its own spelling: La Rochefoucauld, Schopenhauer, Nietzsche and Montaigne (the 1595 text, edited by Michaud) from Project Gutenberg, Gracián, Machiavelli, Spinoza, More (Froben, 1518) and Erasmus from Wikisource, Kierkegaard from [Søren Kierkegaards Skrifter](https://github.com/kb-dk/SKS_tei), and Steiner from scans on the Internet Archive, whose text is kept in `data/originals/`. `src/corpus/originals/editions.ts` names each one and its licence. `data/divisions/<work>.json` lists, in order, the opening words of each unit in the original, and `data/alignments/<work>.json` those of the same unit in the translation; `null` leaves a stretch out. Both must be found, in order, or the import fails. Misreadings are corrected in `data/corrections/<work>.json`, for the translation by block and for the original by unit; some may remain.

They go by the author's own numbers where there are any: maxims (`321`, `supplement 12`, `reflections 1.3`), Gracián's aphorisms (`1` to `300`), Nietzsche's sections (`65a`, `from the heights 3`) and Spinoza's propositions, with d for a proof, c a corollary and s a scholium, def a definition, ax an axiom and da a definition of the emotions (`1p16`, `1p11d2`, `2p9cd`, `1def1`, `3da1`), and a number for the paragraph of a long one (`1p15s.4`). The others go by paragraph of the translation, counted within the author's division: Montaigne by book, essay and paragraph (`1.30.12`, in the order of Cotton's edition), Zarathustra by discourse, with its section if it has some (`prologue.3.5`, `41.2`, `56.12.3`), The Prince and the two pieces printed with it (`1.2`, `description.3`, `castruccio.12`), Utopia (`1.3`, `2.6.4`), the Praise of Folly (`dedication`, `1` to `120`), The Wisdom of Life (`1.3`, and `4.1.5` in the sections of chapter 4), Counsels and Maxims by Schopenhauer's section (`5.2`, `ages of life.5`), Kierkegaard by work (`fear and trembling.12`, `the present moment 2,5.3` for number, article and paragraph) and Steiner by chapter (`7.33`). Translation paragraphs that the original doesn't divide there count as one.

What a translation leaves out is left out of its original too, such as the passages Hollander cuts from Kierkegaard. What has no original in the edition is flagged `is_apparatus`, such as 31 of La Rochefoucauld's suppressed maxims. Theosophy was translated from the third edition, and the German is the last one, which Steiner revised: his longer additions are left out, but small differences remain. The German of The Story of My Life was read from the scan by OCR and corrected against two other readings of it.

Sirach and the Wisdom of Solomon go by KJV chapter and verse. Sirach's Greek is Hart's edition of codex 248, which has the additional verses the KJV translates; its chapters 30 to 36 stand in the order of the Greek manuscripts, and its verses divide some sentences elsewhere, so `src/corpus/originals/sirach.ts` maps each KJV verse to the Greek ones it falls in. The KJV's Sirach 1:7 has no Greek there and is flagged `is_apparatus`. The Wisdom of Solomon is Brenton's Septuagint, mapped the same way in `src/corpus/originals/index.ts`.

The Guide for the Perplexed is read beside Maimonides' own Judeo-Arabic, in Munk's edition, and goes by part, chapter and Sefaria paragraph (`1.10.2-3`, `1 Introduction 9`). The Christian contemplatives go by the numbers their editions print, or else by paragraph: the Confessions by book and section (`10.59`), the Imitation of Christ by book, chapter and paragraph (`1.10.1`), and the Pensées by Brunschvicg's numbers, with the paragraph of a long one (`72.3`), so that Trotter's 514 and those after it take the number after his. The Interior Castle goes by mansion, chapter and paragraph (`3.1.8`, `Prologue 1`, `Epilogue 1`), the Dark Night by book, chapter and paragraph (`1.9.3`), with its `Argument` and its poem (`Stanza 1` to `Stanza 8`), and the Revelations by chapter and paragraph (`64.1`). Their divisions, alignments and corrections are in `data/`, like those of the modern European works.

The Spanish of the Interior Castle (Navarro Tomás's edition) and of the Dark Night (Gerardo's critical edition of 1912) is a comparison of several scans of the same edition, kept in `data/originals/` without the editors' notes; some misreadings may remain. The Revelations are read beside Cressy's printing of 1670, from the Paris manuscript, labelled Middle English though its spelling is of its own century; its long s is printed as s and its marginal glosses are left out. Three fragments of the Pensées (16, 603 and 854) have no text on French Wikisource and are flagged `is_apparatus`.

The Vedic, Vedanta, Yoga and Tantra works go by the numbers of their Sanskrit: `Katha 2.1`, `10.129.6`, `1.33`, `2.2.29`. Most originals are [GRETIL](https://gretil.sub.uni-goettingen.de)'s texts, in transliteration (CC BY-NC-SA 4.0). GRETIL lacks three of them: the Kena Upanishad and Ramanuja's Śrībhāṣya come from Sanskrit Wikisource (CC BY-SA 4.0), and the Mahanirvana Tantra from there too, where it is the Muktabodha library's text (CC BY-NC 4.0). So a public server that serves these works must stay non-commercial. Where a translation numbers the verses differently, the reference is the Sanskrit's.

A passage of the Vedanta-Sutras takes the sutra it comments on, with its whole Sanskrit commentary. Ramanuja's long first sutra is divided into 42 sections (`1.1.1 §3`), numbered here after the headings of Thibaut's translation, and what is missing from the source is his text of sutras 1.4.29 and 2.2.3-9, whose commentary is there. Shankara's introduction has no Sanskrit in GRETIL and is flagged `is_apparatus`. Of The Serpent Power, only the verses of the Ṣaṭcakranirūpaṇa (`1` to `55`, with `0` for the opening verse and `31a` for a verse the edition prints apart, from another commentator) and of the Pādukāpañcaka (`P1` to `P7`) are quotable; verses 3, 5, 12, 31 and 55 are missing from the Wisdom Context Window's text, and Avalon's introduction, the commentary and the notes are flagged `is_apparatus`. Their Sanskrit was read from page images of the 1924 edition and is kept in `data/originals/serpent-power.txt`. Rig Veda 10.34 is left out because its translation was rewritten by Wikisource's editors.

Five of these translations are scans (the Ashtavakra Gita, Vivekachudamani, Crest Jewel, The Serpent Power and Shankara's Vedanta-Sutras), corrected in `data/corrections/<work>.json` against a second reading of the same book. Few corrections were checked against page images, so some misreadings remain.

The Mahayana and Tibetan works are each read beside the text their translation was made from, or the nearest open one. The Diamond Sutra has Kumārajīva's Chinese, from [CBETA](https://www.cbeta.org) (T235, CC BY-NC-SA 4.0), and goes by its 32 chapters (`13`, and `3-4` where Gemmell joins two). The Heart Sutra, the Lotus Sutra and the Bodhicaryavatara have GRETIL's Sanskrit (CC BY-NC-SA 4.0). The Lotus Sutra goes by the verses of Vaidya's edition (`2.99`), which Kern numbers differently in places, and by its prose paragraphs, counted here within each chapter (`3 §19`). Kern worked from manuscripts, so his wording, and above all the spells of chapter 21, can differ from Vaidya's. Barnett's Path of Light abridges the Bodhicaryavatara, leaving out most of chapter 9 and all of chapter 10; the 27 verses of his appendix are `Karika 1` to `Karika 27`.

The Tibetan Book of the Dead and the life of Milarepa were translated from texts of which no open transcription was found. Their Tibetan is that of the same works on [Tibetan Wikipedia](https://bo.wikipedia.org) (CC BY-SA 4.0), at pinned revisions; it doesn't name its edition, and it differs from the translation in places. Their sections are numbered here, within each book (`1.35`, `Root 5`) or within Evans-Wentz's chapters (`4.2`, `Introduction 1`, `Colophon 2`), and a section of Milarepa can run over several paragraphs. Evans-Wentz's introductions, headings and notes are flagged `is_apparatus`, as are the prayers whose Tibetan was not found. The Lotus Sutra, the Bodhicaryavatara and these two are scans, corrected in `data/corrections/<work>.json` mostly by comparison with other scans of the same book; few corrections were checked against page images, so some misreadings remain.

The Gateless Gate was written in Chinese by Wumen Huikai, and is read beside the Taishō text from CBETA (T2005, CC BY-NC-SA 4.0). It goes by case (`7`), with Wumen's comment and verse, and `49` for the one Amban added. Senzaki and Reps translate freely, so a case and its Chinese match as a whole, not line for line.

The Essays in Idleness go by the section numbers of the edition on [Japanese Wikisource](https://ja.wikisource.org) (CC BY-SA 4.0), at a pinned revision, and the preface is part of `1`. Sansom leaves out sections 16, 34, 91, 118, 124, 144, 218-220 and 222-224, and the openings of 112 and 129. His numbers differ in 16-18 and in two paragraphs, and the reference is the Japanese edition's. His translation is a scan, corrected in `data/corrections/essays-in-idleness.json` from three readings of the same book and a fourth made from its page images; about 52 of its some 133 pages of text were then checked by eye, so some misreadings may remain. His notes are flagged `is_apparatus`.

An Account of My Hut is read beside [Aozora Bunko](https://www.aozora.gr.jp)'s text (public domain), which has 16 sections; the paragraphs in each (`9.2`) are Keene's, numbered here. He doesn't name the text he used, and it differs from this one in a few places. Neither work has a Japanese transcription, because these editions give readings for only some of the words.

The Gospel of Thomas goes by saying (`22`, `Prologue`). Its Coptic is [Coptic Scriptorium](https://copticscriptorium.org)'s edition of Nag Hammadi Codex II (CC BY 4.0), at a pinned commit, with its marks for damaged letters. Mattison translates the same manuscript, and has put his translation in the public domain.

The Corpus Hermeticum goes by treatise and section (`1.6`, `13.4`; `17` has none), and the Asclepius by its 41 chapters (`Asclepius 24`). Each part has the text Mead says he translates: Parthey's Greek (1854) for treatises 2 to 12 and 14, Reitzenstein's (1904) for 1, 13 and 16 to 18, and Hildebrand's Latin for the Asclepius, here in his edition of 1843, where Mead cites the one of 1842. So an original can have its own language in `originals.language`. Sections begin where Mead begins them, and he sometimes translates words his editor doesn't print, as in 13.21. All four books are scans. Mead's English was compared word for word with another transcription of it. The originals are kept in `data/originals/`: Reitzenstein's 32 pages were read in full against their images, but only part of Parthey's and Hildebrand's, so some misreadings may remain. Mead's commentary and notes are flagged `is_apparatus`.

The Emerald Tablet (`Tablet`) comes with the commentary of Hortulanus (`Commentary 1` to `13`, `Prayer`, `Preface`), in the English of _The Mirror of Alchimy_ (1597). Its Latin was read from the page images of _De alchemia_ (Nuremberg, 1541), with the abbreviations written out.

The Egyptian instructions are read in transliteration, from the [Thesaurus Linguae Aegyptiae](https://thesaurus-linguae-aegyptiae.de)'s texts as published in [AED-TEI](https://github.com/simondschweitzer/aed-tei) (CC BY-SA 4.0), at a pinned commit. Its marks are kept: `[ ]` restored, `( )` left out by custom, `〈 〉` left out by mistake, `{ }` superfluous, `⸢ ⸣` damaged, `/` between two readings. Gunn's book holds three texts, by his sections (`Ptahhotep 1`, `Kagemni 3`, `Amenemhat 7`); he leaves out section 32 of Ptahhotep. Amenemope goes by column and line of the papyrus (`9.7-8`), which Budge numbers one by one. His reading of 1924 often differs from modern ones.

The Old Babylonian Gilgamesh goes by tablet and lines (`Yale 142-147`), beside the Akkadian that Jastrow and Clay print in the same book. The brackets and question marks are theirs, and determinatives are in braces. Their introduction, notes and commentary are flagged `is_apparatus`.

The Gathas go by chapter and stanza of the Yasna (`Yasna 29.1`). The Avestan is Maria Wilkins Smith's edition of 1929, transcribed from its page images and checked against another edition. Mills translated an older text in 1887, so the two differ in places, and much of what he puts in parentheses is his own. His summaries and notes are flagged `is_apparatus`.

The Hávamál goes by Bellows's stanzas, beside Sophus Bugge's Old Norse of 1867.

The Persian works are read beside [Ganjoor](https://ganjoor.net)'s text, from a pinned commit of [ganjoor-data](https://github.com/ganjoor/ganjoor-data), without the vowel marks its readers add. Ganjoor's licence is CC BY-NC-SA 4.0, stored with each original, so a public server that serves these works must stay non-commercial. `data/divisions/<work>.json` gives each unit's path on Ganjoor, and `data/alignments/<work>.json` where it starts in the translation. Hafez goes by Ganjoor's numbers (`ghazal 134`, `attributed 86`), the Gulistan by chapter and story (`3.18`), the Alchemy of Happiness by part and section (`3.5`, `Rukn 4.71`, `Preface 2`), and the Masnavi by book and couplets (`1.1-34`). The Rubaiyat, in the first and fifth editions, goes by the quatrains Heron-Allen's study of 1899 names as FitzGerald's sources (`121`, `Hedayat 1.13`), a list when there are several (`19, 18`).

These translations are free, so a passage and its original match in sense, not line for line. Field gives extracts, so each paragraph takes the whole section it is drawn from. FitzGerald's Bird Parliament condenses and rearranges Attar: each stretch takes the section it renders, by couplets counted over Ganjoor's whole text (`4205-4262`), and the numbers jump back and forth. The Wisdom Context Window sets both long poems a line or so per passage. What has no identifiable source on Ganjoor is flagged `is_apparatus`, such as 48 of the 176 quatrains of the Rubaiyat and a few lines of the two long poems, as are Whinfield's prose summaries, headings and notes.

Tagore put his own Bengali poems into English prose, choosing from several books. The Gitanjali keeps the numbers of the English book (`35`), and each poem takes the Bengali one it renders, from scan pages that Bengali Wikisource has proofread (CC BY-SA 4.0); the title of its page names the Bengali book. Poems 31, 47, 48, 78, 80 and 102 have no proofread Bengali text there and are flagged `is_apparatus`.

### Transcriptions

`read_passages` gives each original a transcription under it, so a reader who doesn't know the script can say it aloud. It is labelled as a pronunciation aid, never as the source. The import computes it into `originals.transcription`.

| Language                                    | Scheme                                                                                           |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Classical Chinese (`lzh`)                   | Hanyu Pinyin with tone marks, using classical readings                                           |
| Ancient Greek (`grc`)                       | Romanization with accents and breathings: ē and ō for η and ω, h for the rough breathing, ῳ → ōi |
| Coptic (`cop`)                              | ALA-LC romanization, keeping only the diaeresis                                                  |
| Ancient Hebrew (`hbo`)                      | SBL general-purpose style, read from the points: v, kh, f for spirants, dagesh forte doubled     |
| Sanskrit (`san`)                            | IAST                                                                                             |
| Pali (`pli`)                                | None, already in Latin script                                                                    |
| Latin (`lat`)                               | None                                                                                             |
| Persian (`fa`) and Bengali (`bn`)           | None                                                                                             |
| French, Spanish, Italian, German and Danish | None                                                                                             |
| Middle English (`enm`)                      | None                                                                                             |
| Judeo-Arabic (`jrb`)                        | None, in Hebrew script without vowel points                                                      |
| Tibetan (`bod`)                             | None                                                                                             |
| Classical Japanese (`ja`)                   | None, since the editions give only some readings                                                 |

Pinyin libraries guess polyphones from modern usage, which is often wrong for classical texts: 不亦說乎 is _bù yì yuè hū_, not _shuō_. So every occurrence of a polyphone whose classical reading depends on its sense (說, 樂, 為, 好, 惡, 知, 行, 長, 見, 食…) takes its reading from `data/pinyin/<work>.json`, keyed by reference and character position. The import fails and lists every occurrence that has no reviewed reading.

```sh
pnpm readings:draft [work…]
```

This drafts the Analects, Laozi and Zhuangzi readings files from 《經典釋文》 (論語音義 and 老子音義, 四部叢刊本 on Chinese Wikisource). Each headword is aligned on the text, and each note is resolved to a 廣韻 sound class through [ytenx](https://github.com/BYVoid/ytenx): 「音X」 is X's class, and 「AB反」 is A's initial with B's rhyme. The script then picks the pinyin reading that is the regular Mandarin outcome of that class. A note marked 下同 carries its reading to later occurrences in the same book. An occurrence with no note takes the usual reading (如字), since 釋文 notes only departures from it. For the Analects, each reading is cross-checked against 朱熹《論語集注》. The Great Learning, the Doctrine of the Mean and Mencius take their readings from 集注 alone, since 釋文 has no 音義 for Mencius: each phonetic note (「去聲」, 「音X」, 「AB反」) is placed in the passage it follows and read the same way, and a note it allows two readings for goes to review. The Zhuangzi takes its readings from 莊子音義 (卷二十六 to 二十八 of the same edition). Its 下同 only carries a reading on to the phrase the note names (「下爲是皆同」) or to its headword, since a 下同 there runs through long chapters over other senses of the same character. The Liezi takes its readings from 殷敬順's 釋文, printed inline with 張湛's notes in the 四庫全書 edition: the two editions are aligned character by character, a note opening with a reading is placed on the words before it, and its 下同 stops with its paragraph, since Giles translates only some of them. The I Ching takes its readings from 周易音義 (卷二, 四部叢刊本), which reads 王弼's arrangement, where each line's 象 follows the line: each hexagram's text is set out in that order before the headwords are aligned on it. The Art of War, Mozi and Xunzi have no 音義 in this pipeline: every occurrence takes the usual reading, reviewed by hand for the Art of War and for senses that context settles in Mozi and Xunzi (惡乎 wū, 所惡 wù, 王天下 wàng).

Each entry records its source and the original note, e.g. `"note": "音恱注同"`, and `check` when 集注 agrees. Entries where the sources disagree, or where a note couldn't be resolved, carry a `todo` saying why. The import refuses them until they are reviewed.

The script also lists the notes it skips: a note on a character missing from the polyphone list, whose reading differs from pinyin-pro's. Add such a character to `POLYPHONES` in `src/corpus/transcription/pinyin.ts`, with its usual reading in `RUZI` in `src/corpus/transcription/shiwen.ts`, and run the script again.

To fix or add a reading, edit the entry: set `pinyin`, remove `todo`, add `"reviewed": "<your name>"`, and give your reasoning in `note`. `pnpm readings:draft` keeps reviewed entries when it runs again.

```sh
pnpm corpus:index
```

This writes search keywords for each quotable passage, rebuilds the keyword index and embeds the passages, using `MISTRAL_API_KEY`. Results are cached by passage text in `index.db`, in `CORPUS_CACHE`, as each batch arrives: a stopped run resumes where it left off, and running it again after an import only pays for new or changed passages. Requests are paced by the per-minute limit Mistral reports for the account, so the plan decides how long a full run takes. Indexing the full corpus takes about 1.5 GB of memory.

## Tools

| Tool              | Input            | Returns                                                                                                   |
| ----------------- | ---------------- | --------------------------------------------------------------------------------------------------------- |
| `search_passages` | `query`          | Up to 20 hits (id, author, work, reference, snippet), at most 3 per work                                  |
| `read_passages`   | `ids` (max 10)   | Each reference unit once: the original to quote, its source, and the translation as an aid, if it has one |
| `check_quote`     | `quote`, `work`? | The exact match (id, work, reference), or the closest candidates                                          |
| `list_concepts`   | `filter`?        | Concepts (id, name, original term, gloss, tradition, school), optionally filtered                         |
| `get_concept`     | `id`             | Summary, key passages with their passage ids, and parallels, tensions and related concepts                |

Search is hybrid: an FTS5 keyword index over passage text and keywords, and a vector index over Mistral embeddings, merged with reciprocal rank fusion. When too few passages contain every term, keyword search adds passages that contain any of them, ignoring common English stop words. If the embedding call fails or takes more than 5 seconds, search returns keyword results only and says so. `read_passages` stops at about 6,000 words. A work written in English is returned once, as its own original. `check_quote` compares quotes with whitespace and punctuation removed but diacritics kept, through the trigram index on originals and the keyword index on translations. A quote that isn't exact is scored by the share of its trigrams found close together, within twice its length, and a work written in English is matched once per reference unit. `list_concepts` matches its filter against a concept's id, name, gloss, tradition, school and domains. `get_concept` resolves a key passage to a passage id when its work is in the corpus, and lists the others by work as context only, with a 40-word snippet of each. The server sends its quoting rules to the client as MCP `instructions`.

## Endpoints

- `POST /mcp`: MCP over Streamable HTTP
- `GET /health`: liveness check
- `GET /docs`: Swagger UI, outside production

## Testing from Claude Code

`.mcp.json` registers the local server with Claude Code as `wisdom`. Start it with `pnpm start`, approve it in `/mcp`, then ask a question:

```text
/wisdom How to improve global cooperation?
```

The `wisdom` skill first restates the question as the human situation underneath it, then answers with `search_passages` and `read_passages` only, quoting the originals with their references and its own translations. It may run one web search to understand an unfamiliar term, never as answer content. Ask follow-up questions in the same window. The whole conversation, with the reframed question, every tool call, the ids read and the number of calls per turn, is written to `test/output/<NNNNN>-<mon>-<dd>-<question-slug>.md`, numbered from `00001`, which is git-ignored.

## Evaluation

```sh
pnpm eval
```

This runs `search_passages` on each situation in `test/eval/situations.json` and reports Recall@10: the share of the passages judged relevant that appear in the first 10 hits, per situation and on average. It needs a built corpus and `MISTRAL_API_KEY`, so it is not part of CI. Run it before each launch; the target is 0.7.

The set has 183 situations written as a person would ask them, each with 3 to 6 passages judged relevant by hand, at most 3 per work since search returns at most 3 hits per work. A hit counts only if it is the same passage, not another passage of the same reference.

| Date       | Recall@10 | Situations |
| ---------- | --------- | ---------- |
| 2026-10-10 | 0.184     | 44         |
| 2026-10-17 | 0.184     | 51         |

## Compatibility

Any MCP client that speaks Streamable HTTP can use the server. Local clients such as Cursor, VS Code, Zed, Gemini CLI or Codex CLI connect to `http://localhost:3000/mcp` directly. Web apps such as Claude, ChatGPT, Le Chat, Perplexity, Gemini and Grok, and LLM APIs, need a public HTTPS URL. See [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) for plans, setup per service, and how to expose the server.

## Scripts

| Script                | What it does                     |
| --------------------- | -------------------------------- |
| `pnpm build`          | Compile to `dist/`               |
| `pnpm start`          | Run the compiled server          |
| `pnpm corpus:import`  | Import the pilot corpus          |
| `pnpm corpus:diff`    | Compare the corpus with the site |
| `pnpm corpus:index`   | Build the search indexes         |
| `pnpm readings:draft` | Draft the pinyin readings files  |
| `pnpm eval`           | Measure search Recall@10         |
| `pnpm test`           | Build, then run the tests        |
| `pnpm lint`           | ESLint                           |
| `pnpm format:check`   | Prettier check                   |
| `pnpm typecheck`      | TypeScript without emitting      |

## Privacy

Every tool call is logged to the `usage` table in the server's SQLite database:

- the time and the tool called
- the query: the search query, the quote checked, the concept filter or concept id
- the passage ids returned or read, and the number of hits
- the duration, whether search fell back to keywords only, and the embedding tokens billed by Mistral

No IP address, client name or session id is stored. After 30 days, a job that runs daily replaces each query with its SHA-256 hash and keeps the other fields. The log is used to improve search: to review retrieval quality and how many calls it takes to answer a question.

## Credits

- [Kevin Owocki](https://github.com/owocki), for the [Wisdom Context Window](https://wisdom.owocki.com/): the corpus of texts, summaries and concept graph this server searches.
- [Chinese](https://zh.wikisource.org/), [Latin](https://la.wikisource.org/), [Italian](https://it.wikisource.org/), [French](https://fr.wikisource.org/) and [Spanish Wikisource](https://es.wikisource.org/), [Project Gutenberg](https://www.gutenberg.org/), the [Internet Archive](https://archive.org/), [Søren Kierkegaards Skrifter](https://github.com/kb-dk/SKS_tei), [Perseus Digital Library](https://www.perseus.tufts.edu/), [SuttaCentral](https://suttacentral.net/), [Sefaria](https://www.sefaria.org/), [eBible.org](https://ebible.org/), [EEBO-TCP](https://textcreationpartnership.org/), the [gita/gita](https://github.com/gita/gita) dataset, [GRETIL](https://gretil.sub.uni-goettingen.de), [CBETA](https://www.cbeta.org), [Tibetan Wikipedia](https://bo.wikipedia.org), [Coptic Scriptorium](https://copticscriptorium.org) (the Gospel of Thomas, edited by Paul Dilley), the [Thesaurus Linguae Aegyptiae](https://thesaurus-linguae-aegyptiae.de) and [AED-TEI](https://github.com/simondschweitzer/aed-tei) by Simon D. Schweitzer, [etext.old.no](http://etext.old.no/Bugge/) (Bugge's Hávamál), [Japanese Wikisource](https://ja.wikisource.org/) and [Aozora Bunko](https://www.aozora.gr.jp/) (Hōjōki, entered by 岡島昭浩 and proofread by 小林繁雄), for the original-language texts.
- 陸德明《經典釋文》, 朱熹《四書章句集注》 and 殷敬順's 列子釋文 (四庫全書本), as transcribed on Chinese Wikisource, and [ytenx](https://github.com/BYVoid/ytenx) by BYVoid, for the 廣韻 sound classes behind the pinyin readings.
- [pinyin-pro](https://github.com/zh-lx/pinyin-pro), for the base pinyin.
- [sqlite-vec](https://github.com/asg017/sqlite-vec) by Alex Garcia, for vector search inside SQLite.
- The [Model Context Protocol](https://modelcontextprotocol.io) TypeScript SDK.

## License

GPL-3.0

## Contact

**Julien Béranger** ([GitHub](https://github.com/julienbrg))

- Element: [@julienbrg:matrix.org](https://matrix.to/#/@julienbrg:matrix.org)
- Farcaster: [julien-](https://warpcast.com/julien-)
- Telegram: [@julienbrg](https://t.me/julienbrg)
