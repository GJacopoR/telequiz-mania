import type { Page } from '@playwright/test';
import { answer, button, startMatch } from '../../e2e/fixtures';
import { createSealer, toBytes } from '../../client/src/relay/crypto';
import { LIMITS } from '../test/limits';
import { freshRoom, raw, rawHost, wait } from './raw';
import { expect, expectInSync, note, notice, quizOf, Relay, roomOf, seconds, Stage, test, Wire } from './stage';

const shot = (page: Page, name: string) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null);

// A relay of its own, with other limits or another entry point.
const relayTest = test.extend<{ own: (limits: ConstructorParameters<typeof Relay>[1], entry?: string) => Promise<{ relay: Relay; stage: Stage }> }>({
  own: async ({ browsers }, use, info) => {
    const open: { relay: Relay; stage: Stage }[] = [];
    await use(async (limits, entry) => {
      const relay = new Relay(5100 + info.parallelIndex, limits, entry);
      await relay.start();
      open.push({ relay, stage: new Stage(relay, browsers) });
      return open.at(-1)!;
    });
    for (const { relay, stage } of open) {
      await Promise.all([browsers.chrome, browsers.safari].flatMap((b) => b.contexts().map((c) => c.close())));
      stage.wires.forEach((w) => w.close());
      await relay.stop();
      expect(stage.errors, 'uncaught page errors').toEqual([]);
    }
  },
});

test('messages have a maximum size', async ({ relay }) => {
  const room = freshRoom();
  const frame = (length: number) => JSON.stringify({ d: 'x'.repeat(length - 8) });
  const host = await rawHost(relay.port, room);
  const [fine, tooBig, huge, other] = await Promise.all([1, 2, 3, 4].map(() => raw(relay.port, room, 'guest')));
  fine.send(frame(LIMITS.guestFrame));
  tooBig.send(frame(LIMITS.guestFrame + 1));
  huge.send(frame(5 * 1024 * 1024));
  await expect.poll(() => [fine.closed, tooBig.closed, huge.closed, other.closed]).toEqual([0, 4000, 4000, 0]);
  expect(host.frames.filter((f) => f.t === 'from')).toHaveLength(1);
  expect(host.frames.filter((f) => f.t === 'closed')).toHaveLength(2);
  host.send(frame(LIMITS.hostFrame));
  await wait(300);
  expect(host.closed).toBe(0);
  host.send(frame(LIMITS.hostFrame + 1));
  await expect.poll(() => host.closed).toBe(4000);
  expect(other.frames.at(-1)).toEqual({ t: 'host', on: false });
  note(`dimensione: ospite fino a ${LIMITS.guestFrame} caratteri, host fino a ${LIMITS.hostFrame}; uno in più, o 5 MB, e la connessione si chiude`);
});

test('a device that floods the relay is closed, and the match goes on for the others', async ({ stage, relay }) => {
  const { host, link, anna, bruno } = await stage.party();
  await startMatch(host.page, 5);
  const room = new URL(link).searchParams.get('r')!;
  const flooder = await raw(relay.port, room, 'guest');
  const before = host.received.length;
  for (let i = 0; i < 2_000; i++) flooder.send({ d: 'junk' });
  await expect.poll(() => flooder.closed).toBe(4012);
  const passed = host.received.slice(before).filter((f) => f.includes('"from"')).length;
  expect(passed).toBeLessThanOrEqual(30);
  await answer(anna.page, 'right');
  await answer(bruno.page, 'wrong');
  await expectInSync(host.page, [anna.page, bruno.page]);
  expect((await quizOf(host.page)).step).toBe('reveal');
  note(`raffica: di 2000 messaggi ne passano ${passed}, poi la connessione si chiude; la partita degli altri continua`);

  const own = await rawHost(relay.port, freshRoom());
  for (let i = 0; i < 2_000; i++) own.send({ to: [] });
  await expect.poll(() => own.closed).toBe(4012);
});

