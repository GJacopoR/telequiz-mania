import type { Wikidata } from './client';
import { certainValues, describe, findSubjects, mostRead, valuesOf, yearOf, type Subject } from './facts';
import type { Choice, Fact, Skipped } from './generate';

export interface Template {
  id: string;
  category: string;
  ask: (subject: string) => string;
  yearSpan?: number;
  collect: (wikidata: Wikidata, skipped: Skipped) => Promise<Fact[]>;
}

const ITALY = 'Q38';
const HUMAN = 'Q5';

const count = (skipped: Skipped, reason: string, amount: number) => {
  if (amount > 0) skipped[reason] = (skipped[reason] ?? 0) + amount;
};

// Where the borders, or the capital itself, are disputed or about to change.
const DISPUTED_STATES = ['Q801', 'Q219060', 'Q1246', 'Q252', 'Q40362', 'Q23681', 'Q983'];
// Kingdoms named in Italy after their main country, which is asked about instead.
const KINGDOMS = ['Q29999', 'Q756617'];
const MAIN_COUNTRIES = 'wd:Q55 wd:Q35';

// States of today, with the names used in Italy.
async function findStates(wikidata: Wikidata) {
  const sovereign = await findSubjects(
    wikidata,
    '?item wdt:P31 wd:Q3624078. FILTER NOT EXISTS { ?item wdt:P576 ?dissolved. } FILTER NOT EXISTS { ?item wdt:P31 wd:Q3024240. }',
    100,
  );
  const states = [...sovereign, ...(await findSubjects(wikidata, `VALUES ?item { ${MAIN_COUNTRIES} }`, 0))];
  const ids = states.map((s) => s.id).sort();
  const continents = await valuesOf(wikidata, ids, 'P30');
  const demonyms = await wikidata.queryEach(ids, 200, (values) => `SELECT ?item ?value WHERE { VALUES ?item { ${values} } ?item wdt:P1549 ?value. FILTER(LANG(?value) = "it") }`);
  return states
    .filter(({ id }) => !DISPUTED_STATES.includes(id) && !KINGDOMS.includes(id))
    .map((state) => ({
      ...state,
      continents: continents.get(state.id) ?? [],
      demonyms: demonyms.filter(({ item }) => item === state.id).map(({ value }) => value),
    }));
}

const capitals: Template = {
  id: 'capitale',
  category: 'Geografia',
  ask: (state) => `Qual è la capitale di questo Stato: ${state}?`,
  async collect(wikidata, skipped) {
    const found = await findStates(wikidata);
    const byId = new Map(found.map((s) => [s.id, s]));
    const states = (await mostRead(wikidata, found, 1000, skipped)).map((s) => ({ ...byId.get(s.id)!, fame: s.fame }));
    const certain = await certainValues(wikidata, states.map((s) => s.id).sort(), 'P36', skipped);
    const cities = await describe(wikidata, [...certain.values()].map((c) => c.value));
    return states.flatMap((subject) => {
      const found = certain.get(subject.id);
      const city = found && cities.get(found.value);
      if (!city) return [];
      const answer: Choice = { id: found.value, name: city.name, fame: city.fame, groups: subject.continents };
      return [{ subject, answer, alsoTrue: found.alsoTrue }];
    });
  },
};

// Castle, palace, tower, temple, archaeological site, monument, bridge, pyramid, tomb, statue, square, stadium and the like.
const LANDMARK_CLASSES =
  'Q23413 Q16560 Q12518 Q44539 Q839954 Q4989906 Q12280 Q12516 Q381885 Q179700 Q174782 Q483110 Q2977 Q16970 Q32815 Q163687 Q53060 Q11303 Q570116 Q35509 Q46169 Q34038 Q33506 Q1440300 Q57821 Q22698 Q39614 Q24354';
const SETTLEMENT = 'Q486972';
// Fictional and mythical things, such as Camelot.
const LEGENDS = 'wd:Q14897293 wd:Q24334685 wd:Q3238337';
const MAX_PER_COUNTRY = 20;

