import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Wikidata, parseRows } from '../bank/wikidata/client';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'telequiz-'));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const json = (rows: object[]) => JSON.stringify({ results: { bindings: rows } });
const reply = (status: number, body = '', headers: Record<string, string> = {}) => new Response(body, { status, headers });

describe('client', () => {
  it('reads ids, texts and unknown values', () => {
    const rows = parseRows(json([{
      item: { type: 'uri', value: 'http://www.wikidata.org/entity/Q90' },
      title: { type: 'literal', value: 'Parigi' },
      value: { type: 'uri', value: 'http://www.wikidata.org/.well-known/genid/abc' },
    }]));
    expect(rows).toEqual([{ item: 'Q90', title: 'Parigi', value: '?' }]);
  });

  it('reads Italian Wikipedia unless told otherwise, and caches each language apart', async () => {
    const fetchUrl = vi.fn(async (url: RequestInfo | URL) => reply(200, JSON.stringify({ url: String(url) })));
    const wikidata = new Wikidata(dir, fetchUrl, async () => {});
    const params = { action: 'query', titles: 'Roma' };
    expect(await wikidata.wikipedia(params)).toMatchObject({ url: expect.stringMatching(/^https:\/\/it\.wikipedia\.org\/w\/api\.php\?/) });
    expect(await wikidata.wikipedia(params, 'en')).toMatchObject({ url: expect.stringMatching(/^https:\/\/en\.wikipedia\.org\/w\/api\.php\?/) });
    await wikidata.wikipedia(params, 'en');
    expect(fetchUrl).toHaveBeenCalledTimes(2);
  });

  it('retries a timeout, a cut answer and a busy server, waiting as asked', async () => {
    const waits: number[] = [];
    const answers = [
      reply(200, '{"results":{"bindings":[ java.util.concurrent.TimeoutException'),
      reply(200, '{"results":{"bin'),
      reply(429, '', { 'retry-after': '7' }),
      reply(502),
      reply(200, json([{ item: { type: 'uri', value: 'http://www.wikidata.org/entity/Q1' } }])),
    ];
    const fetchUrl = vi.fn(async () => answers.shift()!);
    const wikidata = new Wikidata(dir, fetchUrl, async (ms) => waits.push(ms));
    expect(await wikidata.query('SELECT 1')).toEqual([{ item: 'Q1' }]);
    expect(fetchUrl).toHaveBeenCalledTimes(5);
    expect(waits.filter((ms) => ms > 2_000)).toEqual([5_000, 10_000, 7_000, 40_000]);
  });

  it('gives up after five attempts, and at once on a wrong query', async () => {
    const busy = new Wikidata(dir, async () => reply(503), async () => {});
    await expect(busy.query('SELECT 1')).rejects.toThrow('503');
    const wrong = vi.fn(async () => reply(400));
    await expect(new Wikidata(dir, wrong, async () => {}).query('SELECT 2')).rejects.toThrow('va corretta');
    expect(wrong).toHaveBeenCalledOnce();
  });

  it('keeps answers, so a second run does not ask again', async () => {
    const fetchUrl = vi.fn(async () => reply(200, json([])));
    await new Wikidata(dir, fetchUrl, async () => {}).query('SELECT 3');
    await new Wikidata(dir, fetchUrl, async () => {}).query('SELECT 3');
    expect(fetchUrl).toHaveBeenCalledOnce();
  });

  it('identifies itself with the project and how to reach it, as Wikimedia asks', async () => {
    const fetchUrl = vi.fn(async (..._args: Parameters<typeof fetch>) => reply(200, json([])));
    await new Wikidata(dir, fetchUrl, async () => {}).query('SELECT 4');
    const agent = (fetchUrl.mock.calls[0][1]!.headers as Record<string, string>)['User-Agent'];
    expect(agent).toBe('TelequizMania/1.0 (https://github.com/GJacopoR/telequiz-mania; contact via GitHub) bank-fetch');
    expect(agent).not.toMatch(/@/);
  });

});
