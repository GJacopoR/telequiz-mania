import { CURIOSITY, GAMES, GUESS_MAX, LETTERE_SHOWN_SHARE, LINK_TYPES, MATCH_FORMATS, MATCH_LENGTHS } from '@telequiz/shared';
import { normalizeGuess } from '../src/normalize';

export interface ContentFile {
  name: string;
  data: unknown;
}

type Item = Record<string, any>;

const COMMON_FIELDS = ['id', 'source', 'reviewed'];
const QUESTION_FIELDS = [...COMMON_FIELDS, 'text', 'options', 'correctIndex', 'difficulty', 'theme', 'fact', 'curiosita'];
const CHAIN_FIELDS = [...COMMON_FIELDS, 'words', 'links', 'accept'];
const THREAD_FIELDS = [...COMMON_FIELDS, 'word', 'clues', 'accept', 'topic', 'difficulty'];
const CLUE_FIELDS = ['word', 'type', 'text', 'field'];
const PHRASE_FIELDS = [...COMMON_FIELDS, 'label', 'text', 'accept', 'difficulty'];

// Questions adapted from texts under this license live apart, with its notice.
export const SHARE_ALIKE = 'cc-by-sa/';

// Longer texts do not fit on a small phone.
export const MAX_QUESTION = 100;
export const MAX_OPTION = 30;
export const MAX_CURIOSITY = 140;

// What the board of Lettera dopo lettera has room for. Two characters less than a guess can have, for a typing mistake.
export const MAX_PHRASE = GUESS_MAX - 2;
export const MAX_PHRASE_WORD = 13;
const MIN_PHRASE_LETTERS = 9;

// At most one Curiosità question in five can be hard.
const MAX_HARD_CURIOSITIES = 0.2;

// Words a family game does without: graphic death, violence, illness. A safety net: choosing the facts is what counts.
const UNSUITABLE = /cadaver|sangu|uccis|ammazz|suicid|tortur|decapit|impicc|smembr|amput|autopsi|tumor|cancro|malatti|epidemi|infezion|stupr|mummi/i;

const SOURCE_HOSTS = ['it.wikipedia.org', 'en.wikipedia.org', 'www.wikidata.org', 'opentdb.com', 'github.com'];

// Enough for the longest match, or for two of them where a repeat would spoil the game.
const MIN_QUESTIONS = Math.max(...MATCH_LENGTHS.quiz);
const MIN_CHAINS = 2 * Math.max(...MATCH_LENGTHS.catena);
const MIN_THREADS = 2 * Math.max(...MATCH_LENGTHS.filo);
const MIN_PHRASES = 2 * Math.max(...MATCH_LENGTHS.lettere);

// The mix asked for Il Filo Comune: few threads about cooking, few hard ones.
const COOKING = 'cucina';
const MAX_COOKING_THREADS = 0.3;
const MAX_HARD_THREADS = 0.2;

export const slug = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const isObject = (value: unknown): value is Item => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value !== '' && value.trim() === value;
const areTexts = (value: unknown, length: number): value is string[] =>
  Array.isArray(value) && value.length === length && value.every(isText);
const hasRepeats = (texts: string[]) => new Set(texts).size < texts.length;

// Like normalizeGuess, but numbers count: 1946 and 1918 are different answers.
const simplify = (text: string) => text.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');

export function isSource(value: unknown) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && SOURCE_HOSTS.includes(url.hostname) && url.pathname.length > 1;
  } catch {
    return false;
  }
}

// The Italian Wikipedia article a link points to, if it does.
export function pageOf(url: string) {
  const { hostname, pathname } = new URL(url);
  const language = /^(it|en)\.wikipedia\.org$/.exec(hostname)?.[1];
  return language && pathname.startsWith('/wiki/') ? { language, article: decodeURIComponent(pathname.slice(6)).replaceAll('_', ' ') } : null;
}

export function articleOf(url: string) {
  const page = pageOf(url);
  return page?.language === 'it' ? page.article : null;
}

export const sourceFile = ({ language, article }: { language: string; article: string }) => `${language === 'it' ? '' : `${language}-`}${slug(article)}.json`;

function checkCommon(item: Item, fields: string[]): string[] {
  const errors = Object.keys(item)
    .filter((key) => !fields.includes(key))
    .map((key) => `campo sconosciuto "${key}"`);
  if (!isText(item.id) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(item.id)) errors.push('id mancante o con caratteri non ammessi');
  if (typeof item.reviewed !== 'boolean') errors.push('reviewed deve essere true o false');
  return errors;
}

