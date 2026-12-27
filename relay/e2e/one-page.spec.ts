import type { Page } from '@playwright/test';
import { answer, answers, button, guess, hiddenWord, startCatena, startMatch } from '../../e2e/fixtures';
import { expect, expectInSync, note, notice, quizOf, roomOf, seconds, stateOf, test, type Device } from './stage';

// One page hosts. The match lives in it: nobody can take it from there, and it ends with that page.
const ELSEWHERE = 'Il gioco è aperto in un’altra scheda';

async function open(host: Device) {
  const page = await host.context.newPage();
  await page.goto(`${host.wire.url}/host`);
  await page.waitForFunction(() => window.telequiz);
  return page;
}
// As when someone goes back to its tab.
const look = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

for (const game of ['quiz', 'catena'] as const) {
  test(`a second page cannot touch a match in progress, not even while the first one has no Internet: ${game}`, async ({ stage }) => {
    const { host, anna, bruno } = await stage.party();
    const guests = [anna.page, bruno.page];
    if (game === 'quiz') {
      await startMatch(host.page);
      await answer(anna.page, 'right');
      await answer(bruno.page, 'wrong');
      await button(host.page, 'Prossima domanda').click();
      await expect.poll(async () => (await quizOf(host.page)).index).toBe(1);
    } else {
      await startCatena(host.page);
      await guess(anna.page, await hiddenWord(anna.page));
      await button(host.page, 'Salta').click();
      await expect.poll(async () => (await roomOf(host.page)).game?.step).toBe('reveal');
    }
    const { index, standings } = (await roomOf(host.page)).game!;
    expect(standings[0].score).toBeGreaterThan(0);

    const second = await open(host);
    await expect(notice(second)).toContainText(ELSEWHERE);
    await expect(second.getByRole('button', { name: 'Continua qui' })).toHaveCount(0);
    await expectInSync(host.page, guests);

    // Only the first page loses its line, for longer than the relay waits for a host that is silent.
    await host.page.evaluate(() => {
      const Real = window.WebSocket;
      window.WebSocket = new Proxy(Real, { construct: () => ({ readyState: 0, close() {}, send() {} }) });
      Object.assign(window, { openLine: () => (window.WebSocket = Real) });
    });
    host.wire.silence();
    host.wire.restore();
    await expect.poll(async () => (await stateOf(anna.page)).online, { timeout: 45_000 }).toBe(false);
    await look(second);
    await second.waitForTimeout(1_500);
    await button(second, 'L’ho chiusa').click();
    await second.waitForTimeout(1_500);
    await expect(notice(second)).toContainText(ELSEWHERE);
    expect((await stateOf(second)).online).toBe(false);
    expect((await stateOf(anna.page)).online).toBe(false);

    await host.page.evaluate(() => void (window as any).openLine());
    await expectInSync(host.page, guests, 20_000);
    const after = await roomOf(host.page);
    expect(after.game).toMatchObject({ kind: game, standings });
    expect(after.game!.index).toBeGreaterThanOrEqual(index);
    await expect(notice(second)).toContainText(ELSEWHERE);
  });
}

test('the same page goes on after its line drops, with the answers and the time of the question', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  await startMatch(host.page);
  await answer(anna.page, 'right');
  const before = await quizOf(host.page);
  let loads = 0;
  host.page.on('load', () => loads++);
  host.wire.cut();
  await expect.poll(async () => (await stateOf(host.page)).online).toBe(false);
  await host.page.waitForTimeout(4_000);
  host.wire.restore();
  const start = Date.now();
  await expectInSync(host.page, [anna.page, bruno.page]);
  note(`linea dell'host caduta per 4 s: tutti di nuovo in gioco in ${seconds(Date.now() - start)}`);
  expect(await quizOf(host.page)).toMatchObject({ step: 'question', question: before.question, answeredIds: before.answeredIds, endsAt: before.endsAt });
  await answer(bruno.page, 'right');
  await expect.poll(async () => (await quizOf(host.page)).step).toBe('reveal');
  expect((await quizOf(host.page)).results.every((r: any) => r.points > 0)).toBe(true);
  expect(loads).toBe(0);
});

test('a reload in the middle of a Quiz resumes nothing: the same players in the lobby, and a new match from zero', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  const guests = [anna.page, bruno.page];
  await startMatch(host.page);
  await answer(anna.page, 'right');
  await answer(bruno.page, 'wrong');
  await button(host.page, 'Prossima domanda').click();
  await expect(answers(anna.page)).toHaveCount(4);
  const { code, players } = await roomOf(host.page);

  await host.page.reload();
  await expectInSync(host.page, guests);
  for (const page of [host.page, ...guests]) expect(await roomOf(page)).toMatchObject({ code, players, phase: 'lobby', game: null });
  await expect(anna.page.getByText('Gioco scelto')).toBeVisible();
  await expect(notice(host.page)).toHaveCount(0);

  await startMatch(host.page);
  await expectInSync(host.page, guests);
  expect(await quizOf(anna.page)).toMatchObject({ index: 0, step: 'question', answeredIds: [], standings: [{ score: 0 }, { score: 0 }] });
});

