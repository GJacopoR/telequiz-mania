import { answer, answers, button, roomCode, startCatena, startFilo, startMatch, turnOn } from '../../e2e/fixtures';
import { CLOSE } from '../src/codes';
import { expect, expectInSync, note, notice, quizOf, roomOf, seconds, stateOf, test, type Device } from './stage';

const online = async ({ page }: Device) => (await stateOf(page).catch(() => null))?.online ?? false;

for (const kind of ['chrome', 'safari'] as const) {
  test(`the line of a phone is silent for 60 seconds during a match, ${kind}`, async ({ stage }) => {
    const { host, anna, bruno } = await stage.party();
    const [sleeper, other] = kind === 'chrome' ? [anna, bruno] : [bruno, anna];
    await startMatch(host.page, 5);
    const { playerId } = await stateOf(sleeper.page);
    sleeper.wire.silence();
    const start = Date.now();
    await expect.poll(async () => (await roomOf(host.page)).players.find((p) => p.id === playerId)!.connected, { timeout: 45_000 }).toBe(false);
    const noticedMs = Date.now() - start;
    await other.page.waitForTimeout(60_000 - noticedMs);
    sleeper.wire.restore();
    const wake = Date.now();
    await expectInSync(host.page, [anna.page, bruno.page]);
    const backMs = Date.now() - wake;
    expect((await stateOf(sleeper.page)).playerId).toBe(playerId);
    expect(backMs).toBeLessThan(10_000);
    note(`linea del telefono ${kind} muta per 60 s (simulato, la pagina resta sveglia): l'host se ne accorge in ${seconds(noticedMs)}, rientro in ${seconds(backMs)} con lo stesso posto`);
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

  test(`a phone that is back stays on line when its request on the dead line expires, ${kind}`, async ({ stage }) => {
    const { host, anna, bruno } = await stage.party();
    const phone = kind === 'chrome' ? anna : bruno;
    await startMatch(host.page);
    await expect(answers(phone.page).first()).toBeEnabled();
    phone.wire.silence();
    await phone.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    const asked = Date.now();
    await expect.poll(() => online(phone)).toBe(false);
    phone.wire.cut();
    phone.wire.restore();
    await expect.poll(() => online(phone), { intervals: [50] }).toBe(true);
    const connections = () => phone.requests.filter((r) => r.startsWith('WS')).length;
    const before = connections();
    // The page waits 3 seconds for each reply.
    await phone.page.waitForTimeout(Math.max(500, 4_000 - (Date.now() - asked)));
    expect(connections()).toBe(before);
    expect(await online(phone)).toBe(true);
  });
}

for (const [kind, how] of [['chrome', 'comes back after a drop'], ['safari', 'comes back after a drop'], ['chrome', 'wakes up'], ['safari', 'wakes up']] as const) {
  test(`a tap on the question of an old match does not count in the new one, when a phone ${how}: ${kind}`, async ({ stage }) => {
    const { host, anna, bruno } = await stage.party();
    const phone = kind === 'chrome' ? anna : bruno;
    const { playerId } = await stateOf(phone.page);
    // From here on, what the room says can be late.
    const late: (() => void)[] = [];
    let isLate = false;
    await phone.page.routeWebSocket(/\/relay\//, (ws) => {
      const relay = ws.connectToServer();
      relay.onMessage((message) => void (isLate && `${message}`.includes('"d"') ? late.push(() => ws.send(message)) : ws.send(message)));
    });
    phone.wire.cut();
    await expect.poll(async () => (await stateOf(phone.page)).online).toBe(false);
    phone.wire.restore();
    await expectInSync(host.page, [anna.page, bruno.page]);

    await startMatch(host.page);
    await expect(answers(phone.page).first()).toBeEnabled();
    const old = (await quizOf(phone.page)).question.text;
    if (how === 'wakes up') {
      isLate = true;
      await button(host.page, /^Termina/).click();
      await startMatch(host.page);
      await phone.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    } else {
      phone.wire.cut();
      await expect.poll(async () => (await stateOf(phone.page)).online).toBe(false);
      await host.page.reload();
      await expect(button(host.page, 'Inizia partita')).toBeEnabled();
      await startMatch(host.page);
      isLate = true;
      phone.wire.restore();
      await expect.poll(async () => (await roomOf(host.page)).players.find((p) => p.id === playerId)!.connected, { timeout: 15_000 }).toBe(true);
    }

    expect((await quizOf(phone.page)).question.text).toBe(old);
    await answers(phone.page).first().dispatchEvent('click');
    await phone.page.waitForTimeout(500);
    expect((await quizOf(host.page)).answeredIds).toEqual([]);
    // The buttons are off for this reason, and not because the time is over.
    await expect(phone.page.getByText('Riconnessione…')).toBeVisible();

    isLate = false;
    for (const arrive of late) arrive();
    await expect.poll(async () => (await quizOf(phone.page))?.question.text).toBe((await quizOf(host.page)).question.text);
    await answer(phone.page, 'right');
    await expect.poll(async () => (await quizOf(host.page)).answeredIds).toEqual([playerId]);
    await button(host.page, 'Salta il tempo').click();
    await expect.poll(async () => (await quizOf(host.page)).step).toBe('reveal');
    expect((await quizOf(host.page)).results.find((r: any) => r.playerId === playerId).points).toBeGreaterThan(0);
  });
}

for (const kind of ['chrome', 'safari'] as const) {
  test(`an answer that counted stays locked when the line drops before its reply, ${kind}`, async ({ stage }) => {
    const { host, anna, bruno } = await stage.party();
    const phone = kind === 'chrome' ? anna : bruno;
    let isLost = false;
    await phone.page.routeWebSocket(/\/relay\//, (ws) => {
      const relay = ws.connectToServer();
      relay.onMessage((message) => void (isLost && `${message}`.includes('"d"') || ws.send(message)));
    });
    phone.wire.cut();
    await expect.poll(() => online(phone)).toBe(false);
    phone.wire.restore();
    await expectInSync(host.page, [anna.page, bruno.page]);
    await startMatch(host.page);
    await expect(answers(phone.page).first()).toBeEnabled();

    isLost = true;
    const { playerId } = await stateOf(phone.page);
    const tapped = Date.now();
    await answer(phone.page, 'right');
    await expect.poll(async () => (await quizOf(host.page)).answeredIds).toEqual([playerId]);
    phone.wire.cut();
    await expect.poll(() => online(phone), { intervals: [50] }).toBe(false);
    isLost = false;
    phone.wire.restore();
    await expect.poll(() => online(phone), { intervals: [50] }).toBe(true);
    // The page waits 3 seconds for each reply.
    await phone.page.waitForTimeout(Math.max(500, 4_000 - (Date.now() - tapped)));
    await expect(phone.page.getByRole('status')).toHaveText('Risposta inviata — in attesa…');
    await expect(answers(phone.page).and(phone.page.locator('[aria-pressed=true]'))).toHaveCount(1);
  });
}

