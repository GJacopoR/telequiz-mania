import { LINK_TYPES, MATCH_LENGTHS } from '@telequiz/shared';
import { normalizeGuess } from '../src/normalize';

export interface ContentFile {
  name: string;
  data: unknown;
}

type Item = Record<string, any>;

const COMMON_FIELDS = ['id', 'source', 'reviewed'];
const QUESTION_FIELDS = [...COMMON_FIELDS, 'text', 'options', 'correctIndex', 'difficulty', 'asOf'];
const GENERATED = 'wikidata/';
const CHAIN_FIELDS = [...COMMON_FIELDS, 'words', 'links', 'accept'];

// Enough for the longest match, or for two of them where a repeat would spoil the game.
const MIN_QUESTIONS = Math.max(...MATCH_LENGTHS.quiz);
const MIN_CHAINS = 2 * Math.max(...MATCH_LENGTHS.catena);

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

function isDate(value: unknown) {
  const isWritten = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  return isWritten && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
}

function checkCommon(item: Item, fields: string[]): string[] {
  const errors = Object.keys(item)
    .filter((key) => !fields.includes(key))
    .map((key) => `campo sconosciuto "${key}"`);
  if (!isText(item.id) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(item.id)) errors.push('id mancante o con caratteri non ammessi');
  if (!/^(manuale|wikidata:\S+)$/.test(item.source)) errors.push('source deve essere "manuale" o "wikidata:…"');
  if (typeof item.reviewed !== 'boolean') errors.push('reviewed deve essere true o false');
  return errors;
}

export function checkQuestion(item: Item): string[] {
  const { text, options, correctIndex, difficulty, source, asOf } = item;
  const errors = checkCommon(item, QUESTION_FIELDS);
  if (!isText(text) || !text.endsWith('?')) errors.push('la domanda deve finire con "?", senza spazi ai lati');
  if (!areTexts(options, 4)) errors.push('servono quattro risposte non vuote, senza spazi ai lati');
  else if (hasRepeats(options.map((o) => o.toLowerCase()))) errors.push('risposte ripetute');
  if (![0, 1, 2, 3].includes(correctIndex)) errors.push('correctIndex deve essere da 0 a 3');
  if (![1, 2, 3].includes(difficulty)) errors.push('difficulty deve essere 1, 2 o 3');
  if (asOf === undefined ? String(source).startsWith('wikidata:') : !isDate(asOf)) {
    errors.push('asOf deve essere una data AAAA-MM-GG, obbligatoria per Wikidata');
  }
  return errors;
}

// The first letters of a word, so that "cuor" counts for "cuore".
const stem = (word: string) => normalizeGuess(word).slice(0, Math.min(3, word.length - 1));

export function checkChain(item: Item): string[] {
  const { words, links, accept } = item;
  const errors = checkCommon(item, CHAIN_FIELDS);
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
}

// Only reviewed items get in, without the fields that are there for the editors.
function publish<T>(items: unknown[], errors: string[], excluded: string[], min: number, toRuntime: (item: Item) => T): Bank<T> {
  if (errors.length > 0) return { items: [], errors };
  const reviewed = (items as Item[]).filter((item) => item.reviewed && !excluded.includes(item.id));
  if (reviewed.length < min) return { items: [], errors: [`servono almeno ${min} elementi revisionati, ce ne sono ${reviewed.length}`] };
  return { items: reviewed.map(toRuntime), errors: [] };
}

export function buildQuiz(files: ContentFile[], excluded: string[] = []) {
  const errors: string[] = [];
  const entries = files.flatMap(({ name, data }) => {
    const { category, questions, template, ...others } = isObject(data) ? data : ({} as Item);
    if (!isText(category) || !Array.isArray(questions)) {
      errors.push(`${name}: servono "category" e "questions"`);
      return [];
    }
    const isGenerated = name.startsWith(GENERATED);
    const expected = isGenerated ? `${GENERATED}${template}.json` : `${slug(category)}.json`;
    if (isGenerated && (!isText(template) || template !== slug(template))) errors.push(`${name}: serve "template", in minuscolo e senza spazi`);
    else if (name !== expected) errors.push(`${name}: il file deve chiamarsi ${expected}`);
    if (!isGenerated && template !== undefined) errors.push(`${name}: "template" vale solo per le domande generate`);
    if (Object.keys(others).length > 0) errors.push(`${name}: campo sconosciuto "${Object.keys(others)[0]}"`);
    return questions.map((item: unknown) => {
      const isWrongSource = isObject(item) && isGenerated !== String(item.source).startsWith('wikidata:');
      if (isWrongSource) errors.push(`${name}, ${item.id}: le domande generate stanno in ${GENERATED}, le altre fuori`);
      const subject = isObject(item) && isGenerated ? String(item.source).slice('wikidata:'.length) : undefined;
      return { file: name, category, template: isGenerated ? template : undefined, subject, item };
    });
  });
  errors.push(...checkItems(entries, checkQuestion, { domanda: (q) => q.text.toLowerCase() }));

  const items = entries.map(({ category, template, subject, item }) => (isObject(item) ? { ...item, category, template, subject } : item));
  return publish(items, errors, excluded, MIN_QUESTIONS, ({ id, category, difficulty, text, options, correctIndex, template, subject }) => ({
    id, category, difficulty, text, options, correctIndex, ...(template && { template, subject }),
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
  return publish(entries.map((e) => e.item), errors, excluded, MIN_CHAINS, ({ id, words, links, accept }) => ({ id, words, links, accept }));
}

// One item per line, so that changes are easy to review.
export const toJson = (items: unknown[]) => `[\n${items.map((item) => `  ${JSON.stringify(item)}`).join(',\n')}\n]\n`;
