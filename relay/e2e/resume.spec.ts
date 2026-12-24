import { answer, answers, button, startMatch } from '../../e2e/fixtures';
import { expect, expectInSync, note, notice, quizOf, roomOf, seconds, stateOf, test } from './stage';

const left = async (page: Parameters<typeof quizOf>[0]) => page.evaluate(() => (window.telequiz.getState().room!.game as any).endsAt - Date.now());

for (const waitMs of [500, 3_000, 7_000, 11_000, 14_000]) {
  test(`the host page reloads ${waitMs / 1000} s into a question`, async ({ stage }) => {
    const { host, anna, bruno } = await stage.party();
    await startMatch(host.page);
    await answer(anna.page, 'right');
    await answer(bruno.page, 'wrong');
    await button(host.page, 'Prossima domanda').click();
    await expect(answers(anna.page)).toHaveCount(4);
    await answer(anna.page, 'right');
    await host.page.waitForTimeout(waitMs);
    const before = await quizOf(host.page);
    const leftBefore = await left(host.page);
    const start = Date.now();
    await host.page.reload({ waitUntil: 'commit' });
    await expectInSync(host.page, [anna.page, bruno.page]);
    const tookMs = Date.now() - start;
    const after = await quizOf(host.page);
    const leftAfter = await left(host.page);
    expect(after).toMatchObject({ step: 'question', index: before.index, question: before.question, standings: before.standings, answeredIds: before.answeredIds });
    // The time away does not count, the time on screen does.
    expect(leftBefore - leftAfter).toBeGreaterThan(-600);
    expect(leftBefore - leftAfter).toBeLessThan(tookMs + 600);
    expect(tookMs).toBeLessThan(5_000);
    note(`ricarica host dopo ${waitMs / 1000} s: tutti di nuovo in gioco in ${seconds(tookMs)}, secondi rimasti ${(leftBefore / 1000).toFixed(1)} -> ${(leftAfter / 1000).toFixed(1)}`);

    // The answer given before still counts, and the other can still answer.
    expect((await stateOf(anna.page)).own).not.toBeNull();
    await answer(bruno.page, 'right');
    await expect.poll(async () => (await quizOf(host.page)).step).toBe('reveal');
    expect((await quizOf(host.page)).results.every((r: any) => r.points > 0)).toBe(true);
  });
}

test('the host page is closed for two minutes in the middle of a question', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  await startMatch(host.page);
  await answer(anna.page, 'right');
  await host.page.waitForTimeout(4_000);
  const before = await quizOf(host.page);
  const leftBefore = await left(host.page);
  await host.page.close();
  await expect.poll(async () => (await stateOf(anna.page)).online).toBe(false);
  await anna.page.waitForTimeout(120_000);
  const start = Date.now();
  host.page = await host.context.newPage();
  await host.page.goto(`${host.wire.url}/host`, { waitUntil: 'commit' });
  await expectInSync(host.page, [anna.page, bruno.page]);
  const tookMs = Date.now() - start;
  const after = await quizOf(host.page);
  expect(after).toMatchObject({ step: 'question', question: before.question, answeredIds: before.answeredIds });
  expect(Math.abs(leftBefore - (await left(host.page)))).toBeLessThan(tookMs + 600);
  expect(tookMs).toBeLessThan(5_000);
  note(`host chiuso per 2 minuti: ripresa in ${seconds(tookMs)}, secondi rimasti ${(leftBefore / 1000).toFixed(1)} -> ${((await left(host.page)) / 1000).toFixed(1)}`);
});

test('reveal, standings, podium and a tournament survive a reload', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  const guests = [anna.page, bruno.page];
  await button(host.page, 'Torneo').click();
  await button(host.page, 'Inizia torneo').click();
  await answer(anna.page, 'right');
  await answer(bruno.page, 'wrong');
  for (let i = 0; i < 5; i++) {
    if (i > 0) await button(host.page, /^Salta/).click();
    await expect.poll(async () => (await quizOf(host.page)).step).toBe('reveal');
    if (i === 0) {
      const before = await quizOf(host.page);
      await host.page.reload();
      await expectInSync(host.page, guests);
      expect(await quizOf(host.page)).toMatchObject({ step: 'reveal', results: before.results, standings: before.standings });
      await expect.poll(async () => (await quizOf(host.page)).step, { timeout: 15_000 }).toBe('leaderboard');
      await host.page.reload();
      await expectInSync(host.page, guests);
      expect(await quizOf(host.page)).toMatchObject({ step: 'leaderboard', standings: before.standings });
    }
    await button(host.page, /^(Prossima domanda|Vai al podio)$/).click();
  }
  const podium = await roomOf(host.page);
  expect(podium.game?.step).toBe('finished');
  await host.page.reload();
  await expectInSync(host.page, guests);
  expect(await roomOf(host.page)).toMatchObject({ game: { step: 'finished', standings: podium.game!.standings }, tournament: podium.tournament });
});

test('a second host page takes over, and the first one takes the match back only with a tap, from where it is', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  await startMatch(host.page);
  const second = await host.context.newPage();
  await second.goto(`${host.wire.url}/host`);
  await expectInSync(second, [anna.page, bruno.page]);
  await answer(anna.page, 'right');
  await answer(bruno.page, 'wrong');
  await button(second, 'Prossima domanda').click();
  await expect.poll(async () => (await quizOf(second)).index).toBe(1);
  const { standings } = await quizOf(second);
  expect(standings[0].score).toBeGreaterThan(0);

  // Looking at the first page again does not take the match away from the second.
  await host.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await host.page.waitForTimeout(3_000);
  expect((await stateOf(host.page)).online).toBe(false);
  await expectInSync(second, [anna.page, bruno.page]);

  await button(host.page, 'Continua qui').click();
  await expectInSync(host.page, [anna.page, bruno.page]);
  expect(await quizOf(host.page)).toMatchObject({ index: 1, standings });
  await expect(notice(second)).toContainText('Il gioco è aperto altrove');
});

test('a host page that slept while another one went on does not bring the match back in time', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  await startMatch(host.page);
  // What was open stays dead, and nothing new opens: this page never hears that it has been replaced.
  await host.page.evaluate(() => {
    const Real = window.WebSocket;
    window.WebSocket = new Proxy(Real, { construct: () => ({ readyState: 0, close() {}, send() {} }) });
    Object.assign(window, { wakeUp: () => (window.WebSocket = Real) });
  });
  host.wire.silence();
  host.wire.restore();
  const second = await host.context.newPage();
  await second.goto(`${host.wire.url}/host`);
  await expectInSync(second, [anna.page, bruno.page]);
  await answer(anna.page, 'right');
  await answer(bruno.page, 'wrong');
  await button(second, 'Prossima domanda').click();
  await expect.poll(async () => (await quizOf(second)).index).toBe(1);
  const { standings } = await quizOf(second);

  await host.page.evaluate(() => void (window as any).wakeUp());
  await expect(notice(second)).toContainText('Il gioco è aperto altrove', { timeout: 40_000 });
  await expectInSync(host.page, [anna.page, bruno.page]);
  expect(await quizOf(host.page)).toMatchObject({ index: 1, standings });
});