test('a word typed and not sent does not stay in the box of the next match', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  await startFilo(host.page);
  const box = anna.page.getByLabel('La tua parola');
  await box.fill('vecchia');
  anna.wire.cut();
  await expect.poll(() => online(anna)).toBe(false);
  await button(host.page, /^Termina/).click();
  await startFilo(host.page);
  await expect(box).toHaveValue('vecchia');
  anna.wire.restore();
  await expectInSync(host.page, [anna.page, bruno.page]);
  await expect(box).toHaveValue('');
});

test('the Internet connection is down for everyone for 30 seconds', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  await turnOn(host.page, 'Automatico');
  await startMatch(host.page);
  await answer(anna.page, 'right');
  const devices = [host, anna, bruno];
  devices.forEach((d) => d.wire.cut());
  await expect.poll(async () => (await Promise.all(devices.map(online))).some(Boolean)).toBe(false);
  await host.page.waitForTimeout(30_000);
  devices.forEach((d) => d.wire.restore());
  const start = Date.now();
  await expectInSync(host.page, [anna.page, bruno.page]);
  const backMs = Date.now() - start;
  expect(backMs).toBeLessThan(15_000);
  // Meanwhile the question ended in the host's page, but not even the automatic mode goes on without players.
  const game = await quizOf(host.page);
  expect(game).toMatchObject({ index: 0, standings: [{ nickname: 'Anna Prova' }, {}] });
  expect(game.step).not.toBe('question');
  await expect.poll(async () => (await quizOf(host.page)).index, { timeout: 20_000 }).toBe(1);
  note(`Internet spento 30 s per tutti: rientro in ${seconds(backMs)}`);
});

