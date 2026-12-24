import type { Page } from '@playwright/test';
import { DESKTOP, expectFits, PORTRAIT } from '../../e2e/fit';
import { answer, answers, button, readCode, roomCode, startMatch } from '../../e2e/fixtures';
import { createSealer, hostKeys, toBytes } from '../../client/src/relay/crypto';
import { raw, wait } from './raw';
import { expect, expectInSync, Relay, roomOf, Stage, test, type Device } from './stage';

const note = (page: Page) => page.getByRole('note');

test('the lobby and the home page say what the beta needs, and what it cannot resume', async ({ stage }) => {
  const host = await stage.host();
  for (const text of ['Beta', 'Serve Internet', 'riprende solo il Quiz']) await expect(note(host.page)).toContainText(text);
  const link = await stage.link(host);
  for (const name of ['Zia Giuseppina', 'Nonno Ettore', 'Marco', 'Chiara']) await stage.guest('chrome', link, name);
  await expectFits(host.page, 'lobby', DESKTOP);
  await button(host.page, 'Squadre').click();
  await expectFits(host.page, 'team lobby', DESKTOP);
  await button(host.page, 'Solo').click();
  // A family in front of a TV: every player shows, as in the PC mode.
  for (const name of ['Francesca', 'Alessandro']) await stage.guest('chrome', link, name);
  await expectFits(host.page, 'lobby of six', [[1920, 1080], [1366, 650]]);
  // A phone as the host. The narrowest size is left out: the lobby is too wide for it in the PC mode too.
  await expectFits(host.page, 'lobby on a phone', PORTRAIT.slice(1));
  await expect(note(host.page)).toBeVisible();
  await host.page.setViewportSize({ width: 1366, height: 650 });
  await button(host.page, 'Torneo').click();
  await expectFits(host.page, 'tournament lobby', DESKTOP);
  // Not in the way during a match.
  await button(host.page, 'Partita').click();
  await startMatch(host.page);
  await expect(note(host.page)).toHaveCount(0);

  await host.page.goto(host.wire.url);
  await expect(note(host.page)).toContainText('Serve Internet');
});

test('the production pages play a match, without anything of the trial environment', async ({ browsers }, info) => {
  const relay = new Relay(5400 + info.parallelIndex, {}, undefined, 'production');
  await relay.start();
  const stage = new Stage(relay, browsers, true);
  try {
    const host = await stage.host();
    const anna = await stage.guest('chrome', await stage.link(host), 'Anna Prova');
    await startMatch(host.page);
    await answer(anna.page, 'right');
    await expect(button(host.page, 'Prossima domanda')).toBeVisible();
    await host.page.reload();
    await button(host.page, 'Prossima domanda').click();
    await expect(answers(anna.page)).toHaveCount(4);
    for (const { page } of [host, anna]) {
      await expect(page.locator('[data-diagnostics]')).toHaveCount(0);
      expect(await page.evaluate(() => 'telequiz' in window || 'telequiz:relayReport' in localStorage)).toBe(false);
    }
    expect(stage.errors).toEqual([]);
  } finally {
    await Promise.all([browsers.chrome, browsers.safari].flatMap((b) => b.contexts().map((c) => c.close())));
    stage.wires.forEach((w) => w.close());
    await relay.stop();
  }
});

for (const [what, makeSave] of [
  ['another version of the game', (seal: (text: string) => Promise<string>) => seal(JSON.stringify({ version: 999, savedAt: Date.now() }))],
  ['this version, but broken', (seal: (text: string) => Promise<string>) => seal(JSON.stringify({ version: 1, savedAt: Date.now(), players: 'none' }))],
  ['nobody knows whom', async () => 'not sealed'],
] as const) {
  test(`after an update or a rollback, a save of ${what} gives an empty lobby and not a frozen TV`, async ({ stage, relay }) => {
    const host = await stage.host();
    const code = await readCode(host.page);
    const { room, secret } = await host.page.evaluate(() => JSON.parse(localStorage['telequiz:relayHost']));
    await host.page.goto('about:blank');
    const { token, saveKey } = await hostKeys(toBytes(secret));
    const sealer = await createSealer(saveKey, `${room} save`);
    const other = await raw(relay.port, room, 'host');
    other.send({ t: 'claim', token });
    await wait(300);
    other.send({ to: [], save: await makeSave(sealer.seal) });
    await wait(300);
    other.close();

    await host.page.goto(`${host.wire.url}/host`);
    await expect(roomCode(host.page)).toBeVisible();
    expect(await readCode(host.page)).not.toBe(code);
    const anna = await stage.guest('chrome', await stage.link(host), 'Anna Prova');
    await startMatch(host.page);
    await expectInSync(host.page, [anna.page]);
  });
}

test('after an update the pages reload once, and only in the lobby', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  const devices = [host, anna, bruno];
  const loads = new Map<Device, number>(devices.map((d) => [d, 0]));
  for (const d of devices) {
    d.page.on('load', () => loads.set(d, loads.get(d)! + 1));
    await d.context.route('**/version.json', (route) => route.fulfill({ json: { build: 'newer' } }));
  }
  await startMatch(host.page);
  // Each page looks for a new version whenever it connects.
  devices.forEach((d) => d.wire.cut());
  await wait(1_000);
  devices.forEach((d) => d.wire.restore());
  await expectInSync(host.page, [anna.page, bruno.page]);
  await wait(2_000);
  expect([...loads.values()]).toEqual([0, 0, 0]);

  await button(host.page, /^Termina/).click();
  await expect.poll(() => [...loads.values()]).toEqual([1, 1, 1]);
  await expectInSync(host.page, [anna.page, bruno.page]);
  await wait(3_000);
  expect([...loads.values()]).toEqual([1, 1, 1]);
  expect((await roomOf(host.page)).players).toHaveLength(2);
});