export function checkQuestion(item: Item): string[] {
  const { text, options, correctIndex, difficulty, source, theme, fact, curiosita } = item;
  const errors = checkCommon(item, QUESTION_FIELDS);
  if (!isSource(source)) errors.push(`source deve essere un link https a ${SOURCE_HOSTS.join(', ')}`);
  if (!isText(text) || !text.endsWith('?')) errors.push('la domanda deve finire con "?", senza spazi ai lati');
  else if (text.length > MAX_QUESTION) errors.push(`la domanda supera ${MAX_QUESTION} caratteri`);
  if (!areTexts(options, 4)) errors.push('servono quattro risposte non vuote, senza spazi ai lati');
  else if (hasRepeats(options.map(simplify))) errors.push('risposte ripetute');
  else if (options.some((o) => o.length > MAX_OPTION)) errors.push(`una risposta supera ${MAX_OPTION} caratteri`);
  if (![0, 1, 2, 3].includes(correctIndex)) errors.push('correctIndex deve essere da 0 a 3');
  if (![1, 2, 3].includes(difficulty)) errors.push('difficulty deve essere 1, 2 o 3');
  if (theme !== undefined && (!isText(theme) || theme !== slug(theme))) errors.push('theme deve essere in minuscolo, senza spazi');
  if (fact !== undefined && (!/^P\d+$/.test(fact) || !isSource(source) || !articleOf(source))) {
    errors.push('fact deve essere una proprietà Wikidata (P36…) e source una voce di Wikipedia in italiano');
  }
  if (curiosita !== undefined) {
    const { text: note, source: noteSource, ...others } = isObject(curiosita) ? curiosita : ({} as Item);
    if (!isText(note) || !/[.!]$/.test(note) || note.length > MAX_CURIOSITY) {
      errors.push(`la curiosità deve finire con un punto e stare in ${MAX_CURIOSITY} caratteri`);
    }
    if (!isSource(noteSource) || Object.keys(others).length > 0) errors.push('la curiosità vuole solo "text" e "source", un link https');
  }
  return errors;
}

// The first letters of a word, so that "cuor" counts for "cuore".
const stem = (word: string) => normalizeGuess(word).slice(0, Math.min(3, word.length - 1));

export function checkChain(item: Item): string[] {
  const { words, links, accept } = item;
  const errors = checkCommon(item, CHAIN_FIELDS);
  if (item.source !== 'manuale' && !isSource(item.source)) errors.push('source deve essere "manuale" o un link https');
  if (!areTexts(words, 3)) return [...errors, 'servono tre parole non vuote, senza spazi ai lati'];
  const [before, hidden, after] = words;
  const taken = words.map(normalizeGuess);
  if (hasRepeats(taken)) errors.push('parola ripetuta');
  if (!/^\p{L}{4,10}$/u.test(hidden)) errors.push('la parola nascosta deve avere da 4 a 10 lettere');

  if (!Array.isArray(links) || links.length !== 2) errors.push('servono due spiegazioni');
  else {
    links.forEach((link, i) => {
      if (!LINK_TYPES.includes(link?.type)) errors.push(`tipo sconosciuto nella spiegazione ${i + 1}`);
      if (!isText(link?.text)) return errors.push(`spiegazione ${i + 1} vuota o con spazi ai lati`);
      for (const word of [hidden, i === 0 ? before : after]) {
        if (!normalizeGuess(link.text).includes(stem(word))) errors.push(`"${link.text}" non contiene "${word}"`);
      }
    });
  }

  if (!Array.isArray(accept) || !accept.every(isText)) return [...errors, 'accept deve essere un elenco di parole'];
  const variants = accept.map(normalizeGuess);
  if (hasRepeats(variants)) errors.push('risposta accettata ripetuta');
  if (variants.some((v) => taken.includes(v))) errors.push('accept ripete una delle tre parole');
  // The first letter is always on screen.
  if (variants.some((v) => v[0] !== normalizeGuess(hidden)[0])) errors.push('accept deve iniziare con la stessa lettera');
  return errors;
}

// The state sent to players always carries these words and the ids of the items already solved: a hidden word inside one of them is in plain sight.
// Every game counts, playable or not, so that a new game cannot give a word away.
const SENT_WORDS = [...GAMES.map((g) => g.id), ...MATCH_FORMATS, 'solo', 'squadre', 'lobby', 'playing'];

