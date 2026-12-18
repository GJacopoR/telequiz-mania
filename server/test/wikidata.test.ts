import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Wikidata, parseRows } from '../bank/wikidata/client';
import { onlyCertain } from '../bank/wikidata/facts';
import { generate, givesAway, MAX_OPTION, type Fact } from '../bank/wikidata/generate';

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

  it('adds up page views from every part of the answer', async () => {
    const parts = [
      { continue: { pvipcontinue: 'x', continue: '||' }, query: { pages: [{ title: 'Colosseo', pageviews: { '1': 10, '2': null } }, { title: 'Abido' }] } },
      { query: { pages: [{ title: 'Colosseo' }, { title: 'Abido', pageviews: { '1': 3 } }] } },
    ];
    const fetchUrl = vi.fn(async (..._args: Parameters<typeof fetch>) => reply(200, JSON.stringify(parts.shift())));
    const views = await new Wikidata(dir, fetchUrl, async () => {}).views(['Colosseo', 'Abido', 'Nessuno']);
    expect([...views]).toEqual([['Colosseo', 10], ['Abido', 3], ['Nessuno', 0]]);
    expect(String(fetchUrl.mock.calls[1][0])).toContain('pvipcontinue=x');
  });

  it('keeps answers, so a second run does not ask again', async () => {
    const fetchUrl = vi.fn(async () => reply(200, json([])));
    await new Wikidata(dir, fetchUrl, async () => {}).query('SELECT 3');
    await new Wikidata(dir, fetchUrl, async () => {}).query('SELECT 3');
    expect(fetchUrl).toHaveBeenCalledOnce();
  });

  it('identifies itself without personal details', async () => {
    const fetchUrl = vi.fn(async (..._args: Parameters<typeof fetch>) => reply(200, json([])));
    await new Wikidata(dir, fetchUrl, async () => {}).query('SELECT 4');
    const agent = (fetchUrl.mock.calls[0][1]!.headers as Record<string, string>)['User-Agent'];
    expect(agent).toMatch(/^quiz-content-generator\/1\.0 \(/);
    expect(agent).not.toMatch(/@|telequiz|jacopo/i);
  });
});

describe('certain facts', () => {
  const row = (item: string, value: string, extra: object = {}) => ({ item, value, rank: 'NormalRank', ...extra });

  it('keeps one current value, and returns the outdated ones apart', () => {
    const skipped = {};
    const certain = onlyCertain(
      [row('Q1', 'A'), row('Q1', 'B', { end: '1990' }), row('Q1', 'C', { rank: 'DeprecatedRank' }), row('Q2', 'D'), row('Q2', 'E'), row('Q3', '?'), row('Q4', 'F', { doubt: 'Q18122778' })],
      skipped,
    );
    expect([...certain]).toEqual([['Q1', { value: 'A', alsoTrue: ['B', 'C'] }]]);
    expect(skipped).toEqual({ 'più risposte': 1, 'risposta incerta o superata': 2 });
  });
});

