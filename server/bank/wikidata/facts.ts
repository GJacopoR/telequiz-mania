import type { Skipped } from './generate';
import type { Row, Wikidata } from './client';

export interface Subject {
  id: string;
  name: string;
  // The Italian Wikipedia title as it is, with what tells it apart in brackets.
  article: string;
  fame: number;
}

export const withoutBrackets = (title: string) => title.replace(/ \([^)]*\)$/, '');

const toSubject = ({ item, n, title }: Row): Subject => ({ id: item, name: withoutBrackets(title), article: title, fame: Number(n) });

// Items with an Italian article, named after it.
export async function findSubjects(wikidata: Wikidata, where: string, minFame: number): Promise<Subject[]> {
  const rows = await wikidata.query(`SELECT DISTINCT ?item ?n ?title WHERE {
  ${where}
  ?item wikibase:sitelinks ?n. FILTER(?n >= ${minFame})
  ?article schema:about ?item; schema:isPartOf <https://it.wikipedia.org/>; schema:name ?title.
}`);
  return [...new Map(rows.map((row) => [row.item, toSubject(row)])).values()];
}

// Replaces worldwide fame with how much Italians read about each one in 60 days, and keeps the most read.
export async function mostRead(wikidata: Wikidata, subjects: Subject[], keep: number, skipped: Skipped, minViews = 0): Promise<Subject[]> {
  const views = await wikidata.views(subjects.map((s) => s.article));
  const read = subjects.map((subject) => ({ ...subject, fame: views.get(subject.article) ?? 0 })).filter(({ fame }) => fame >= minViews);
  read.sort((a, b) => b.fame - a.fame || a.id.localeCompare(b.id));
  const unknown = subjects.length - Math.min(keep, read.length);
  if (unknown > 0) skipped['poco conosciuto in Italia'] = unknown;
  return read.slice(0, keep);
}

// Every value, without judging it.
export async function valuesOf(wikidata: Wikidata, ids: string[], property: string): Promise<Map<string, string[]>> {
  const rows = await wikidata.queryEach(ids, 200, (values) => `SELECT ?item ?value WHERE { VALUES ?item { ${values} } ?item wdt:${property} ?value. }`);
  const found = new Map<string, string[]>();
  for (const { item, value } of rows) found.set(item, [...(found.get(item) ?? []), value]);
  return found;
}

export const yearOf = (dates: string[] = []) => {
  const years = dates.map((date) => Number.parseInt(date, 10)).filter(Number.isFinite);
  return years.length > 0 ? Math.min(...years) : undefined;
};

export interface Certain {
  value: string;
  alsoTrue: string[];
}

// Keeps the subjects with one current and undisputed value. Outdated values are returned apart.
export function onlyCertain(rows: Row[], skipped: Skipped): Map<string, Certain> {
  const statements = new Map<string, Row[]>();
  for (const row of rows) statements.set(row.item, [...(statements.get(row.item) ?? []), row]);

  const certain = new Map<string, Certain>();
  for (const [item, all] of statements) {
    const current = all.filter(({ rank, end }) => !rank.endsWith('DeprecatedRank') && end === undefined);
    const values = new Set(current.map(({ value }) => value));
    const isDoubtful = values.has('?') || current.some(({ doubt }) => doubt !== undefined);
    if (values.size !== 1 || isDoubtful) {
      const reason = values.size > 1 ? 'più risposte' : 'risposta incerta o superata';
      skipped[reason] = (skipped[reason] ?? 0) + 1;
      continue;
    }
    const [value] = values;
    certain.set(item, { value, alsoTrue: all.map((row) => row.value).filter((other) => other !== value) });
  }
  return certain;
}

export async function certainValues(wikidata: Wikidata, ids: string[], property: string, skipped: Skipped) {
  const rows = await wikidata.queryEach(ids, 150, (values) => `SELECT ?item ?value ?rank ?end ?doubt WHERE {
  VALUES ?item { ${values} }
  ?item p:${property} ?statement. ?statement ps:${property} ?value; wikibase:rank ?rank.
  OPTIONAL { ?statement pq:P582 ?end. }
  OPTIONAL { ?statement pq:P1480|pq:P5102 ?doubt. }
}`);
  return onlyCertain(rows, skipped);
}

// Name and fame of the answers.
export async function describe(wikidata: Wikidata, ids: string[]): Promise<Map<string, { name: string; fame: number }>> {
  const rows = await wikidata.queryEach([...new Set(ids)].sort(), 200, (values) => `SELECT ?item ?n ?name WHERE {
  VALUES ?item { ${values} }
  ?item wikibase:sitelinks ?n; rdfs:label ?name. FILTER(LANG(?name) = "it")
}`);
  return new Map(rows.map(({ item, n, name }) => [item, { name, fame: Number(n) }]));
}