// Simulated: the page is blocked for 10 seconds. A real phone may do worse, and only a real phone can tell.
test('the host is a phone, and its page stops for 10 seconds', async ({ stage }) => {
  const host = await stage.host({ viewport: { width: 412, height: 839 }, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true });
  const phone = await stage.guest('safari', await stage.link(host), 'Bruno Prova');
  await startMatch(host.page);
  await expect(answers(phone.page)).toHaveCount(4);
  await host.page.evaluate(() => {
    for (const end = Date.now() + 10_000; Date.now() < end; );
  });
  const start = Date.now();
  await expectInSync(host.page, [phone.page]);
  await answer(phone.page, 'right');
  await expect.poll(async () => (await quizOf(host.page)).step).toBe('reveal');
  expect((await quizOf(host.page)).results[0].points).toBeGreaterThan(0);
  expect(Date.now() - start).toBeLessThan(10_000);
  note(`telefono come host fermo 10 s (simulato): di nuovo in gioco in ${seconds(Date.now() - start)}`);
});

for (const kind of ['chrome', 'safari'] as const) {
  test(`a tap that comes before the connection is not lost, ${kind}`, async ({ stage }) => {
    const host = await stage.host();
    const guest = await stage.guest(kind, await stage.link(host), 'Dora Prova', undefined, 2_000);
    await expectInSync(host.page, [guest.page]);
  });
}

test('a line that takes more than three seconds to connect gets in all the same, and keeps what was typed', async ({ stage }) => {
  const host = await stage.host();
  const phone = await stage.openPlay(await stage.link(host), 3_500);
  let reloads = 0;
  phone.on('load', () => reloads++);
  await phone.getByLabel('Il tuo nome').fill('Anna Prova');
  await expect.poll(async () => (await stateOf(phone).catch(() => null))?.online, { timeout: 25_000 }).toBe(true);
  expect(reloads).toBe(0);
  await button(phone, 'Entra in gioco').click();
  await expectInSync(host.page, [phone]);
});

test('a link with something stuck to its end works, and a broken one is explained', async ({ stage }) => {
  const host = await stage.host();
  const link = await stage.link(host);
  // As when it is copied from a message together with the full stop.
  await stage.openPlay(`${link}.)`).then((phone) => expect.poll(async () => (await stateOf(phone).catch(() => null))?.online).toBe(true));
  const broken = await stage.openPlay(link.slice(0, -3));
  await expect(notice(broken)).toContainText('Inquadra di nuovo il QR');
});