function findSentWords(entries: { file: string; item: Item }[], hiddenOf: (item: Item) => string): string[] {
  return entries.flatMap(({ file, item }) => {
    const hidden = normalizeGuess(hiddenOf(item));
    const others = [...entries.filter((e) => e.item !== item).map((e) => e.item.id as string), ...SENT_WORDS];
    const host = others.find((text) => normalizeGuess(text).includes(hidden));
    return host === undefined ? [] : [`${file}, ${item.id}: "${hidden}" è contenuto in "${host}": il test anti-cheat lo vedrebbe`];
  });
}

// How a link joins the clue to the hidden word, read from its text.
const PREPOSITIONS = new Set(
  'di da a in con su per tra fra del dello della dei degli delle dell al allo alla ai agli alle all dal dallo dalla dai dagli dalle dall nel nello nella nei negli nelle nell sul sullo sulla sui sugli sulle sull d col coi il lo la i gli le l un una uno sotto dopo'.split(' '),
);

export function shapeOf(word: string, clue: string, text: string) {
  const tokens = text.split(/[^\p{L}]+/u).map(normalizeGuess).filter(Boolean);
  const [hidden, given] = [stem(word), stem(clue.split(' ')[0])];
  const h = tokens.findIndex((t) => t.includes(hidden));
  const c = tokens.findIndex((t) => t.startsWith(given) || (given.length > 2 && t.includes(given)));
  if (h < 0 || c < 0) return 'altro';
  if (h === c) return 'parola composta';
  const between = tokens.slice(Math.min(h, c) + 1, Math.max(h, c));
  if (between.length === 0) return 'accostamento';
  if (between.every((t) => ['e', 'o', 'ed'].includes(t))) return 'coppia';
  if (between.every((t) => PREPOSITIONS.has(t))) return h < c ? 'parola + preposizione' : 'preposizione + parola';
  return 'altro';
}

export function checkThread(item: Item): string[] {
  const { word, clues, accept, topic, difficulty } = item;
  const errors = checkCommon(item, THREAD_FIELDS);
  if (item.source !== 'manuale' && !isSource(item.source)) errors.push('source deve essere "manuale" o un link https');
  if (!isText(word) || !/^\p{L}{4,10}$/u.test(word)) return [...errors, 'la parola nascosta deve avere da 4 a 10 lettere'];
  if (!isText(topic)) errors.push('manca topic');
  if (![1, 2, 3].includes(difficulty)) errors.push('difficulty deve essere 1, 2 o 3');
  const isClue = (c: unknown) => isObject(c) && Object.keys(c).length === CLUE_FIELDS.length && CLUE_FIELDS.every((key) => isText(c[key]));
  if (!Array.isArray(clues) || clues.length !== 5 || !clues.every(isClue)) return [...errors, 'servono cinque indizi, ognuno con word, type, text e field'];

  const taken = [word, ...clues.map((c) => c.word)].map(normalizeGuess);
  if (hasRepeats(taken)) errors.push('indizio ripetuto');
  // Each clue comes from another field, so the thread is not one topic in five words.
  if (hasRepeats(clues.map((c) => c.field.toLowerCase()))) errors.push('due indizi nello stesso campo');
  for (const { word: given, type, text } of clues) {
    if (!LINK_TYPES.includes(type)) errors.push(`tipo sconosciuto per "${given}"`);
    if (normalizeGuess(given).includes(stem(word))) errors.push(`"${given}" contiene la parola nascosta`);
    for (const part of [word, given]) if (!normalizeGuess(text).includes(stem(part))) errors.push(`"${text}" non contiene "${part}"`);
  }
  // The same kind of link again and again makes the thread too easy.
  const shapes = new Map<string, number>();
  for (const shape of clues.map((c) => shapeOf(word, c.word, c.text))) shapes.set(shape, (shapes.get(shape) ?? 0) + 1);
  for (const [shape, count] of shapes) {
    if (shape !== 'altro' && count > (shape === 'parola composta' ? 1 : 2)) errors.push(`${count} legami di tipo "${shape}"`);
  }

  if (!Array.isArray(accept) || !accept.every(isText)) return [...errors, 'accept deve essere un elenco di parole'];
  const variants = accept.map(normalizeGuess);
  if (hasRepeats(variants)) errors.push('risposta accettata ripetuta');
  if (variants.some((v) => taken.includes(v))) errors.push('accept ripete la parola o un indizio');
  if (variants.some((v) => v[0] !== normalizeGuess(word)[0])) errors.push('accept deve iniziare con la stessa lettera');
  return errors;
}

