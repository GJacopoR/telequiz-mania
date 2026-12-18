import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { readJson, writeJson } from '../../src/json-file';

const ENDPOINT = 'https://query.wikidata.org/sparql';
const USER_AGENT = 'quiz-content-generator/1.0 (offline use, low volume)';
const PAUSE_MS = 1_500;
const WIKIPEDIA = 'https://it.wikipedia.org/w/api.php';
const VIEWS_BATCH = 50;
const VIEWS_PAUSE_MS = 1_500;
// The service stops queries at 60 seconds.
const TIMEOUT_MS = 75_000;
const MAX_ATTEMPTS = 5;

export type Row = Record<string, string>;

interface Answer {
  fetchedAt: string;
  rows: Row[];
}

interface ViewsAnswer {
  query: { pages: { title: string; pageviews?: Record<string, number | null> }[] };
  continue?: Record<string, string>;
}

class RetryableError extends Error {
  constructor(
    message: string,
    readonly waitMs?: number,
  ) {
    super(message);
  }
}

const ENTITY = 'http://www.wikidata.org/entity/';

// An unknown value ("somebody") comes as a placeholder address.
const toValue = ({ type, value }: { type: string; value: string }) =>
  type === 'literal' ? value : value.startsWith(ENTITY) ? value.slice(ENTITY.length) : '?';

// A query that runs out of time still answers 200, with JSON cut short by an error message.
export function parseRows(body: string): Row[] {
  let data: { results: { bindings: Record<string, { type: string; value: string }>[] } };
  try {
    data = JSON.parse(body);
  } catch {
    throw new RetryableError(body.includes('TimeoutException') ? 'tempo scaduto' : 'risposta incompleta');
  }
  return data.results.bindings.map((binding) =>
    // An unknown value has no identity of its own.
    Object.fromEntries(Object.entries(binding).map(([key, value]) => [key, toValue(value)])),
  );
}

export class Wikidata {
  private lastRequestAt = 0;
  private oldest = new Date().toISOString();

  constructor(
    private readonly cacheDir: string,
    private readonly fetchUrl: typeof fetch = fetch,
    private readonly wait: (ms: number) => Promise<unknown> = sleep,
  ) {}

  // The date of the oldest answer used so far.
  get asOf() {
    return this.oldest.slice(0, 10);
  }

  // One request at a time. Answers are kept, so a second run only asks for what is missing.
  async query(sparql: string): Promise<Row[]> {
    const path = join(this.cacheDir, `${createHash('sha1').update(sparql).digest('hex')}.json`);
    let answer: Answer | undefined;
    try {
      answer = readJson(path) as Answer | undefined;
    } catch {
      // A damaged answer is asked for again.
    }
    if (!answer) {
      answer = { fetchedAt: new Date().toISOString(), rows: await this.request(sparql) };
      writeJson(path, answer);
    }
    if (answer.fetchedAt < this.oldest) this.oldest = answer.fetchedAt;
    return answer.rows;
  }

  // Splits a long list of ids into several queries.
  async queryEach(ids: string[], size: number, build: (values: string) => string): Promise<Row[]> {
    const rows: Row[] = [];
    for (let i = 0; i < ids.length; i += size) {
      rows.push(...(await this.query(build(ids.slice(i, i + size).map((id) => `wd:${id}`).join(' ')))));
    }
    return rows;
  }

  // Readers of each Italian Wikipedia article over the last 60 days, asked 50 at a time and kept by title.
  async views(titles: string[]): Promise<Map<string, number>> {
    const path = join(this.cacheDir, 'views.json');
    const known = (readJson(path) as Record<string, number> | undefined) ?? {};
    const missing = [...new Set(titles)].filter((title) => known[title] === undefined).sort();
    for (let i = 0; i < missing.length; i += VIEWS_BATCH) {
      const batch = missing.slice(i, i + VIEWS_BATCH);
      const counts = await this.retrying(() => this.askViews(batch), VIEWS_PAUSE_MS);
      for (const title of batch) known[title] = counts[title] ?? 0;
      writeJson(path, known);
    }
    return new Map(titles.map((title) => [title, known[title]]));
  }

  // Wikipedia answers in parts: each part has the views of only some of the pages.
  private async askViews(titles: string[]): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    let next: Record<string, string> | undefined = {};
    while (next) {
      const query = new URLSearchParams({ action: 'query', prop: 'pageviews', pvipdays: '60', format: 'json', formatversion: '2', titles: titles.join('|'), ...next });
      const response = await this.fetchUrl(`${WIKIPEDIA}?${query}`, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw this.failure(response);
      const body = (await response.json()) as ViewsAnswer;
      for (const { title, pageviews } of body.query.pages) {
        if (pageviews) counts[title] = Object.values(pageviews).reduce<number>((sum, day) => sum + (day ?? 0), 0);
      }
      next = body.continue;
      if (next) await this.wait(VIEWS_PAUSE_MS);
    }
    return counts;
  }

  private async request(sparql: string): Promise<Row[]> {
    return this.retrying(async () => parseRows(await this.send(sparql)), PAUSE_MS);
  }

  private async retrying<T>(action: () => Promise<T>, pauseMs: number): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      await this.wait(Math.max(0, this.lastRequestAt + pauseMs - Date.now()));
      try {
        return await action();
      } catch (error) {
        const isNetwork = error instanceof TypeError || (error as Error).name === 'TimeoutError';
        if (isNetwork) error = new RetryableError((error as Error).message);
        if (!(error instanceof RetryableError) || attempt === MAX_ATTEMPTS) throw error;
        const waitMs = error.waitMs ?? 5_000 * 2 ** (attempt - 1);
        console.warn(`  Wikidata: ${error.message}, riprovo tra ${Math.round(waitMs / 1000)} s`);
        await this.wait(waitMs);
      } finally {
        this.lastRequestAt = Date.now();
      }
    }
  }

  private async send(sparql: string): Promise<string> {
    const response = await this.fetchUrl(ENDPOINT, {
      method: 'POST',
      headers: { Accept: 'application/sparql-results+json', 'User-Agent': USER_AGENT },
      body: new URLSearchParams({ query: sparql }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return response.text();
    throw this.failure(response);
  }

  private failure(response: Response) {
    const message = `errore ${response.status}`;
    if (response.status !== 429 && response.status < 500) return new Error(`Wikidata: ${message}, la richiesta va corretta`);
    const retryAfter = Number(response.headers.get('retry-after'));
    return new RetryableError(message, retryAfter > 0 ? retryAfter * 1000 : undefined);
  }
}
