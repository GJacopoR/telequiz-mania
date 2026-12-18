import { createHash } from 'node:crypto';
import { normalizeGuess } from '../../src/normalize';

// Longer texts do not fit on a small phone.
export const MAX_QUESTION = 90;
export const MAX_OPTION = 30;

export interface Choice {
  id: string;
  name: string;
  // Wikipedia languages with an article about it.
  fame: number;
  // Continents or countries: wrong answers share one when possible.
  groups: string[];
  year?: number;
}

export interface Fact {
  subject: { id: string; name: string; fame: number };
  answer: Choice;
  // Every other value Wikidata gives, even if outdated: never offered as a wrong answer.
  alsoTrue: string[];
  // Words that would give the answer away, besides its name.
  hints?: string[];
}

export interface GeneratedQuestion {
  id: string;
  text: string;
  options: string[];
  correctIndex: 0;
  difficulty: 1 | 2 | 3;
  source: string;
  asOf: string;
  reviewed: boolean;
}

export type Skipped = Record<string, number>;

const OPTIONS = 4;
const CLOSEST = 7;

// The same item always gets the same random numbers, so a new run does not reshuffle everything.
export function seededOrder<T extends { id: string }>(items: T[], seed: string): T[] {
  const key = ({ id }: T) => createHash('sha1').update(`${seed}:${id}`).digest('hex');
  return [...items].sort((a, b) => key(a).localeCompare(key(b)));
}

const words = (text: string) => text.split(/[^\p{L}]+/u).map(normalizeGuess).filter((word) => word.length >= 4);

// Compares the beginning of words, so that "Messico" also gives away "messicano".
export function givesAway(text: string, answer: string) {
  const stems = words(answer).map((word) => word.slice(0, 5));
  return words(text).some((word) => stems.some((stem) => word.startsWith(stem)));
}

const isRelated = (a: Choice, b: Choice) => a.groups.some((group) => b.groups.includes(group));

const distance = (a: Choice, b: Choice, yearSpan: number) => {
  const fame = Math.abs(Math.log(a.fame + 1) - Math.log(b.fame + 1));
  const years = a.year === undefined || b.year === undefined ? 0 : Math.max(0, Math.abs(a.year - b.year) / yearSpan - 1);
  return fame + years * 2;
};

function pickWrongAnswers({ subject, answer, alsoTrue }: Fact, choices: Choice[], yearSpan: number): Choice[] {
  const candidates = choices.filter(
    ({ id, name }) =>
      id !== answer.id &&
      !alsoTrue.includes(id) &&
      normalizeGuess(name) !== normalizeGuess(answer.name) &&
      name.length <= MAX_OPTION &&
      !givesAway(subject.name, name),
  );
  // From the same continent or country whenever there are enough.
  const related = candidates.filter((choice) => isRelated(choice, answer));
  const pool = related.length >= OPTIONS - 1 ? related : candidates;
  const closest = seededOrder(pool, subject.id)
    .sort((a, b) => distance(a, answer, yearSpan) - distance(b, answer, yearSpan))
    .slice(0, CLOSEST);
  return seededOrder(closest, subject.id).slice(0, OPTIONS - 1);
}

interface Options {
  template: string;
  ask: (subject: string) => string;
  asOf: string;
  // How far apart two people or works can be and still seem of the same period.
  yearSpan?: number;
}

export function generate(facts: Fact[], { template, ask, asOf, yearSpan = 1000 }: Options) {
  const skipped: Skipped = {};
  const skip = (reason: string) => {
    skipped[reason] = (skipped[reason] ?? 0) + 1;
    return false;
  };
  const titles = new Map<string, number>();
  for (const { subject } of facts) titles.set(normalizeGuess(subject.name), (titles.get(normalizeGuess(subject.name)) ?? 0) + 1);

  const usable = facts
    .filter(({ subject, answer, hints = [] }) => {
      if (titles.get(normalizeGuess(subject.name))! > 1) return skip('titolo condiviso');
      if ([answer.name, ...hints].some((text) => givesAway(subject.name, text))) return skip('la domanda rivela la risposta');
      if (ask(subject.name).length > MAX_QUESTION || answer.name.length > MAX_OPTION) return skip('testo troppo lungo');
      return true;
    })
    .sort((a, b) => b.subject.fame - a.subject.fame || a.subject.id.localeCompare(b.subject.id));
  const choices = [...new Map(facts.map(({ answer }) => [answer.id, answer])).values()];

  const questions = usable.flatMap((fact, i): GeneratedQuestion[] => {
    const wrong = pickWrongAnswers(fact, choices, yearSpan);
    if (wrong.length < OPTIONS - 1) {
      skip('poche risposte sbagliate credibili');
      return [];
    }
    const position = i / usable.length;
    return [
      {
        id: `wd-${template}-${fact.subject.id.toLowerCase()}`,
        text: ask(fact.subject.name),
        options: [fact.answer.name, ...wrong.map(({ name }) => name)],
        correctIndex: 0,
        // The best known two fifths are easy, the next two medium.
        difficulty: position < 0.4 ? 1 : position < 0.8 ? 2 : 3,
        source: `wikidata:${fact.subject.id}`,
        asOf,
        reviewed: false,
      },
    ];
  });
  return { questions, skipped };
}
