import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Blacklist } from '../src/blacklist';
import { readJson } from '../src/json-file';
import { slug } from './rules';
import { Wikidata } from './wikidata/client';
import { generate, type GeneratedQuestion, type Skipped } from './wikidata/generate';
import { TEMPLATES } from './wikidata/templates';

const CONTENT_DIR = join(import.meta.dirname, '../content/quiz/wikidata');
const CACHE_DIR = join(import.meta.dirname, '../data/wikidata');
const blacklist = new Blacklist(join(import.meta.dirname, '../content/blacklist.json'));

const isSame = (a: GeneratedQuestion, b: GeneratedQuestion) => a.text === b.text && a.options[0] === b.options[0];

// An approved question stays as it was approved, unless its fact has changed.
function merge(fresh: GeneratedQuestion[], saved: GeneratedQuestion[]) {
  const approved = new Map(saved.filter((q) => q.reviewed).map((q) => [q.id, q]));
  return fresh.map((q) => {
    const old = approved.get(q.id);
    return old && isSame(q, old) ? old : q;
  });
}

const wanted = process.argv.slice(2);
const unknown = wanted.filter((id) => !TEMPLATES.some((t) => t.id === id));
if (wanted.length === 0 || unknown.length > 0) {
  console.error(`Uso: npm run bank:fetch -- <modello>...\nModelli: ${TEMPLATES.map((t) => t.id).join(', ')}`);
  process.exit(1);
}

for (const template of TEMPLATES.filter((t) => wanted.includes(t.id))) {
  const wikidata = new Wikidata(CACHE_DIR);
  const skipped: Skipped = {};
  const facts = await template.collect(wikidata, skipped);
  const result = generate(facts, { template: template.id, ask: template.ask, asOf: wikidata.asOf, yearSpan: template.yearSpan });

  const path = join(CONTENT_DIR, `${template.id}.json`);
  const saved = readJson(path) as { questions: GeneratedQuestion[] } | undefined;
  const flagged = result.questions.filter((q) => blacklist.has('quiz', q.id));
  if (flagged.length > 0) result.skipped['segnalata come errata'] = flagged.length;
  const questions = merge(result.questions.filter((q) => !flagged.includes(q)), saved?.questions ?? []);
  mkdirSync(dirname(path), { recursive: true });
  const lines = questions.map((q) => `    ${JSON.stringify(q)}`).join(',\n');
  writeFileSync(path, `{\n  "category": ${JSON.stringify(template.category)},\n  "template": "${slug(template.id)}",\n  "questions": [\n${lines}\n  ]\n}\n`);
  console.log(`${template.id}: ${questions.length} domande, ${questions.filter((q) => q.reviewed).length} approvate`);
  for (const [reason, amount] of Object.entries({ ...skipped, ...result.skipped })) console.log(`  scartate per "${reason}": ${amount}`);
}