test('a full room of 30 plays without touching the limits, and number 31 is told that it is full', async ({ stage, relay }) => {
  const host = await stage.host();
  const link = await stage.link(host);
  const url = new URL(link);
  const [room, key] = [url.searchParams.get('r')!, url.hash.slice(3)];
  const up = await createSealer(toBytes(key), `${room} up`);
  const anna = await stage.guest('chrome', link, 'Anna Prova');
  const others = await Promise.all(Array.from({ length: LIMITS.guests - 1 }, () => raw(relay.port, room, 'guest')));
  const everyone = async (event: string, args: (i: number) => object) => {
    const sealed = await Promise.all(others.map((_, i) => up.seal(JSON.stringify([event, [args(i)], i + 1]))));
    others.forEach((o, i) => o.send({ d: sealed[i] }));
  };
  const { code } = await roomOf(host.page);
  await everyone('player:join', (i) => ({ code, nickname: `Ospite ${i + 1}` }));
  await expect.poll(async () => (await roomOf(host.page)).players.length).toBe(LIMITS.guests);
  // The devices without a page have to say that they are alive, as the page does.
  const pings = setInterval(() => others.forEach((o) => o.send('ping')), 5_000);
  const late = await stage.openPlay(link);
  await expect(notice(late)).toContainText('La stanza è piena');
  await shot(late, 'piena');
  await startMatch(host.page, 5);
  for (let index = 0; index < 3; index++) {
    await expect.poll(async () => (await quizOf(anna.page)).index).toBe(index);
    await answer(anna.page, 'right');
    await everyone('player:answer', (i) => ({ index, choice: i % 4 }));
    await expect.poll(async () => (await quizOf(host.page)).step).toBe('reveal');
    if (index < 2) await button(host.page, 'Prossima domanda').click();
  }
  clearInterval(pings);
  expect(others.map((o) => o.closed)).toEqual(others.map(() => 0));
  const largest = Math.max(...host.sent.map((f) => f.length));
  expect(largest).toBeLessThan(LIMITS.hostFrame / 2);
  note(`stanza piena: ${LIMITS.guests} giocatori rispondono insieme per 3 domande, nessuno scollegato; messaggio più grande dell'host ${largest} caratteri su ${LIMITS.hostFrame}`);
});

relayTest('one network can open only so many rooms in a day', async ({ own }) => {
  const { relay, stage } = await own({ roomsPerNetwork: 3, networkMs: 12_000 });
  const start = Date.now();
  const rooms = [freshRoom(), freshRoom(), freshRoom(), freshRoom()];
  const home = '203.0.113.7';
  for (const room of rooms.slice(0, 3)) expect((await rawHost(relay.port, room, home)).frames[0]).toMatchObject({ t: 'ready' });
  expect((await rawHost(relay.port, rooms[3], home)).closed).toBe(4013);
  // Coming back to a room that is already open does not count, and neither does another network.
  expect((await rawHost(relay.port, rooms[0], home)).frames[0]).toMatchObject({ t: 'ready' });
  expect((await rawHost(relay.port, rooms[3], '203.0.113.8')).frames[0]).toMatchObject({ t: 'ready' });
  // With IPv6 every device has its own address, but the first half is the same for the whole home.
  for (const ip of ['2001:db8:1:2::1', '2001:db8:1:2:aaaa::2', '2001:0db8:0001:0002:0:0:0:3']) expect((await rawHost(relay.port, freshRoom(), ip)).closed).toBe(0);
  expect((await rawHost(relay.port, freshRoom(), '2001:db8:1:2:ffff:1:2:3')).closed).toBe(4013);
  expect((await rawHost(relay.port, freshRoom(), '2001:db8:1:3::1')).closed).toBe(0);
  await wait(Math.max(0, 13_500 - (Date.now() - start)));
  expect((await rawHost(relay.port, freshRoom(), home)).closed).toBe(0);
  expect(relay.stored()).not.toContain(home);

  // The page of the fourth host, from this computer.
  for (let i = 0; i < 3; i++) await rawHost(relay.port, freshRoom());
  const page = await stage.openHost();
  await expect(notice(page)).toContainText('Troppe stanze per oggi');
  await shot(page, 'troppe-stanze');
  note('stanze per rete: alla quarta su 3 arriva il rifiuto; rientrare non conta; dopo il periodo si riparte; su disco nessun indirizzo');
});