const landmarks: Template = {
  id: 'luogo',
  category: 'Geografia',
  ask: (place) => `In quale Paese si trova questo luogo: ${place}?`,
  async collect(wikidata, skipped) {
    const heritage = await findSubjects(wikidata, '?item wdt:P1435 wd:Q9259.', 30);
    const famous = await findSubjects(wikidata, `VALUES ?class { ${LANDMARK_CLASSES.split(' ').map((id) => `wd:${id}`).join(' ')} } ?item wdt:P31 ?class.`, 45);
    const all = [...new Map([...heritage, ...famous].map((s) => [s.id, s])).values()];
    const ids = all.map((s) => s.id).sort();
    const settlements = await wikidata.queryEach(ids, 100, (values) => `SELECT DISTINCT ?item WHERE { VALUES ?item { ${values} } ?item wdt:P31/wdt:P279* wd:${SETTLEMENT}. }`);
    const isSettlement = new Set(settlements.map(({ item }) => item));
    count(skipped, 'città o paesi', isSettlement.size);
    const legends = await wikidata.queryEach(ids, 100, (values) => `SELECT DISTINCT ?item WHERE { VALUES ?item { ${values} } VALUES ?legend { ${LEGENDS} } ?item wdt:P31/wdt:P279* ?legend. }`);
    for (const { item } of legends) isSettlement.add(item);
    count(skipped, 'luogo leggendario o immaginario', legends.length);

    // A title that needs brackets on Wikipedia, like "Pantheon (Parigi)", is ambiguous without them.
    const ambiguous = all.filter(({ article, name }) => article !== name);
    count(skipped, 'nome ambiguo', ambiguous.length);
    const places = await mostRead(wikidata, all.filter((s) => !isSettlement.has(s.id) && !ambiguous.includes(s)), 420, skipped, 450);
    const certain = await certainValues(wikidata, places.map((s) => s.id).sort(), 'P17', skipped);
    const states = new Map((await findStates(wikidata)).map((s) => [s.id, s]));
    const perCountry = new Map<string, number>();
    return places.flatMap((subject) => {
      const found = certain.get(subject.id);
      if (!found) return [];
      const state = states.get(found.value);
      if (!state) return count(skipped, 'Stato conteso o scomparso', 1), [];
      const taken = perCountry.get(state.id) ?? 0;
      if (taken === MAX_PER_COUNTRY) return count(skipped, 'troppi luoghi dello stesso Paese', 1), [];
      perCountry.set(state.id, taken + 1);
      const answer: Choice = { id: state.id, name: state.name, fame: state.fame, groups: state.continents };
      return [{ subject, answer, alsoTrue: found.alsoTrue, hints: state.demonyms }];
    });
  },
};

// Other works of the same kind with the same Italian or English title, or that retell the same one.
async function findSharedTitles(wikidata: Wikidata, works: Subject[], kind: string): Promise<Set<string>> {
  const ids = works.map((w) => w.id).sort();
  const same = await wikidata.queryEach(ids, 40, (values) => `SELECT DISTINCT ?item WHERE {
  VALUES ?item { ${values} }
  ?item rdfs:label ?title. FILTER(LANG(?title) IN ("it", "en"))
  ?other rdfs:label ?title. FILTER(?other != ?item)
  ${kind}
}`);
  return new Set(same.map(({ item }) => item));
}

const NOVELS = 'Q8261 Q7725634 Q47461344 Q149537 Q49084 Q25379 Q5185279 Q1667921 Q27560760 Q35760 Q482 Q12765855 Q83790 Q37484 Q699 Q1760610';
// Anonymous works, and teachings handed down by others, such as those of Jesus or the Buddha.
const SACRED_OR_FOLK = ['Q4233718', 'Q302', 'Q9441'];

