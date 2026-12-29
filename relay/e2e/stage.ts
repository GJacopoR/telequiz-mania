import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { connect, createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { test as base, chromium, devices, expect, webkit, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type { RoomState } from '@telequiz/shared';
import { button, fakeVoice, roomCode } from '../../e2e/fixtures';
import type { LIMITS } from '../src/worker';

const RELAY_DIR = join(import.meta.dirname, '..');

// The Worker and its Durable Object, run on this computer by Cloudflare's own engine.
export class Relay {
  private process?: ChildProcess;
  readonly stateDir = mkdtempSync(join(tmpdir(), 'telequiz-relay-'));
  output = '';

  constructor(
    readonly port: number,
    // Other values for some limits, and another entry point for what cannot happen on this computer.
    private readonly limits: Partial<typeof LIMITS> = {},
    private readonly entry?: string,
    private readonly env?: 'staging' | 'production',
  ) {}

  async start() {
    const args = ['dev', ...(this.entry ? [this.entry] : []), ...(this.env ? ['--env', this.env] : []), '--cwd', RELAY_DIR, '--port', `${this.port}`, '--inspector-port', `${this.port + 200}`, '--persist-to', this.stateDir];
    this.process = spawn(join(RELAY_DIR, 'node_modules/.bin/wrangler'), [...args, '--show-interactive-dev-session=false', '--var', `LIMITS:${JSON.stringify(this.limits)}`], {
      env: { ...process.env, WRANGLER_HIDE_BANNER: 'true', WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_CF_FETCH_ENABLED: 'false', CI: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    for (const stream of [this.process.stdout!, this.process.stderr!]) stream.on('data', (chunk) => (this.output += chunk));
    await expect.poll(() => fetch(`http://localhost:${this.port}/relay/alive`).then((r) => r.status, () => 0), { timeout: 30_000 }).toBe(204);
  }

  async stop() {
    const gone = new Promise((resolve) => this.process!.once('exit', resolve));
    this.process!.kill('SIGTERM');
    await gone;
    rmSync(this.stateDir, { recursive: true, force: true });
  }

  // Everything the relay wrote on disk.
  stored() {
    const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
    return files(this.stateDir).map((f) => readFileSync(f, 'latin1')).join('\n');
  }
}

// The public site in front of the relay. Its files can be replaced while the pages are open, as a deploy does.
export class Site {
  // How much later each script arrives, on a slow line.
  delayMs = 0;
  // The scripts do not arrive, while everything else does.
  isBroken = false;
  // The scripts are not there yet, as in the seconds that a deploy takes to reach every place.
  isMissing = false;
  private readonly server = createHttpServer(async (req, res) => {
    const path = new URL(req.url!, 'http://site').pathname;
    const file = join(this.dir, path);
    // Like Cloudflare: a file that is not there, or not any more, gives the page.
    const isThere = path !== '/' && existsSync(file) && !(this.isMissing && path.startsWith('/assets/'));
    const found = isThere ? file : join(this.dir, 'index.html');
    if (path.startsWith('/assets/')) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    if (path.startsWith('/assets/') && this.isBroken) return void res.writeHead(503).end();
    res.writeHead(200, { 'content-type': TYPES[extname(found)] ?? 'application/octet-stream', 'cache-control': 'public, max-age=0, must-revalidate' });
    res.end(readFileSync(found));
  });

  constructor(private readonly relayPort: number, public dir: string) {
    this.server.on('upgrade', (req, near: Socket, head) => {
      const far = connect(this.relayPort, 'localhost', () => {
        const headers = req.rawHeaders.map((text, i) => text + (i % 2 ? '\r\n' : ': ')).join('');
        far.write(`GET ${req.url} HTTP/1.1\r\n${headers}\r\n`);
        far.write(head);
        far.pipe(near).pipe(far);
      });
      for (const [one, other] of [[near, far], [far, near]]) one.on('error', () => one.destroy()).on('close', () => other.destroy());
    });
  }

  async open() {
    await new Promise<void>((resolve) => this.server.listen(0, resolve));
    return this;
  }

  get port() {
    return (this.server.address() as AddressInfo).port;
  }

  // The script that a page of this version starts from: its name changes with every build.
  get entry() {
    return entryOf(readFileSync(join(this.dir, 'index.html'), 'utf8'));
  }

  close() {
    this.server.close();
    this.server.closeAllConnections();
  }
}

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
export const entryOf = (html: string) => /assets\/index-[\w-]+\.js/.exec(html)![0];

// The network of one device, which can be cut, or go silent as when a phone sleeps.
export class Wire {
  private state: 'on' | 'silent' | 'cut' = 'on';
  // Cloudflare refuses the Worker for the rest of the day. The files of the page are still served.
  private isOverQuota = false;
  // How long a WebSocket takes to open, on a line where HTTP is still quick.
  delayMs = 0;
  private readonly pairs = new Set<Socket[]>();
  private readonly server: Server;

  constructor(private readonly target: number) {
    this.server = createServer((near) => {
      near.on('error', () => near.destroy());
      if (this.state === 'cut') return near.destroy();
      const pair = [near];
      this.pairs.add(pair);
      near.on('close', () => this.pairs.delete(pair));
      if (this.state === 'silent') return void near.pause();
      const far = connect(this.target, 'localhost');
      pair.push(far);
      far.on('error', () => near.destroy());
      near.on('data', (chunk) => {
        const isForRelay = /^GET \/relay\//.test(chunk.toString('latin1', 0, 12));
        if (this.delayMs > 0 && /^GET \/relay\/[\w-]+\?as=/.test(chunk.toString('latin1', 0, 60))) return void setTimeout(() => far.write(chunk), this.delayMs);
        if (!this.isOverQuota || !isForRelay) return void far.write(chunk);
        near.end('HTTP/1.1 429 Too Many Requests\r\ncontent-type: text/html\r\ncontent-length: 16\r\nconnection: close\r\n\r\nerror code: 1027');
      });
      near.on('end', () => far.end());
      far.pipe(near);
      far.on('close', () => near.destroy());
      near.on('close', () => far.destroy());
    });
  }

  async open() {
    await new Promise<void>((resolve) => this.server.listen(0, resolve));
    return this;
  }

  get url() {
    return `http://localhost:${(this.server.address() as AddressInfo).port}`;
  }

  // Nothing passes any more, and nobody is told. What was open stays dead for good.
  silence() {
    this.state = 'silent';
    for (const pair of this.pairs) for (const socket of pair) socket.unpipe().removeAllListeners('data').pause();
  }

  cut() {
    this.state = 'cut';
    for (const pair of this.pairs) for (const socket of pair) socket.destroy();
  }

  overQuota() {
    this.cut();
    this.state = 'on';
    this.isOverQuota = true;
  }

  restore() {
    this.state = 'on';
    this.isOverQuota = false;
  }

  close() {
    this.cut();
    this.server.close();
  }
}

export interface Device {
  page: Page;
  context: BrowserContext;
  wire: Wire;
  // What crossed the network, as the browser saw it.
  sent: string[];
  received: string[];
  requests: string[];
}

export class Stage {
  readonly wires: Wire[] = [];
  readonly errors: string[] = [];

  constructor(
    readonly relay: Relay,
    private readonly browsers: { chrome: Browser; safari: Browser },
    // The production pages do not show their state to the tests.
    private readonly isProduction = false,
    // With a site, the browsers also keep their own copy of the pages, as at home.
    private readonly site?: Site,
  ) {}

  private async device(browser: Browser, options: Parameters<Browser['newContext']>[0], init?: () => void): Promise<Device> {
    const wire = await new Wire((this.site ?? this.relay).port).open();
    this.wires.push(wire);
    const context = await browser.newContext({ serviceWorkers: this.site ? 'allow' : 'block', timezoneId: 'Europe/Rome', ...options });
    if (init) await context.addInitScript(init);
    const device: Device = { page: null!, context, wire, sent: [], received: [], requests: [] };
    context.on('page', (page) => this.watch(page, device));
    device.page = await context.newPage();
    return device;
  }

  private watch(page: Page, { sent, received, requests }: Device) {
    page.on('pageerror', (error) => this.errors.push(error.message));
    page.on('request', (r) => requests.push(`${r.method()} ${r.url()} ${JSON.stringify(r.headers())} ${r.postData() ?? ''}`));
    page.on('websocket', (ws) => {
      requests.push(`WS ${ws.url()}`);
      ws.on('framesent', ({ payload }) => sent.push(`${payload}`));
      ws.on('framereceived', ({ payload }) => received.push(`${payload}`));
    });
  }

  async host(options: Parameters<Browser['newContext']>[0] = { viewport: { width: 1366, height: 650 } }) {
    const host = await this.device(this.browsers.chrome, { ...options, permissions: ['clipboard-read', 'clipboard-write'] }, fakeVoice);
    await host.page.goto(`${host.wire.url}/host`);
    await expect(roomCode(host.page)).toBeVisible();
    if (!this.isProduction) await host.page.waitForFunction(() => window.telequiz);
    return host;
  }

  // Pages that may not get as far as a room.
  async openHost() {
    const { page, wire } = await this.device(this.browsers.chrome, { viewport: { width: 1366, height: 650 } }, fakeVoice);
    await page.goto(`${wire.url}/host`);
    return page;
  }

  async openPlay(link: string, delayMs = 0) {
    const { defaultBrowserType: _, ...phone } = devices['Pixel 7'];
    const { page, wire } = await this.device(this.browsers.chrome, phone);
    wire.delayMs = delayMs;
    const url = new URL(link);
    await page.goto(`${wire.url}${url.pathname}${url.search}${url.hash}`);
    return page;
  }

  // What the QR code says, from the button next to it.
  async link(host: Device) {
    await button(host.page, 'Copia il link').click();
    return host.page.evaluate(() => navigator.clipboard.readText());
  }

  async guest(kind: 'chrome' | 'safari', link: string, nickname: string, init?: () => void, delayMs = 0) {
    const { defaultBrowserType: _, ...phone } = devices[kind === 'chrome' ? 'Pixel 7' : 'iPhone 13'];
    const guest = await this.device(this.browsers[kind], phone, init);
    guest.wire.delayMs = delayMs;
    const url = new URL(link);
    await guest.page.goto(`${guest.wire.url}${url.pathname}${url.search}${url.hash}`);
    await guest.page.getByLabel('Il tuo nome').fill(nickname);
    await button(guest.page, 'Entra in gioco').click();
    await expect(guest.page.getByText('Gioco scelto')).toBeVisible();
    if (!this.isProduction) await guest.page.waitForFunction(() => window.telequiz);
    return guest;
  }

  async party() {
    const host = await this.host();
    const link = await this.link(host);
    const [anna, bruno] = await Promise.all([this.guest('chrome', link, 'Anna Prova'), this.guest('safari', link, 'Bruno Prova')]);
    return { host, link, anna, bruno };
  }
}

export const test = base.extend<{ stage: Stage }, { relay: Relay; browsers: { chrome: Browser; safari: Browser } }>({
  relay: [
    async ({}, use, info) => {
      // All the tests open their rooms from this computer.
      const relay = new Relay(4500 + info.parallelIndex, { roomsPerNetwork: 1_000 });
      await relay.start();
      await use(relay);
      await relay.stop();
    },
    { scope: 'worker' },
  ],
  browsers: [
    async ({}, use) => {
      // The same option as in the PC tests: Chrome on Linux makes text wider than on phones and Macs.
      const browsers = { chrome: await chromium.launch({ args: ['--font-render-hinting=none'] }), safari: await webkit.launch() };
      await use(browsers);
      await Promise.all([browsers.chrome.close(), browsers.safari.close()]);
    },
    { scope: 'worker' },
  ],
  stage: async ({ relay, browsers }, use) => {
    const stage = new Stage(relay, browsers);
    await use(stage);
    await Promise.all([browsers.chrome, browsers.safari].flatMap((b) => b.contexts().map((c) => c.close())));
    stage.wires.forEach((wire) => wire.close());
    expect(stage.errors, 'uncaught page errors').toEqual([]);
  },
});

export { expect };

declare global {
  interface Window {
    telequiz: { getState(): { room: RoomState | null; online: boolean; playerId: string | null; own: unknown; playerToken: string | null } };
  }
}

// The message that covers the page when it cannot play.
export const notice = (page: Page) => page.locator('[data-notice]');
export const stateOf = (page: Page) => page.evaluate(() => window.telequiz.getState());
export const roomOf = async (page: Page) => (await stateOf(page)).room!;
export const quizOf = async (page: Page) => (await roomOf(page)).game as any;

// The page is connected and shows the same moment of the match as the host.
export async function expectInSync(host: Page, guests: Page[], timeout = 15_000) {
  const summary = (room: RoomState | null) => room && JSON.stringify([room.phase, room.game?.index, room.game?.step, room.game?.standings, room.players.map((p) => [p.nickname, p.connected])]);
  await expect
    .poll(async () => {
      const states = await Promise.all([host, ...guests].map((p) => stateOf(p).catch(() => null)));
      const ok = states.every((s) => s?.online && s.room) && states[0]!.room!.players.every((p) => p.connected);
      return ok && new Set(states.map((s) => summary(s!.room))).size === 1;
    }, { timeout, intervals: [50] })
    .toBe(true);
}

export const note = (text: string) => process.stdout.write(`    MISURA ${text}\n`);
export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