relayTest('connections that do nothing are closed', async ({ own }) => {
  const { relay, stage } = await own({ idleMs: 6_000, sweepMs: 1_000, claimMs: 2_000, silentMs: 60_000, roomsPerNetwork: 100 });
  const unnamed = await raw(relay.port, freshRoom(), 'host');
  unnamed.send('ping');
  await expect.poll(() => unnamed.closed, { timeout: 5_000 }).toBeGreaterThan(4000);

  // Someone who plays stays, however long it takes. Pings alone are not playing.
  const room = freshRoom();
  const host = await rawHost(relay.port, room);
  const guest = await raw(relay.port, room, 'guest');
  for (let i = 0; i < 9; i++) {
    guest.send({ d: 'a move' });
    await wait(1_000);
  }
  expect([host.closed, guest.closed]).toEqual([0, 0]);
  for (let i = 0; i < 9; i++) {
    for (const device of [host, guest]) device.closed || device.send('ping');
    await wait(1_000);
  }
  expect([host.closed, guest.closed]).toEqual([4009, 4009]);

  // The pages say so, stay quiet, and a tap brings everyone back to the same match.
  const { host: tv, anna, bruno } = await stage.party();
  await startMatch(tv.page, 5);
  await answer(anna.page, 'right');
  await answer(bruno.page, 'wrong');
  await expect.poll(async () => (await quizOf(tv.page)).step).toBe('reveal');
  const { standings } = await quizOf(tv.page);
  const pages = [tv.page, anna.page, bruno.page];
  for (const page of pages) await expect(notice(page)).toContainText('Siamo in pausa', { timeout: 15_000 });
  await shot(tv.page, 'pausa-tv');
  const requests = tv.requests.length;
  await wait(4_000);
  expect(tv.requests.length).toBe(requests);
  for (const page of pages) await button(page, 'Riprendi').click();
  await expectInSync(tv.page, [anna.page, bruno.page]);
  expect((await quizOf(tv.page)).standings).toEqual(standings);
  for (const page of pages) await expect(notice(page)).toHaveCount(0);
  note('connessioni ferme: chi gioca resta, chi manda solo ping viene scollegato; "Riprendi" riporta tutti alla stessa partita');
});

relayTest('when a host goes silent, every guest is told', async ({ own }) => {
  const { relay } = await own({ silentMs: 1_000 });
  const room = freshRoom();
  await rawHost(relay.port, room);
  const [one, two] = [await raw(relay.port, room, 'guest'), await raw(relay.port, room, 'guest')];
  await wait(1_500);
  one.send({ d: 'a move' });
  await expect.poll(() => [one, two].map((g) => g.frames.at(-1))).toEqual([{ t: 'host', on: false }, { t: 'host', on: false }]);
});

const EVERYONE_KNOWS_MS = 32_000;

