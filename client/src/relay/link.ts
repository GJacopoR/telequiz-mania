import { CLOSE } from '../../../relay/src/codes';
import { useRelay, type Notice } from './notice';
import { report } from './report';

type Frame = Record<string, any>;

interface Options {
  room: string;
  role: 'host' | 'guest';
  // The first frame, if the relay expects one.
  hello?: () => object;
  // These two never overlap: each one waits for those before it.
  onFrame(frame: Frame): Promise<void>;
  onDown(): void;
}

// The first attempt gives up early, the next ones leave time to a slow line.
const CONNECT_TIMEOUT_MS = 3_000;
const SLOW_CONNECT_TIMEOUT_MS = 6_000;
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
const MANY_FAILURES = 5;
// What to say after some close codes of the relay, and when to try again: null waits for a tap.
const HOLDS: Record<number, [Notice, number | null]> = {
  [CLOSE.replaced]: ['replaced', null],
  [CLOSE.notHost]: ['down', SLOW_RETRY_MS],
  [CLOSE.idle]: ['idle', null],
  [CLOSE.tooManyRooms]: ['rooms', null],
  [CLOSE.noRoom]: ['gone', null],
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
  private hasConnected = false;
  // Another page of the same person took its place.
  private isReplaced = false;
  // Attempts since the last time it was connected.
  private failures = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private retry?: ReturnType<typeof setTimeout>;
  private pong?: ReturnType<typeof setTimeout>;
  private probedAt = 0;
  private inbox: Promise<void> = Promise.resolve();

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
    // The page stops and starts whenever someone looks at it: not enough to take the place back, which needs a tap.
    if (this.isReplaced) return;
    this.isWanted = false;
    clearTimeout(this.retry);
    this.close();
  }

  send(frame: object) {
    if (this.isReady) this.ws!.send(JSON.stringify(frame));
  }

  private open() {
    clearTimeout(this.retry);
    if (this.ws) return;
    this.isReplaced = false;
    const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/relay/${this.options.room}?as=${this.options.role}`);
    this.ws = ws;
    this.timers = [
      setTimeout(() => {
        const isStuck = ws.readyState === WebSocket.CONNECTING;
        this.drop(ws);
        // Not on a first visit, which is only slow and may have a name half typed.
        // Never the host: a reload would lose a match of La Catena or Il Filo, and turn the sound off.
        if (isStuck && this.hasConnected && this.options.role === 'guest') void this.reloadIfStuck();
      }, this.failures === 0 ? CONNECT_TIMEOUT_MS : SLOW_CONNECT_TIMEOUT_MS),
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
      this.inOrder(() => this.options.onFrame(frame));
    };
  }

  private opened() {
    this.isReady = true;
    this.hasConnected = true;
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
    const wasReady = this.isReady;
    this.close(code);
    this.isReplaced = code === CLOSE.replaced;
    if (code !== undefined && code in HOLDS) return this.hold(...HOLDS[code]);
    if (!wasReady) {
      this.failures++;
      void this.probe();
    }
    this.retry = setTimeout(() => this.open(), Math.min(RETRY_MS * 2 ** this.failures, RETRY_MAX_MS));
  }

  private close(code?: number) {
    const { ws } = this;
    if (!ws) return;
    ws.onopen = ws.onclose = ws.onmessage = null;
    ws.close();
    this.ws = null;
    this.timers.forEach(clearTimeout);
    clearTimeout(this.pong);
    if (!this.isReady) return;
    this.isReady = false;
    report('link', { up: false, code });
    this.inOrder(() => this.options.onDown());
  }

  // Stays away for a while, or until a tap, and says why.
  private hold(notice: Notice, retryMs: number | null) {
    this.close();
    clearTimeout(this.retry);
    useRelay.setState({ notice });
    if (retryMs !== null) this.retry = setTimeout(() => this.open(), retryMs);
  }

  private inOrder(handle: () => Promise<void> | void) {
    this.inbox = this.inbox.then(handle).catch((error) => console.warn('Messaggio non valido', error));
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
    if (!reply || !this.isWanted) return;
    // The relay is fine, but something on this network may let no WebSocket through.
    if (reply.ok && this.failures < MANY_FAILURES) return;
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