// What the board shows of a phrase before any letter comes.
const shape = (phrase: string) => phrase.replace(/\p{L}/gu, '_');

// `label` is the only clue on the board, besides the letters.
export function checkPhrase(item: Item): string[] {
  const { label, text, accept, difficulty } = item;
  const errors = checkCommon(item, PHRASE_FIELDS);
  if (item.source !== 'manuale' && !isSource(item.source)) errors.push('source deve essere "manuale" o un link https');
  if (!isText(label)) errors.push('manca label');
  if (![1, 2, 3].includes(difficulty)) errors.push('difficulty deve essere 1, 2 o 3');
  if (!isText(text)) return [...errors, 'frase vuota o con spazi ai lati'];
  if (!/^\p{L}+(?:(?: |, |’)\p{L}+)+$/u.test(text)) errors.push('la frase vuole almeno due parole, e solo lettere, spazi singoli, virgole e apostrofi curvi');
  if (text.length > MAX_PHRASE) errors.push(`la frase supera ${MAX_PHRASE} caratteri`);
  if (normalizeGuess(text).length < MIN_PHRASE_LETTERS) errors.push(`la frase deve avere almeno ${MIN_PHRASE_LETTERS} lettere`);
  if (text.split(' ').some((word) => word.length > MAX_PHRASE_WORD)) errors.push(`una parola supera ${MAX_PHRASE_WORD} caratteri`);
  if (accept !== undefined) {
    if (!Array.isArray(accept) || accept.length === 0 || !accept.every(isText)) return [...errors, 'accept deve essere un elenco di frasi, o mancare'];
    // The board shows how long the words are: another version of the phrase is fair only if it fits the same tiles.
    for (const other of accept) if (shape(other) !== shape(text)) errors.push(`"${other}" non ha parole lunghe come quelle di "${text}"`);
    if (hasRepeats([text, ...accept].map(normalizeGuess))) errors.push('risposta accettata ripetuta');
  }
  return errors;
}

function checkMix(threads: Item[]): string[] {
  const reviewed = threads.filter((t) => t.reviewed);
  const over = (count: number, share: number) => count > share * reviewed.length;
  const cooking = reviewed.filter((t) => t.topic === COOKING).length;
  const hard = reviewed.filter((t) => t.difficulty === 3).length;
  return [
    ...(over(cooking, MAX_COOKING_THREADS) ? [`${cooking} fili su ${reviewed.length} di cucina: al massimo il ${MAX_COOKING_THREADS * 100}%`] : []),
    ...(over(hard, MAX_HARD_THREADS) ? [`${hard} fili difficili su ${reviewed.length}: al massimo il ${MAX_HARD_THREADS * 100}%`] : []),
  ];
}

// Lists the values found more than once, with where they are.
function findRepeats(entries: { place: string; value: string }[], label: string): string[] {
  const seen = new Map<string, string>();
  return entries.flatMap(({ place, value }) => {
    const first = seen.get(value);
    if (first === undefined) seen.set(value, place);
    return first === undefined ? [] : [`${place}: ${label} già usato in ${first}`];
  });
}

function checkItems(items: { file: string; item: unknown }[], check: (item: Item) => string[], keys: Record<string, (item: Item) => string>) {
  const named = items.map(({ file, item }, i) => ({ place: `${file}, ${isObject(item) && isText(item.id) ? item.id : `elemento ${i + 1}`}`, item }));
  const errors = named.flatMap(({ place, item }) =>
    isObject(item) ? check(item).map((error) => `${place}: ${error}`) : [`${place}: non è un oggetto`],
  );
  // Comparing items needs every field to be in place.
  if (errors.length > 0) return errors;
  return Object.entries({ id: (item: Item) => item.id, ...keys }).flatMap(([label, value]) =>
    findRepeats(named.map(({ place, item }) => ({ place, value: value(item as Item) })), label),
  );
}

export interface Bank<T> {
  items: T[];
  errors: string[];
  // Shown, but they do not stop the build.
  warnings?: string[];
}

// Only reviewed items get in, without the fields that are there for the editors.
function publish<T>(items: unknown[], errors: string[], excluded: string[], min: number, toRuntime: (item: Item) => T): Bank<T> {
  if (errors.length > 0) return { items: [], errors };
  const reviewed = (items as Item[]).filter((item) => item.reviewed && !excluded.includes(item.id));
  if (reviewed.length < min) return { items: [], errors: [`servono almeno ${min} elementi revisionati, ce ne sono ${reviewed.length}`] };
  return { items: reviewed.map(toRuntime), errors: [] };
}