const authors: Template = {
  id: 'libro',
  category: 'Letteratura',
  ask: (title) => `Chi ha scritto «${title}»?`,
  yearSpan: 60,
  async collect(wikidata, skipped) {
    const classes = `VALUES ?class { ${NOVELS.split(' ').map((id) => `wd:${id}`).join(' ')} } ?item wdt:P31 ?class; wdt:P50 ?someone.`;
    const famous = await findSubjects(wikidata, classes, 38);
    const italian = await findSubjects(wikidata, `${classes} ?item wdt:P407 wd:Q652.`, 12);
    const all = [...new Map([...famous, ...italian].map((s) => [s.id, s])).values()];
    const shared = await findSharedTitles(wikidata, all, '?other wdt:P50 ?otherAuthor. FILTER NOT EXISTS { ?item wdt:P50 ?otherAuthor. }');
    count(skipped, 'titolo condiviso', shared.size);
    const works = await mostRead(wikidata, all.filter(({ id }) => !shared.has(id)), 520, skipped, 400);

    const certain = await certainValues(wikidata, works.map((w) => w.id).sort(), 'P50', skipped);
    const writerIds = [...new Set([...certain.values()].map((c) => c.value))].sort();
    const [people, kinds, countries, births] = [
      await describe(wikidata, writerIds),
      await valuesOf(wikidata, writerIds, 'P31'),
      await valuesOf(wikidata, writerIds, 'P27'),
      await valuesOf(wikidata, writerIds, 'P569'),
    ];
    return works.flatMap((subject) => {
      const found = certain.get(subject.id);
      const person = found && people.get(found.value);
      if (!person) return [];
      if (!kinds.get(found.value)?.includes(HUMAN) || SACRED_OR_FOLK.includes(found.value)) {
        return count(skipped, 'autore non certo', 1), [];
      }
      const answer: Choice = { id: found.value, ...person, groups: countries.get(found.value) ?? [], year: yearOf(births.get(found.value)) };
      return [{ subject, answer, alsoTrue: found.alsoTrue }];
    });
  },
};

const FILM_CLASSES = 'wd:Q11424 wd:Q29168811 wd:Q202866 wd:Q24862 wd:Q506240 wd:Q226730 wd:Q93204';

const directors: Template = {
  id: 'film',
  category: 'Cinema',
  ask: (title) => `Chi ha diretto il film «${title}»?`,
  yearSpan: 15,
  async collect(wikidata, skipped) {
    const films = 'VALUES ?class { wd:Q11424 wd:Q29168811 } ?item wdt:P31 ?class.';
    const famous = await findSubjects(wikidata, films, 62);
    const italian = await findSubjects(wikidata, `${films} ?item wdt:P495 wd:${ITALY}.`, 24);
    const all = [...new Map([...famous, ...italian].map((s) => [s.id, s])).values()];
    const shared = await findSharedTitles(wikidata, all, `VALUES ?otherClass { ${FILM_CLASSES} } ?other wdt:P31 ?otherClass.`);
    // Italian Wikipedia writes the year only when several films share the title.
    for (const { id, article } of all) if (/\(film .*\d{4}\)$/.test(article)) shared.add(id);
    count(skipped, 'titolo condiviso', shared.size);
    const remakes = await wikidata.queryEach(all.map((f) => f.id).sort(), 150, (values) => `SELECT DISTINCT ?item WHERE {
  VALUES ?item { ${values} }
  { ?item wdt:P144 ?other. } UNION { ?other wdt:P144 ?item. }
  VALUES ?class { ${FILM_CLASSES} } ?other wdt:P31 ?class.
}`);
    const isRemade = new Set(remakes.map(({ item }) => item));
    count(skipped, 'rifacimento', isRemade.size);
    const works = await mostRead(wikidata, all.filter(({ id }) => !shared.has(id) && !isRemade.has(id)), 480, skipped, 600);

    const ids = works.map((w) => w.id).sort();
    const certain = await certainValues(wikidata, ids, 'P57', skipped);
    const [people, countries, releases] = [
      await describe(wikidata, [...certain.values()].map((c) => c.value)),
      await valuesOf(wikidata, ids, 'P495'),
      await valuesOf(wikidata, ids, 'P577'),
    ];
    // A director belongs where and when their films were made.
    const careers = new Map<string, { groups: Set<string>; years: number[] }>();
    for (const [film, { value }] of certain) {
      const career = careers.get(value) ?? { groups: new Set(), years: [] };
      for (const country of countries.get(film) ?? []) career.groups.add(country);
      const year = yearOf(releases.get(film));
      if (year !== undefined) career.years.push(year);
      careers.set(value, career);
    }
    return works.flatMap((subject) => {
      const found = certain.get(subject.id);
      const person = found && people.get(found.value);
      if (!person) return [];
      const { groups, years } = careers.get(found.value)!;
      const year = years.length > 0 ? years.sort((a, b) => a - b)[Math.floor(years.length / 2)] : undefined;
      const answer: Choice = { id: found.value, ...person, groups: [...groups], year };
      return [{ subject, answer, alsoTrue: found.alsoTrue }];
    });
  },
};

export const TEMPLATES: Template[] = [capitals, landmarks, authors, directors];