test('when the page that hosts closes, the match is over and another page opens the lobby', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  const guests = [anna.page, bruno.page];
  await startCatena(host.page);
  const second = await open(host);
  await expect(notice(second)).toContainText(ELSEWHERE);
  await host.page.close();
  await button(second, 'L’ho chiusa').click();
  await expectInSync(second, guests);
  await expect(notice(second)).toHaveCount(0);
  expect(await roomOf(second)).toMatchObject({ phase: 'lobby', game: null });

  // The same by just going back to its tab.
  const third = await open(host);
  await expect(notice(third)).toContainText(ELSEWHERE);
  await second.close();
  await look(third);
  await expectInSync(third, guests);
});

test('a page that crashes on a dead line leaves its place at once, and its old connection cannot disturb the next match', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  await startMatch(host.page);
  // The relay never hears that this page is gone.
  host.wire.silence();
  host.wire.restore();
  const cdp = await host.context.newCDPSession(host.page);
  const crash = host.page.waitForEvent('crash');
  cdp.send('Page.crash').catch(() => {});
  await crash;
  const next = await open(host);
  await expectInSync(next, [anna.page, bruno.page]);
  await expect(notice(next)).toHaveCount(0);
  expect((await roomOf(next)).phase).toBe('lobby');
  await startMatch(next);
  await answer(anna.page, 'right');
  // Until the relay gives up on the old one.
  await next.waitForTimeout(22_000);
  await expectInSync(next, [anna.page, bruno.page]);
  expect((await quizOf(next)).standings[0].score).toBeGreaterThan(0);
});

test('in a tournament the games that are over stay, and the one in progress starts again', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  const guests = [anna.page, bruno.page];
  await button(host.page, 'Torneo').click();
  await button(host.page, 'Inizia torneo').click();
  for (let i = 1; i <= 5; i++) {
    await answer(anna.page, 'right');
    await answer(bruno.page, 'wrong');
    await button(host.page, i === 5 ? 'Vai al podio' : 'Prossima domanda').click();
  }
  await button(host.page, 'Classifica del torneo').click();
  await expect(host.page.getByText('Dopo 1 gioco di 3')).toBeVisible();
  const { tournament } = await roomOf(host.page);
  await button(host.page, 'Prossimo gioco').click();
  await expect(host.page.getByRole('heading', { name: 'Parola 1/5' })).toBeVisible();

  await host.page.reload();
  await expectInSync(host.page, guests);
  expect(await roomOf(host.page)).toMatchObject({ game: null, tournament: { standings: tournament!.standings } });
  await button(host.page, 'Prossimo gioco').click();
  await expect(host.page.getByRole('heading', { name: 'Parola 1/5' })).toBeVisible();
  await expectInSync(host.page, guests);
});

test('a page opened next to one of another evening is refused as well, and does not touch its room', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  await startMatch(host.page);
  // By now a page that opens would make a room of its own.
  const room = await host.page.evaluate(() => {
    const longAgo = Date.now() - 30 * 60 * 60 * 1000;
    localStorage.setItem('telequiz:relayAlive', `${longAgo}`);
    localStorage.setItem('telequiz:relayHost', JSON.stringify({ ...JSON.parse(localStorage['telequiz:relayHost']), createdAt: longAgo }));
    return localStorage['telequiz:relayHost'];
  });
  const second = await open(host);
  await expect(notice(second)).toContainText(ELSEWHERE);
  expect(await second.evaluate(() => [localStorage['telequiz:relayHost'], 'telequiz:lobby' in localStorage])).toEqual([room, true]);
  await expectInSync(host.page, [anna.page, bruno.page]);
});

// Simulated: Safari can keep a page that was left, and bring it back as it was but without its place.
test('a page that the browser brings back touches nothing, and starts again from the lobby', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  await startMatch(host.page);
  await host.page.evaluate(() => void dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await expect.poll(async () => (await stateOf(anna.page)).online).toBe(false);
  // Another page has hosted in the meantime: this is its lobby.
  const lobby = await host.page.evaluate(() => (localStorage['telequiz:lobby'] = JSON.stringify({ ...JSON.parse(localStorage['telequiz:lobby']), selectedGame: 'filo' })));
  const lines = () => host.requests.filter((r) => r.startsWith('WS')).length;
  const before = lines();
  await look(host.page);
  await button(host.page, /Automatico/).click();
  await host.page.waitForTimeout(1_500);
  expect(await host.page.evaluate(() => localStorage['telequiz:lobby'])).toBe(lobby);
  expect(lines()).toBe(before);

  const loaded = host.page.waitForEvent('load', { timeout: 10_000 });
  await host.page.evaluate(() => void dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await loaded;
  await expectInSync(host.page, [anna.page, bruno.page]);
  expect(await roomOf(host.page)).toMatchObject({ phase: 'lobby', selectedGame: 'filo' });
});

test('a browser that cannot keep the place for one page does not host', async ({ stage }) => {
  const host = await stage.host();
  await host.context.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }));
  const before = host.requests.filter((r) => r.startsWith('WS')).length;
  const old = await open(host);
  await expect(notice(old)).toContainText('Questo browser non può ospitare');
  expect(host.requests.filter((r) => r.startsWith('WS'))).toHaveLength(before);
});