// What Wikidata says about the subject of a question, saved by `npm run bank:fetch`.
export interface Fact {
  subject: string;
  // Names and other names of every value, the current ones first.
  current: string[][];
  outdated: string[][];
}
export type Facts = Record<string, Fact>;

export const factKey = (source: string, property: string) => `${articleOf(source)}|${property}`;

// The right answer must be the only current value, and no wrong one can be a current value. A past one can: Rio de Janeiro was the capital of Brazil.
export function checkFact(item: Item, facts: Facts): string[] {
  const fact = facts[factKey(item.source, item.fact)];
  if (!fact) return [`manca il fatto ${item.fact} di "${articleOf(item.source)}": esegui npm run bank:fetch`];
  if (fact.current.length !== 1) return [`Wikidata dà ${fact.current.length} valori attuali per ${item.fact}, la risposta non è certa`];
  const names = (values: string[][]) => values.flat().map(simplify);
  const options = (item.options as string[]).map(simplify);
  const errors: string[] = [];
  if (!names(fact.current).includes(options[item.correctIndex])) errors.push(`secondo Wikidata la risposta è "${fact.current[0][0]}"`);
  const alsoTrue = (item.options as string[]).filter((_, i) => i !== item.correctIndex && names(fact.current).includes(options[i]));
  if (alsoTrue.length > 0) errors.push(`per Wikidata anche "${alsoTrue[0]}" è giusta`);
  return errors;
}

// Every Curiosità question tells its curiosity, is fit for a family, and few are hard.
function checkCuriosities(entries: { file: string; item: Item }[]): string[] {
  const errors = entries.flatMap(({ file, item }) => [
    ...(item.curiosita ? [] : [`${file}, ${item.id}: ogni domanda di ${CURIOSITY} vuole la sua curiosità`]),
    ...(UNSUITABLE.test(`${item.text} ${item.options.join(' ')}`) ? [`${file}, ${item.id}: la domanda non è adatta a un gioco di famiglia`] : []),
  ]);
  const hard = entries.filter(({ item }) => item.difficulty === 3).length;
  if (hard > MAX_HARD_CURIOSITIES * entries.length) {
    errors.push(`${CURIOSITY}: ${hard} domande difficili su ${entries.length}, al massimo il ${MAX_HARD_CURIOSITIES * 100}%`);
  }
  return errors;
}

export function buildQuiz(files: ContentFile[], excluded: string[] = [], facts: Facts = {}) {
  const errors: string[] = [];
  const entries = files.flatMap(({ name, data }) => {
    const { category, questions, ...others } = isObject(data) ? data : ({} as Item);
    if (!isText(category) || !Array.isArray(questions)) {
      errors.push(`${name}: servono "category" e "questions"`);
      return [];
    }
    const folder = name.startsWith(SHARE_ALIKE) ? SHARE_ALIKE : '';
    if (name !== `${folder}${slug(category)}.json`) errors.push(`${name}: il file deve chiamarsi ${folder}${slug(category)}.json`);
    if (Object.keys(others).length > 0) errors.push(`${name}: campo sconosciuto "${Object.keys(others)[0]}"`);
    return questions.map((item: unknown) => ({ file: name, category, item }));
  });
  errors.push(...checkItems(entries, checkQuestion, { domanda: (q) => simplify(q.text) }));
  if (errors.length === 0) {
    for (const { file, item } of entries) {
      const question = item as Item;
      if (question.fact) errors.push(...checkFact(question, facts).map((error) => `${file}, ${question.id}: ${error}`));
    }
    errors.push(...checkCuriosities(entries.filter((e) => e.category === CURIOSITY).map((e) => ({ file: e.file, item: e.item as Item }))));
    for (const { file, item } of entries) {
      const { id, curiosita } = item as Item;
      if (curiosita && UNSUITABLE.test(curiosita.text)) errors.push(`${file}, ${id}: la curiosità non è adatta a un gioco di famiglia`);
    }
  }

  const items = entries.map(({ category, item }) => (isObject(item) ? { ...item, category } : item));
  return publish(items, errors, excluded, MIN_QUESTIONS, ({ id, category, difficulty, text, options, correctIndex, theme, source, curiosita }) => ({
    id,
    category,
    difficulty,
    text,
    options,
    correctIndex,
    ...(theme && { theme }),
    // Two questions about the same article never come in the same match.
    subject: articleOf(source) ?? source,
    ...(curiosita && { curiosita: curiosita.text }),
  }));
}

