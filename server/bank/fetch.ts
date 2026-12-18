import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeJson } from '../src/json-file';
import { FACTS_PATH } from './banks';
import { articleOf, factKey, slug, type Facts } from './rules';
import { Wikidata } from './wikidata/client';
import { factsOf, itemsOf } from './wikidata/facts';

// The only command that goes online. It saves what Wikidata says about the subjects of the questions,
// and the Italian Wikipedia text of every source, used to check the questions.
const QUIZ_DIR = join(import.meta.dirname, '../content/quiz');
const DATA_DIR = join(import.meta.dirname, '../data');
const wikidata = new Wikidata(join(DATA_DIR, 'wikidata'));

interface Question {
  id: string;
  source: string;
  fact?: string;
  curiosita?: { source: string };
}

const questions = readdirSync(QUIZ_DIR, { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.json'))
  .flatMap((name) => (JSON.parse(readFileSync(join(QUIZ_DIR, name), 'utf8')).questions as Question[]) ?? []);

const withFacts = questions.filter((q) => q.fact);
const items = await itemsOf(wikidata, withFacts.map((q) => articleOf(q.source)!));
const facts: Facts = {};
const missing: string[] = [];
for (const property of [...new Set(withFacts.map((q) => q.fact!))].sort()) {
  const asked = withFacts.filter((q) => q.fact === property);
  const subjects = [...new Set(asked.flatMap((q) => items.get(articleOf(q.source)!) ?? []))];
  const found = await factsOf(wikidata, subjects, property);
  for (const question of asked) {
    const subject = items.get(articleOf(question.source)!);
    if (!subject) missing.push(`${question.id}: voce "${articleOf(question.source)}" senza elemento Wikidata`);
    else facts[factKey(question.source, property)] = { subject, ...found.get(subject)! };
  }
}
const sorted = Object.fromEntries(Object.entries(facts).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(FACTS_PATH, `${JSON.stringify({ asOf: wikidata.asOf, facts: sorted }, null, 1)}\n`);
console.log(`Fatti di Wikidata: ${Object.keys(facts).length}, al ${wikidata.asOf}`);

const articles = [...new Set(questions.flatMap((q) => [q.source, q.curiosita?.source ?? '']).flatMap((url) => (url && articleOf(url)) || []))].sort();
let saved = 0;
for (const article of articles) {
  const answer = (await wikidata.wikipedia({ action: 'query', prop: 'extracts', explaintext: '1', redirects: '1', titles: article })) as {
    query: { pages: { extract?: string; missing?: boolean }[] };
  };
  const text = answer.query.pages[0]?.extract;
  if (!text) missing.push(`voce "${article}" non trovata su Wikipedia`);
  else {
    writeJson(join(DATA_DIR, 'fonti', `${slug(article)}.json`), { article, text });
    saved++;
  }
}
console.log(`Voci di Wikipedia salvate per i controlli: ${saved}`);
if (missing.length > 0) {
  console.error(`Da sistemare:\n  ${missing.join('\n  ')}`);
  process.exitCode = 1;
}
