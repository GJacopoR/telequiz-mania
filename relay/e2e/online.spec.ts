import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { DESKTOP, expectFits, PORTRAIT, ROTATED } from '../../e2e/fit';
import { answer, answers, button, joinTeam, readCode, roomCode, startMatch } from '../../e2e/fixtures';
import { wait } from './raw';
import { entryOf, expect, expectInSync, quizOf, Relay, roomOf, Site, Stage, test, type Device } from './stage';

const note = (page: Page) => page.getByRole('note');

test('the lobby and the home page say what the online host needs, and what it cannot resume', async ({ stage }) => {
  const host = await stage.host();
  for (const text of ['Serve Internet', 'la partita si perde']) await expect(note(host.page)).toContainText(text);
  await expect(host.page.getByText(/\bbeta\b/i)).toHaveCount(0);
  const link = await stage.link(host);
  for (const name of ['Zia Giuseppina', 'Nonno Ettore', 'Marco', 'Chiara']) await stage.guest('chrome', link, name);
  await expectFits(host.page, 'lobby', DESKTOP);
  await button(host.page, 'Squadre').click();
  await expectFits(host.page, 'team lobby', DESKTOP);
  await button(host.page, 'Solo').click();
  // A family in front of a TV: every player shows, as in the PC mode.
  for (const name of ['Francesca', 'Alessandro']) await stage.guest('chrome', link, name);
  await expectFits(host.page, 'lobby of six', [[1920, 1080], [1366, 650]]);
  // A phone as the host: Android phones are at least 360 pixels wide.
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
  await expect(host.page.getByText(/\bbeta\b/i)).toHaveCount(0);
});

