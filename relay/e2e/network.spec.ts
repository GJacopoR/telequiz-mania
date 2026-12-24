import { answer, answers, startMatch } from '../../e2e/fixtures';
import { expect, expectInSync, note, quizOf, roomOf, seconds, stateOf, test, type Device } from './stage';

const online = async ({ page }: Device) => (await stateOf(page).catch(() => null))?.online ?? false;

for (const kind of ['chrome', 'safari'] as const) {
  test(`a phone sleeps for 60 seconds during a match, ${kind}`, async ({ stage }) => {
    const { host, anna, bruno } = await stage.party();
    const [sleeper, other] = kind === 'chrome' ? [anna, bruno] : [bruno, anna];
    await startMatch(host.page, 5);
    const { playerId } = await stateOf(sleeper.page);
    const cdp = kind === 'chrome' ? await sleeper.context.newCDPSession(sleeper.page) : null;
    sleeper.wire.silence();
    await cdp?.send('Page.setWebLifecycleState', { state: 'frozen' });
    const start = Date.now();
    await expect.poll(async () => (await roomOf(host.page)).players.find((p) => p.id === playerId)!.connected, { timeout: 45_000 }).toBe(false);
    const noticedMs = Date.now() - start;
    await other.page.waitForTimeout(60_000 - noticedMs);
    await cdp?.send('Page.setWebLifecycleState', { state: 'active' });
    sleeper.wire.restore();
    const wake = Date.now();
    await expectInSync(host.page, [anna.page, bruno.page]);
    const backMs = Date.now() - wake;
    expect((await stateOf(sleeper.page)).playerId).toBe(playerId);
    expect(backMs).toBeLessThan(10_000);
    note(`telefono ${kind} addormentato 60 s: l'host se ne accorge in ${seconds(noticedMs)}, rientro in ${seconds(backMs)} con lo stesso posto`);
  });

  test(`after standby the WebSocket hangs for ever, ${kind}`, async ({ stage }) => {
    const host = await stage.host();
    const link = await stage.link(host);
    // WebKit bug 308073: from a given moment, and until the page is loaded again, no WebSocket ever opens.
    const phone = await stage.guest(kind, link, 'Carla Prova', () => {
      const Real = window.WebSocket;
      window.WebSocket = new Proxy(Real, {
        construct: (target, args) => ((window as any).hangs ? { readyState: 0, close() {}, send() {} } : Reflect.construct(target, args)),
      });
    });
    await startMatch(host.page);
    await answer(phone.page, 'right');
    const { playerId } = await stateOf(phone.page);
    await phone.page.evaluate(() => void ((window as any).hangs = true));
    phone.wire.cut();
    phone.wire.restore();
    const start = Date.now();
    await expect.poll(async () => (await phone.page.evaluate(() => !(window as any).hangs).catch(() => false)) && (await online(phone)), { timeout: 20_000, intervals: [50] }).toBe(true);
    await expectInSync(host.page, [phone.page]);
    const backMs = Date.now() - start;
    expect((await stateOf(phone.page)).playerId).toBe(playerId);
    expect(backMs).toBeLessThan(10_000);
    const reloads = await phone.page.evaluate(() => JSON.parse(localStorage['telequiz:relayReport']).filter((e: any) => e.kind === 'reload').length);
    expect(reloads).toBe(1);
    note(`WebSocket bloccato, ${kind}: una ricarica automatica, rientro in ${seconds(backMs)} con lo stesso posto`);
  });
}

test('the Internet connection is down for everyone for 30 seconds', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  await startMatch(host.page);
  await answer(anna.page, 'right');
  const devices = [host, anna, bruno];
  devices.forEach((d) => d.wire.cut());
  await expect.poll(async () => (await Promise.all(devices.map(online))).some(Boolean)).toBe(false);
  await host.page.waitForTimeout(30_000);
  devices.forEach((d) => d.wire.restore());
  const start = Date.now();
  await expectInSync(host.page, [anna.page, bruno.page]);
  expect(Date.now() - start).toBeLessThan(15_000);
  // Meanwhile the match went on in the host's page.
  expect((await quizOf(host.page)).step).not.toBe('question');
  expect((await quizOf(host.page)).standings[0]).toMatchObject({ nickname: 'Anna Prova' });
  note(`Internet spento 30 s per tutti: rientro in ${seconds(Date.now() - start)}`);
});

test('the host is a phone, and spends 10 seconds in another app', async ({ stage }) => {
  const host = await stage.host({ viewport: { width: 412, height: 839 }, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true });
  const phone = await stage.guest('safari', await stage.link(host), 'Bruno Prova');
  await startMatch(host.page);
  await expect(answers(phone.page)).toHaveCount(4);
  const cdp = await host.context.newCDPSession(host.page);
  await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
  await phone.page.waitForTimeout(10_000);
  await cdp.send('Page.setWebLifecycleState', { state: 'active' });
  const start = Date.now();
  await expectInSync(host.page, [phone.page]);
  await answer(phone.page, 'right');
  await expect.poll(async () => (await quizOf(host.page)).step).toBe('reveal');
  expect((await quizOf(host.page)).results[0].points).toBeGreaterThan(0);
  expect(Date.now() - start).toBeLessThan(10_000);
  note(`telefono come host sospeso 10 s (emulato): di nuovo in gioco in ${seconds(Date.now() - start)}`);
});

for (const kind of ['chrome', 'safari'] as const) {
  test(`a tap that comes before the connection is not lost, ${kind}`, async ({ stage }) => {
    const host = await stage.host();
    const guest = await stage.guest(kind, await stage.link(host), 'Dora Prova', undefined, 2_000);
    await expectInSync(host.page, [guest.page]);
  });
}
