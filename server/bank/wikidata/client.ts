import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { readJson, writeJson } from '../../src/json-file';

const ENDPOINT = 'https://query.wikidata.org/sparql';
// Wikimedia asks every client to say who it is and how to reach its authors.
export const USER_AGENT = 'TelequizMania/1.0 (https://github.com/GJacopoR/telequiz-mania; contact via GitHub) bank-fetch';
const PAUSE_MS = 1_500;
const WIKIPEDIA_PAUSE_MS = 1_500;
// The service stops queries at 60 seconds.
const TIMEOUT_MS = 75_000;
const MAX_ATTEMPTS = 5;

export type Row = Record<string, string>;

interface Answer {
  fetchedAt: string;
  rows: Row[];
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

  // A call to the Wikipedia API, Italian unless told otherwise, kept like the queries.
  async wikipedia(params: Record<string, string>, language = 'it'): Promise<unknown> {
    const query = new URLSearchParams({ format: 'json', formatversion: '2', ...params });
    const key = language === 'it' ? query.toString() : `${language}:${query}`;
    const path = join(this.cacheDir, 'wikipedia', `${createHash('sha1').update(key).digest('hex')}.json`);
    const saved = readJson(path);
    if (saved !== undefined) return saved;
    const answer = await this.retrying(async () => {
      const response = await this.fetchUrl(`https://${language}.wikipedia.org/w/api.php?${query}`, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw this.failure(response);
      return response.json();
    }, WIKIPEDIA_PAUSE_MS);
    writeJson(path, answer);
    return answer;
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