test('the lobby still fits while a team has nobody, and with two long names in one team', async ({ stage }) => {
  const host = await stage.host();
  const link = await stage.link(host);
  await button(host.page, 'Squadre').click();
  const anna = await stage.guest('chrome', link, 'Zia Giuseppina');
  const notice = host.page.getByText('Serve almeno un giocatore in linea per squadra.');
  for (const format of ['Torneo', 'Partita']) {
    await button(host.page, format).click();
    await expect(notice).toBeVisible();
    await expectFits(host.page, `${format}, one team only`, DESKTOP);
    await expect(host.page.getByRole('region', { name: 'Squadra Turchese' })).toBeInViewport({ ratio: 0.95 });
  }
  // On a phone on its side the page scrolls down, never sideways.
  for (const [width, height] of ROTATED) {
    await host.page.setViewportSize({ width, height });
    expect(await host.page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
  await host.page.setViewportSize({ width: 1366, height: 650 });
  await expect(note(host.page).filter({ visible: true })).toHaveCount(1);
  await joinTeam(anna.page, 'Squadra Fucsia');
  await stage.guest('chrome', link, 'Marco');
  await expect(notice).toHaveCount(0);
  const ettore = await stage.guest('chrome', link, 'Nonno Ettore');
  await joinTeam(ettore.page, 'Squadra Fucsia');
  await expectFits(host.page, 'two long names in a team', DESKTOP);
  // The font of the system changes from a device to another, and some are much wider than on a Mac.
  await host.page.addStyleTag({ content: 'body { font-family: Verdana, "DejaVu Sans", sans-serif }' });
  await expectFits(host.page, 'two long names in a team, with a wide font', DESKTOP);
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
    await expect(anna.page.getByText('Gioco scelto')).toBeVisible();
    await startMatch(host.page);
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

for (const [what, lobby] of [
  ['another version of the game', '{"version":999}'],
  ['this version, but broken', '{"version":1,"players":"none"}'],
  ['nobody knows whom', 'not json'],
]) {
  test(`after an update or a rollback, a lobby saved by ${what} gives an empty one and not a frozen TV`, async ({ stage }) => {
    const host = await stage.host();
    const code = await readCode(host.page);
    await host.page.evaluate((text) => localStorage.setItem('telequiz:lobby', text), lobby);
    await host.page.reload();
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

test('a phone that missed the start of a match does not reload into it', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  const phones = [anna, bruno];
  let loads = 0;
  for (const { page, context, wire } of phones) {
    page.on('load', () => loads++);
    await context.route('**/version.json', (route) => route.fulfill({ json: { build: 'newer' } }));
    wire.cut();
  }
  await expect.poll(async () => (await roomOf(host.page)).players.some((p) => p.connected)).toBe(false);
  await startMatch(host.page);
  // They still believe to be in the lobby.
  for (const { page } of phones) expect((await roomOf(page)).phase).toBe('lobby');
  phones.forEach(({ wire }) => wire.restore());
  await expectInSync(host.page, phones.map((d) => d.page));
  await wait(2_000);
  expect(loads).toBe(0);
  await button(host.page, /^Termina/).click();
  await expect.poll(() => loads).toBe(2);
});

const CLIENT = join(import.meta.dirname, '../../client');

let newer: string;

// A TV and two phones that already have their copy of the pages, and a newer version ready to be published.
const testDeploy = (title: string, play: (deploy: Deploy) => Promise<void>) =>
  test(title, async ({ relay, browsers }) => {
    const site = await new Site(relay.port, join(CLIENT, 'dist-relay/staging')).open();
    const stage = new Stage(relay, browsers, false, site);
    try {
      const party = await stage.party();
      const devices = [party.host, party.anna, party.bruno];
      const pages = devices.map((d) => d.page);
      const [host, ...guests] = pages;
      // From the second visit on, a page comes from the copy in the browser.
      for (const page of pages) {
        await page.evaluate(() => navigator.serviceWorker.ready);
        await page.reload();
        await page.waitForFunction(() => navigator.serviceWorker.controller && window.telequiz);
      }
      await expectInSync(host, guests);
      const deploy: Deploy = {
        site, pages, host, guests, loads: 0,
        // Empty while a page is reloading.
        versions: () => Promise.all(pages.map((page) => page.content().then(entryOf).catch(() => ''))),
        // Each page looks for a new version whenever it connects.
        async publish() {
          site.dir = newer;
          devices.forEach((d) => d.wire.cut());
          await wait(1_000);
          devices.forEach((d) => d.wire.restore());
        },
      };
      for (const page of pages) page.on('load', () => deploy.loads++);
      await play(deploy);
    } finally {
      await Promise.all([browsers.chrome, browsers.safari].flatMap((b) => b.contexts().map((c) => c.close())));
      stage.wires.forEach((wire) => wire.close());
      site.close();
    }
    expect(stage.errors).toEqual([]);
  });

interface Deploy {
  site: Site;
  pages: Page[];
  host: Page;
  guests: Page[];
  loads: number;
  versions(): Promise<string[]>;
  publish(): Promise<void>;
}

test.describe('a deploy', () => {
  // One test after the other: they share the newer version, and Vite refuses two builds at once.
  test.describe.configure({ mode: 'default' });
  test.beforeAll(() => {
    newer = mkdtempSync(join(tmpdir(), 'telequiz-newer-'));
    execFileSync(join(CLIENT, '../node_modules/.bin/vite'), ['build', CLIENT, '--outDir', newer], { env: { ...process.env, VITE_RELAY_ENV: 'staging' }, stdio: 'pipe' });
  });
  test.afterAll(() => rmSync(newer, { recursive: true }));

  testDeploy('a page that is open during a deploy finishes its match, then moves to the new version by itself', async (deploy) => {
    const { site, pages, host, guests } = deploy;
    const [anna, bruno] = guests;
    const older = site.entry;
    expect(await deploy.versions()).toEqual([older, older, older]);
    await startMatch(host);
    const { text } = (await quizOf(host)).question;
    await deploy.publish();
    expect(site.entry).not.toBe(older);
    for (const page of pages) {
      await expect.poll(() => page.evaluate((entry) => caches.match(`/${entry}`).then(Boolean), site.entry)).toBe(true);
    }
    await expectInSync(host, guests);
    // The same match goes on, in the same pages.
    expect((await quizOf(host)).question.text).toBe(text);
    await answer(anna, 'right');
    await answer(bruno, 'wrong');
    await expect.poll(async () => (await quizOf(host)).step).toBe('reveal');
    await button(host, 'Prossima domanda').click();
    await expect(answers(anna)).toHaveCount(4);
    await wait(3_000);
    await expectInSync(host, guests);
    expect((await quizOf(host)).standings[0]).toMatchObject({ nickname: 'Anna Prova', rank: 1 });
    expect(deploy.loads).toBe(0);
    expect(await deploy.versions()).toEqual([older, older, older]);

    await button(host, /^Termina/).click();
    await expect.poll(() => deploy.loads).toBe(3);
    await expectInSync(host, guests);
    expect(await deploy.versions()).toEqual([site.entry, site.entry, site.entry]);
    expect((await roomOf(host)).players.map((p) => p.nickname).sort()).toEqual(['Anna Prova', 'Bruno Prova']);
    await wait(2_000);
    expect(deploy.loads).toBe(3);
  });

  testDeploy('on a bad line the lobby waits for the whole new version, tries again if a part is missing, and reloads once', async (deploy) => {
    const { site, host, guests } = deploy;
    // The browser downloads the scripts one after the other: about 10 seconds in all.
    site.delayMs = 700;
    await deploy.publish();
    await wait(4_000);
    site.isBroken = true;
    await wait(2_000);
    site.isBroken = false;
    await expect.poll(deploy.versions, { timeout: 60_000 }).toEqual([site.entry, site.entry, site.entry]);
    await expectInSync(host, guests);
    expect(deploy.loads).toBe(3);
  });

  testDeploy('a script that is not there yet does not enter the copy as a page', async (deploy) => {
    const { site, pages, host, guests } = deploy;
    const older = await deploy.versions();
    site.isMissing = true;
    await deploy.publish();
    await wait(4_000);
    expect(await deploy.versions()).toEqual(older);
    const wrong = () => Promise.all(pages.map((page) => page.evaluate(async () => {
      const copies = await Promise.all((await caches.keys()).map((key) => caches.open(key)));
      const files = (await Promise.all(copies.map(async (copy) => Promise.all((await copy.keys()).map(async (r) => [r.url, (await copy.match(r))!.headers.get('content-type')]))))).flat();
      return files.filter(([url, type]) => url!.includes('/assets/') && type!.startsWith('text/html')).length;
    })));
    expect(await wrong()).toEqual([0, 0, 0]);
    site.isMissing = false;
    await expect.poll(deploy.versions, { timeout: 60_000 }).toEqual([site.entry, site.entry, site.entry]);
    await expectInSync(host, guests);
  });
});

test('a page that opens while its scripts are being replaced loads again by itself, once', async ({ stage }) => {
  const host = await stage.host();
  const link = await stage.link(host);
  const anna = await stage.guest('chrome', link, 'Anna Prova');
  for (const [device, script] of [[host, 'Host'], [anna, 'Play']] as const) {
    let asked = 0;
    // What the site answers for a script that is not there any more.
    await device.context.route(`**/assets/${script}-*.js`, (route) => (++asked === 1 ? route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }) : route.continue()));
    await device.page.reload();
    await expect.poll(() => asked).toBe(2);
  }
  await expectInSync(host.page, [anna.page]);

  // Not again for the same version: when a script never comes back, it would go on for ever.
  let asked = 0;
  await anna.context.route('**/assets/Play-*.js', (route) => (asked++, route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })));
  await anna.page.reload();
  await wait(3_000);
  expect(asked).toBe(1);
  for (const error of stage.errors.splice(0)) expect(error).toContain('dynamically imported module');
});