describe('generator', () => {
  const choice = (id: string, name: string, fame: number, groups = ['europa'], year?: number) => ({ id, name, fame, groups, year });
  const capitals = [
    choice('C1', 'Parigi', 300), choice('C2', 'Madrid', 290), choice('C3', 'Lisbona', 250), choice('C4', 'Vienna', 260),
    choice('C5', 'Berna', 200), choice('C6', 'Tokyo', 300, ['asia']), choice('C7', 'Seul', 280, ['asia']),
  ];
  const fact = (id: string, name: string, answer: (typeof capitals)[number], alsoTrue: string[] = []): Fact => ({
    subject: { id, name, fame: 100 }, answer, alsoTrue,
  });
  const ask = (state: string) => `Qual è la capitale di questo Stato: ${state}?`;
  const run = (facts: Fact[]) => generate(facts, { template: 'capitale', ask, asOf: '2026-12-17' });
  // Wrong answers come from the answers of the other facts.
  const others = capitals.map((capital, i) => fact(`Q${100 + i}`, `Altro ${'ABCDEFG'[i]}`, capital));

  it('writes questions with the right answer first and three wrong ones from the same continent', () => {
    const { questions } = run([fact('Q142', 'Francia', capitals[0]), ...others.slice(1)]);
    expect(questions.find((q) => q.id === 'wd-capitale-q142')).toMatchObject({
      id: 'wd-capitale-q142', text: 'Qual è la capitale di questo Stato: Francia?', correctIndex: 0,
      source: 'wikidata:Q142', asOf: '2026-12-17', reviewed: false,
    });
    const { options } = questions.find((q) => q.id === 'wd-capitale-q142')!;
    expect(options[0]).toBe('Parigi');
    expect(options).not.toContain('Tokyo');
    expect(options).not.toContain('Seul');
    expect(new Set(options).size).toBe(4);
  });

  it('prefers wrong answers from the same continent over equally famous ones elsewhere', () => {
    const asian = Array.from({ length: 9 }, (_, i) => fact(`Q${200 + i}`, `Asia ${'ABCDEFGHI'[i]}`, choice(`A${i}`, `Asiatica ${'ABCDEFGHI'[i]}`, 300, ['asia'])));
    const { questions } = run([fact('Q142', 'Francia', capitals[0]), ...others.slice(1, 5), ...asian]);
    expect(questions.find((q) => q.id === 'wd-capitale-q142')!.options.some((o) => o.startsWith('Asiatica'))).toBe(false);
  });

  it('never offers a value that Wikidata also gives', () => {
    for (let i = 0; i < 5; i++) {
      const { questions } = run([fact(`Q${i}`, `Stato ${'ABCDE'[i]}`, capitals[0], ['C2', 'C3']), ...others.slice(1)]);
      const { options } = questions.find((q) => q.id === `wd-capitale-q${i}`)!;
      expect(options).not.toContain('Madrid');
      expect(options).not.toContain('Lisbona');
    }
  });

  it('gives the same questions on every run', () => {
    const facts = [fact('Q142', 'Francia', capitals[0]), ...others.slice(1)];
    expect(run(facts)).toEqual(run([...facts].reverse()));
  });

  it('skips giveaways, shared titles, long texts and facts without enough wrong answers', () => {
    const { questions, skipped } = run([
      fact('Q1', 'Repubblica di Parigi', capitals[0]),
      fact('Q2', 'Atlantide', capitals[1]), fact('Q3', 'Atlantide', capitals[2]),
      fact('Q4', 'Uno Stato con un nome lunghissimo che non sta sullo schermo', capitals[3]),
      fact('Q5', 'Lontania', { ...capitals[4], name: 'B'.repeat(MAX_OPTION + 1) }),
    ]);
    expect(questions).toEqual([]);
    expect(skipped).toEqual({ 'la domanda rivela la risposta': 1, 'titolo condiviso': 2, 'testo troppo lungo': 2 });
    expect(run([fact('Q9', 'Solitaria', capitals[0])]).skipped).toEqual({ 'poche risposte sbagliate credibili': 1 });
  });

  it('notices the answer hidden in another form', () => {
    expect(givesAway('Grande muraglia cinese', 'Cina')).toBe(false);
    expect(givesAway('Città del Messico', 'Messico')).toBe(true);
    expect(givesAway('Ponte di Rialto', 'Messico')).toBe(false);
    expect(givesAway('Grande muraglia cinese', 'cinese')).toBe(true);
  });

  it('makes two fifths easy, two medium and one hard, by fame', () => {
    const facts = Array.from({ length: 10 }, (_, i) => ({ ...fact(`Q${i}`, '', capitals[i % 5]), subject: { id: `Q${i}`, name: `Stato ${'ABCDEFGHIJ'[i]}`, fame: 1000 - i } }));
    expect(run(facts).questions.map((q) => q.difficulty)).toEqual([1, 1, 1, 1, 2, 2, 2, 2, 3, 3]);
  });
});
