import type { Fact } from '../rules';
import type { Row, Wikidata } from './client';

const BATCH = 50;

// The Wikidata item behind each Italian Wikipedia article, following redirects.
export async function itemsOf(wikidata: Wikidata, articles: string[]): Promise<Map<string, string>> {
  const items = new Map<string, string>();
  const sorted = [...new Set(articles)].sort();
  for (let i = 0; i < sorted.length; i += BATCH) {
    const batch = sorted.slice(i, i + BATCH);
    const answer = (await wikidata.wikipedia({ action: 'query', prop: 'pageprops', ppprop: 'wikibase_item', redirects: '1', titles: batch.join('|') })) as {
      query: { pages: { title: string; pageprops?: { wikibase_item: string } }[]; redirects?: { from: string; to: string }[]; normalized?: { from: string; to: string }[] };
    };
    const { pages, redirects = [], normalized = [] } = answer.query;
    const byTitle = new Map(pages.flatMap(({ title, pageprops }) => (pageprops ? [[title, pageprops.wikibase_item] as const] : [])));
    for (const article of batch) {
      const named = normalized.find((n) => n.from === article)?.to ?? article;
      const target = redirects.find((r) => r.from === named)?.to ?? named;
      const item = byTitle.get(target);
      if (item) items.set(article, item);
    }
  }
  return items;
}

// Every value of a property, split by whether it still holds. A doubtful value counts as a current one.
export async function factsOf(wikidata: Wikidata, subjects: string[], property: string): Promise<Map<string, Omit<Fact, 'subject'>>> {
  const rows = await wikidata.queryEach(subjects.sort(), 150, (values) => `SELECT ?item ?value ?rank ?end ?doubt WHERE {
  VALUES ?item { ${values} }
  ?item p:${property} ?statement. ?statement ps:${property} ?value; wikibase:rank ?rank.
  OPTIONAL { ?statement pq:P582 ?end. }
  OPTIONAL { ?statement pq:P1480|pq:P5102 ?doubt. }
}`);
  const kept = rows.filter(({ rank }) => !rank.endsWith('DeprecatedRank'));
  const names = await namesOf(wikidata, kept.map(({ value }) => value).filter((value) => /^Q\d+$/.test(value)));
  const nameOf = (value: string) => (names.get(value)?.length ? names.get(value)! : [value]);

  const facts = new Map<string, Omit<Fact, 'subject'>>();
  for (const subject of subjects) {
    const own = kept.filter(({ item }) => item === subject);
    const isCurrent = (row: Row) => row.end === undefined || row.doubt !== undefined;
    const unique = (list: Row[]) => [...new Set(list.map(({ value }) => value))].map(nameOf);
    facts.set(subject, { current: unique(own.filter(isCurrent)), outdated: unique(own.filter((row) => !isCurrent(row))) });
  }
  return facts;
}

// Italian name first, then other Italian and English names.
async function namesOf(wikidata: Wikidata, ids: string[]): Promise<Map<string, string[]>> {
  const rows = await wikidata.queryEach([...new Set(ids)].sort(), 200, (values) => `SELECT ?item ?label ?alias WHERE {
  VALUES ?item { ${values} }
  OPTIONAL { ?item rdfs:label ?label. FILTER(LANG(?label) = "it") }
  OPTIONAL { ?item skos:altLabel|rdfs:label ?alias. FILTER(LANG(?alias) IN ("it", "en")) }
}`);
  const names = new Map<string, string[]>();
  for (const { item, label, alias } of rows) {
    const list = names.get(item) ?? [];
    for (const name of [label, alias]) if (name && !list.includes(name)) list.push(name);
    if (label && list[0] !== label) list.splice(list.indexOf(label), 1), list.unshift(label);
    names.set(item, list);
  }
  return names;
}