export function buildCatena(files: ContentFile[], excluded: string[] = []) {
  const errors: string[] = [];
  const entries = files.flatMap(({ name, data }) => {
    if (!Array.isArray(data)) errors.push(`${name}: serve un elenco di catene`);
    return Array.isArray(data) ? data.map((item: unknown) => ({ file: name, item })) : [];
  });
  errors.push(
    ...checkItems(entries, checkChain, {
      'parola nascosta': (c) => normalizeGuess(c.words[1]),
      'coppia di parole': (c) => `${normalizeGuess(c.words[0])} ${normalizeGuess(c.words[2])}`,
    }),
  );
  if (errors.length === 0) errors.push(...findSentWords(entries as { file: string; item: Item }[], (c) => c.words[1]));
  return publish(entries.map((e) => e.item), errors, excluded, MIN_CHAINS, ({ id, words, links, accept }) => ({ id, words, links, accept }));
}

export function buildFilo(files: ContentFile[], excluded: string[] = [], chainWords: string[] = []) {
  const errors: string[] = [];
  const entries = files.flatMap(({ name, data }) => {
    if (!Array.isArray(data)) errors.push(`${name}: serve un elenco di fili`);
    return Array.isArray(data) ? data.map((item: unknown) => ({ file: name, item })) : [];
  });
  errors.push(...checkItems(entries, checkThread, { 'parola nascosta': (t) => normalizeGuess(t.word) }));
  const threads = entries as { file: string; item: Item }[];
  if (errors.length === 0) errors.push(...findSentWords(threads, (t) => t.word), ...checkMix(threads.map((t) => t.item)));
  const bank = publish(threads.map((t) => t.item), errors, excluded, MIN_THREADS, ({ id, word, clues, accept, difficulty }) => ({
    id,
    word,
    clues: clues.map(({ word: given, type, text }: Item) => ({ word: given, type, text })),
    accept,
    difficulty,
  }));
  // The same word in both games could come up twice in a tournament.
  const inChains = new Set(chainWords.map(normalizeGuess));
  const warnings = threads
    .filter(({ item }) => isObject(item) && isText(item.word) && inChains.has(normalizeGuess(item.word)))
    .map(({ file, item }) => `${file}, ${item.id}: "${item.word}" è anche una parola nascosta della Catena`);
  return { ...bank, warnings };
}

export function buildLettere(files: ContentFile[], excluded: string[] = []) {
  const errors: string[] = [];
  const entries = files.flatMap(({ name, data }) => {
    if (!Array.isArray(data)) errors.push(`${name}: serve un elenco di frasi`);
    return Array.isArray(data) ? data.map((item: unknown) => ({ file: name, item })) : [];
  });
  errors.push(...checkItems(entries, checkPhrase, { frase: (p) => normalizeGuess(p.text) }));
  if (errors.length === 0) {
    const phrases = (entries as { file: string; item: Item }[]).map(({ file, item }) => ({ file, item, letters: normalizeGuess(item.text) }));
    // "Un ritorno di fiamma" is the same phrase as "ritorno di fiamma".
    for (const { file, item, letters } of phrases) {
      const longer = phrases.find((p) => p.item !== item && p.letters.includes(letters));
      if (longer) errors.push(`${file}, ${item.id}: "${item.text}" è dentro "${longer.item.text}"`);
    }
    // Two phrases of the same kind and shape, such as "il Mar Morto" and "il Mar Rosso", must differ in more letters than those still hidden at the end.
    phrases.forEach(({ file, item, letters }, i) => {
      const hidden = letters.length - Math.floor(letters.length * LETTERE_SHOWN_SHARE);
      const twin = phrases.slice(i + 1).find((p) => {
        if (p.item.label !== item.label || shape(p.item.text) !== shape(item.text)) return false;
        return [...letters].filter((letter, at) => letter !== p.letters[at]).length <= hidden;
      });
      if (twin) errors.push(`${file}, ${item.id}: "${item.text}" e "${twin.item.text}" possono restare uguali sul tabellone fino alla fine`);
    });
  }
  return publish(entries.map((e) => e.item), errors, excluded, MIN_PHRASES, ({ id, label, text, accept, difficulty }) => ({ id, label, text, ...(accept && { accept }), difficulty }));
}

// One item per line, so that changes are easy to review.
export const toJson = (items: unknown[]) => `[\n${items.map((item) => `  ${JSON.stringify(item)}`).join(',\n')}\n]\n`;