for (const how of ['mute', 'throws', 'unknown', 'requests'] as const) {
  relayTest(`the free quota ends during a match: ${how}`, async ({ own }) => {
    const { relay, stage } = await own({ roomsPerNetwork: 100 }, 'e2e/out-of-quota.ts');
    const { host, link, anna, bruno } = await stage.party();
    await startMatch(host.page, 5);
    await answer(anna.page, 'right');
    await answer(bruno.page, 'wrong');
    await expect.poll(async () => (await quizOf(host.page)).step).toBe('reveal');
    const { standings, index } = await quizOf(host.page);
    const fail = (mode: string) => fetch(`http://localhost:${relay.port}/relay/fail?how=${mode}`);
    const devices = [host, anna, bruno];
    if (how === 'requests') devices.forEach((d) => d.wire.overQuota());
    else await fail(how);
    const start = Date.now();
    const expected = how === 'unknown' ? 'Il collegamento non funziona' : 'Per oggi il gioco online si ferma qui';
    const times = await Promise.all(devices.map(async ({ page }) => {
      await expect(notice(page)).toContainText(expected, { timeout: EVERYONE_KNOWS_MS });
      return Date.now() - start;
    }));
    await expect(notice(host.page)).toContainText(/alle 0[12]:00/);
    await shot(host.page, `quota-${how}-tv`);
    await shot(anna.page, `quota-${how}-telefono`);

    if (how !== 'requests') {
      // Someone who arrives now, and a new TV, are told as well.
      const late = await stage.openPlay(link);
      const tv = await stage.openHost();
      for (const page of [late, tv]) await expect(notice(page)).toContainText(expected);
    }
    // The next day.
    if (how === 'requests') devices.forEach((d) => d.wire.restore());
    else await fail('none');
    for (const { page } of devices) await button(page, how === 'unknown' ? 'Riprova ora' : 'Riprova').click({ timeout: 5_000 }).catch(() => {});
    await expectInSync(host.page, [anna.page, bruno.page], 30_000);
    expect(await quizOf(host.page)).toMatchObject({ index, standings });
    for (const { page } of devices) await expect(notice(page)).toHaveCount(0);
    note(`quota finita (${how}): avviso su TV e telefoni entro ${times.map(seconds).join(', ')}; poi la partita continua con gli stessi punti`);
  });
}

for (const [season, now, hour] of [['winter', '2026-12-23T18:00:00Z', '01:00'], ['summer', '2027-07-15T18:00:00Z', '02:00']]) {
  test(`the screens say when the quota starts again, on the clock of the device: ${season}`, async ({ stage, relay, browsers }) => {
    const link = new URL(await stage.link(await stage.host()));
    const wire = await new Wire(relay.port).open();
    stage.wires.push(wire);
    wire.overQuota();
    for (const browser of [browsers.chrome, browsers.safari]) {
      for (const [timezoneId, expected] of [['Europe/Rome', hour], ['UTC', '00:00']]) {
        for (const path of ['/host', link.pathname + link.search + link.hash]) {
          const page = await (await browser.newContext({ serviceWorkers: 'block', timezoneId })).newPage();
          await page.clock.install({ time: new Date(now) });
          await page.goto(wire.url + path);
          await expect(notice(page)).toContainText(`Si riparte alle ${expected}.`);
        }
      }
    }
    note(`ripartenza in Italia, ${season === 'winter' ? 'inverno' : 'estate'}: alle ${hour}, su TV e telefoni, in Chrome e Safari`);
  });
}

relayTest('without quota for the saves the match goes on, and the TV says not to reload', async ({ own }) => {
  const { relay, stage } = await own({ roomsPerNetwork: 100 }, 'e2e/out-of-quota.ts');
  const { host, anna, bruno } = await stage.party();
  await startMatch(host.page, 5);
  await fetch(`http://localhost:${relay.port}/relay/fail?how=writes`);
  await answer(anna.page, 'right');
  await answer(bruno.page, 'wrong');
  await expectInSync(host.page, [anna.page, bruno.page]);
  await expect(host.page.getByRole('status').filter({ hasText: 'non ricaricare questa pagina' })).toBeVisible();
  await expect(anna.page.getByText('non ricaricare questa pagina')).toHaveCount(0);
  await host.page.waitForTimeout(1_000);
  await shot(host.page, 'senza-salvataggi');
  const [bar, next] = await Promise.all([host.page.getByRole('status').filter({ hasText: 'non ricaricare' }).boundingBox(), button(host.page, 'Prossima domanda').boundingBox()]);
  expect(bar!.x + bar!.width).toBeLessThan(next!.x);
  expect((await quizOf(host.page)).step).toBe('reveal');
  await fetch(`http://localhost:${relay.port}/relay/fail?how=none`);
  await button(host.page, 'Prossima domanda').click();
  await expect(host.page.getByText('non ricaricare questa pagina')).toHaveCount(0);
  note('quota dei salvataggi finita: la partita continua e la TV avvisa; quando tornano, l\'avviso sparisce');
});