test('a network that lets no WebSocket through is explained, and tried again', async ({ stage }) => {
  const host = await stage.host();
  let isBlocked = true;
  await host.context.routeWebSocket(/\/relay\//, (ws) => void (isBlocked ? ws.close() : ws.connectToServer()));
  await host.page.reload();
  await expect(notice(host.page)).toContainText('Il collegamento non funziona', { timeout: 30_000 });
  isBlocked = false;
  await expect(roomCode(host.page)).toBeVisible({ timeout: 20_000 });
});

const connections = ({ requests }: Device) => requests.filter((r) => r.startsWith('WS')).length;

for (const kind of ['chrome', 'safari'] as const) {
  test(`the same phone opens the QR code twice, and only the last page plays, ${kind}`, async ({ stage }) => {
    const host = await stage.host();
    const link = await stage.link(host);
    const phone = await stage.guest(kind, link, 'Anna Prova');
    const { pathname, search, hash } = new URL(link);
    const second = await phone.context.newPage();
    await second.goto(phone.wire.url + pathname + search + hash);
    await expectInSync(host.page, [second]);
    await expect(notice(phone.page)).toContainText('Il gioco è aperto altrove');
    // The two pages do not take the place from each other for ever.
    const before = connections(phone);
    await second.waitForTimeout(5_000);
    expect(connections(phone)).toBe(before);
    expect((await stateOf(second)).online).toBe(true);

    await button(phone.page, 'Continua qui').click();
    await expectInSync(host.page, [phone.page]);
    expect((await roomOf(host.page)).players).toHaveLength(1);
  });
}

test('the host does not reload by itself on a bad line: it would lose a match of La Catena', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  await startCatena(host.page);
  await expect.poll(async () => (await roomOf(anna.page)).game?.kind).toBe('catena');
  let reloads = 0;
  host.page.on('load', () => reloads++);
  // HTTP answers at once, while a new WebSocket takes too long to open.
  await host.page.evaluate(() => {
    const Real = window.WebSocket;
    window.WebSocket = new Proxy(Real, { construct: () => ({ readyState: 0, close() {}, send() {} }) });
    setTimeout(() => (window.WebSocket = Real), 6_000);
  });
  host.wire.cut();
  host.wire.restore();
  await host.page.waitForTimeout(6_000);
  await expectInSync(host.page, [anna.page, bruno.page], 20_000);
  expect(reloads).toBe(0);
  expect(await roomOf(anna.page)).toMatchObject({ phase: 'playing', game: { kind: 'catena' } });
});

test('a host page that cannot open the room says so, and gets there by itself', async ({ stage }) => {
  // The code of the room does not arrive.
  const one = await stage.host();
  let isBlocked = true;
  await one.context.route(/assets\/room-server/, (route) => (isBlocked ? route.abort() : route.continue()));
  await one.page.reload();
  await expect(notice(one.page)).toContainText('Il collegamento non funziona');
  isBlocked = false;
  await expect(roomCode(one.page)).toBeVisible({ timeout: 20_000 });

  // The relay closes a host that was too slow to say who it is.
  const two = await stage.host();
  let attempts = 0;
  await two.context.routeWebSocket(/\/relay\//, (ws) => void (attempts++ === 0 ? ws.close({ code: CLOSE.notHost }) : ws.connectToServer()));
  await two.page.reload();
  await expect(notice(two.page)).toContainText('Il collegamento non funziona');
  await expect(roomCode(two.page)).toBeVisible({ timeout: 20_000 });
  await expect(notice(two.page)).toHaveCount(0);
});

test('a phone that joins while the TV is off is told to look at the TV', async ({ stage }) => {
  const host = await stage.host();
  const link = await stage.link(host);
  await host.page.close();
  const phone = await stage.openPlay(link);
  await phone.getByLabel('Il tuo nome').fill('Anna Prova');
  await button(phone, 'Entra in gioco').click();
  await expect(phone.getByRole('alert')).toContainText('La TV non risponde');
});

test('a player who comes back while the TV is off is told to look at the TV', async ({ stage }) => {
  const host = await stage.host();
  const phone = await stage.guest('chrome', await stage.link(host), 'Anna Prova');
  await host.page.close();
  await phone.page.reload();
  await expect(phone.page.getByRole('status')).toContainText('controlla che il gioco sia aperto sulla TV');
});
