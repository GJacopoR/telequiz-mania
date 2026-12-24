import { CLOSE } from '../../../relay/src/codes';
import { useRelay, type Notice } from './notice';
import { report } from './report';

type Frame = Record<string, any>;

interface Options {
  room: string;
  role: 'host' | 'guest';
  // The first frame, if the relay expects one.
  hello?: () => object;
  onFrame(frame: Frame): void;
  onDown(): void;
  // The relay cannot be used for a while.
  onLimit?(): void;
}

const CONNECT_TIMEOUT_MS = 3_000;
const PING_MS = 10_000;
const PONG_TIMEOUT_MS = 6_000;
// After waking up, a dead connection should show at once.
const WAKE_TIMEOUT_MS = 2_000;
const RETRY_MS = 500;
const RETRY_MAX_MS = 2_000;
const RELOADED_KEY = 'telequiz:relayReloadedAt';
const RELOAD_EVERY_MS = 60_000;
const PROBE_EVERY_MS = 5_000;
const SLOW_RETRY_MS = 10_000;
const LIMIT_RETRY_MS = 5 * 60_000;
// What to say after some close codes of the relay, and when to try again: null waits for a tap.
const HOLDS: Record<number, [Notice | null, number | null]> = {
  [CLOSE.replaced]: ['replaced', null],
  [CLOSE.notHost]: [null, null],
  [CLOSE.idle]: ['idle', null],
  [CLOSE.tooManyRooms]: ['rooms', null],
  [CLOSE.noRoom]: ['gone', SLOW_RETRY_MS],
  [CLOSE.full]: ['full', SLOW_RETRY_MS],
  [CLOSE.tooFast]: ['tooFast', SLOW_RETRY_MS],
  [CLOSE.badFrame]: ['tooFast', SLOW_RETRY_MS],
  [CLOSE.limit]: ['limit', LIMIT_RETRY_MS],
};

// One WebSocket to the relay, replaced whenever it drops.
export class Link {
  private ws: WebSocket | null = null;
  private isWanted = false;
  private isReady = false;
  private failures = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private retry?: ReturnType<typeof setTimeout>;
  private pong?: ReturnType<typeof setTimeout>;
  private probedAt = 0;

  constructor(private readonly options: Options) {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.check(WAKE_TIMEOUT_MS);
    });
  }

  start() {
    if (this.isWanted) return;
    this.isWanted = true;
    useRelay.setState({ retry: () => this.open() });
    this.open();
  }

  stop() {
    this.isWanted = false;
    clearTimeout(this.retry);
    if (this.ws) this.drop(this.ws);
  }

  send(frame: object) {
    if (this.isReady) this.ws!.send(JSON.stringify(frame));
  }

  private open() {
    clearTimeout(this.retry);
    if (this.ws) return;
    const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/relay/${this.options.room}?as=${this.options.role}`);
    this.ws = ws;
    this.timers = [
      setTimeout(() => {
        const isStuck = ws.readyState === WebSocket.CONNECTING;
        this.drop(ws);
        if (isStuck) void this.reloadIfStuck();
      }, CONNECT_TIMEOUT_MS),
    ];
    // Always says something first: Cloudflare's local engine never tells a silent device that it was disconnected.
    ws.onopen = () => ws.send(this.options.hello ? JSON.stringify(this.options.hello()) : 'ping');
    ws.onclose = ({ code }) => this.drop(ws, code);
    ws.onmessage = ({ data }) => {
      clearTimeout(this.pong);
      this.pong = undefined;
      if (data === 'pong') return;
      const frame = JSON.parse(data) as Frame;
      if (frame.t === 'ready') this.opened();
      this.options.onFrame(frame);
    };
  }

  private opened() {
    this.isReady = true;
    this.failures = 0;
    this.timers.forEach(clearTimeout);
    this.timers = [setInterval(() => this.check(PONG_TIMEOUT_MS), PING_MS)];
    useRelay.setState({ notice: null });
    report('link', { up: true });
  }

  private check(timeoutMs: number) {
    const { ws } = this;
    if (!ws || !this.isReady) return;
    ws.send('ping');
    clearTimeout(this.pong);
    this.pong = setTimeout(() => this.drop(ws), timeoutMs);
  }

  private drop(ws: WebSocket, code?: number) {
    if (this.ws !== ws) return;
    ws.onopen = ws.onclose = ws.onmessage = null;
    ws.close();
    this.ws = null;
    this.timers.forEach(clearTimeout);
    clearTimeout(this.pong);
    const wasReady = this.isReady;
    this.isReady = false;
    if (wasReady) {
      report('link', { up: false, code });
      this.options.onDown();
    }
    if (!this.isWanted) return;
    if (code !== undefined && code in HOLDS) return this.hold(...HOLDS[code]);
    this.retry = setTimeout(() => this.open(), Math.min(RETRY_MS * 2 ** this.failures++, RETRY_MAX_MS));
    if (!wasReady) void this.probe();
  }

  private hold(notice: Notice | null, retryMs: number | null) {
    clearTimeout(this.retry);
    useRelay.setState({ notice });
    if (retryMs !== null) this.retry = setTimeout(() => this.open(), retryMs);
    if (notice === 'limit' || notice === 'down') this.options.onLimit?.();
  }

  // Cloudflare can keep answering the pings of a room that does not run any more: the page would look fine, and frozen.
  async suspect(isStale: boolean) {
    const { ws } = this;
    if (!ws || !this.isReady) return;
    await this.probe();
    // It runs, yet this connection hears nothing: a new one may.
    if (isStale && this.ws === ws) this.drop(ws);
  }

  // A WebSocket never says why it could not open. This asks over HTTP.
  private async probe() {
    if (Date.now() - this.probedAt < PROBE_EVERY_MS) return;
    this.probedAt = Date.now();
    const reply = await fetch(`/relay/status/${this.options.room}`, { cache: 'no-store', signal: AbortSignal.timeout(CONNECT_TIMEOUT_MS) })
      .then(async (r) => ({ ok: r.ok, isLimit: r.status === 429 || /^limit$|\b1027\b/.test(await r.text()) }))
      .catch(() => null);
    // No answer at all: the Internet is down, and the page already shows that it is offline.
    if (!reply || reply.ok || !this.isWanted) return;
    if (this.ws) {
      const { ws } = this;
      this.isWanted = false;
      this.drop(ws);
      this.isWanted = true;
    }
    report('limit', { isLimit: reply.isLimit });
    if (reply.isLimit) this.hold('limit', LIMIT_RETRY_MS);
    else this.hold('down', SLOW_RETRY_MS);
  }

  // After standby an iPhone's WebSocket can hang for ever while HTTP works (WebKit bug 308073): only a new page helps.
  private async reloadIfStuck() {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_KEY)) < RELOAD_EVERY_MS) return;
    const isReachable = await fetch('/relay/alive', { cache: 'no-store', signal: AbortSignal.timeout(CONNECT_TIMEOUT_MS) }).then((r) => r.ok, () => false);
    if (!isReachable || this.isReady || !this.isWanted) return;
    sessionStorage.setItem(RELOADED_KEY, `${Date.now()}`);
    report('reload', {});
    location.reload();
  }
}
