import { createSealer, toBytes } from './crypto';
import { Link } from './link';
import { useRelay } from './notice';
import { report } from './report';
import { guestSession } from './session';
import { RelaySocket } from './relay-socket';

// Like the page's own timeout: after this it has already told the player.
const EARLY_TAP_MS = 3_000;
// During a match the relay gives a sign of life every 10 seconds.
const SIGN_TIMEOUT_MS = 25_000;
const SIGN_CHECK_MS = 5_000;
// A TV that reloads is back sooner than this.
const HOST_AWAY_MS = 3_000;

// A phone: its messages go sealed to the host, through the relay.
export class Guest extends RelaySocket {
  private link: Link | null = null;
  private nextAck = 0;
  private isPlaying = false;
  private signAt = 0;
  // Taps that came before the connection.
  private early: { event: string; args: unknown[]; at: number }[] = [];
  private readonly acks = new Map<number, { resolve: (result: unknown) => void; event: string; at: number }>();
  // One at a time, so that sealing never changes their order.
  private outbox = Promise.resolve();
  private inbox = Promise.resolve();
  private readonly session = guestSession();
  private readonly sealers = this.session && {
    up: createSealer(toBytes(this.session.key), `${this.session.room} up`),
    down: createSealer(toBytes(this.session.key), `${this.session.room} down`),
  };

  connect() {
    if (!this.session) {
      useRelay.setState({ notice: 'gone', retry: () => location.reload() });
      return this;
    }
    this.link ??= new Link({
      room: this.session.room,
      role: 'guest',
      onFrame: (frame) => {
        this.inbox = this.inbox.then(() => this.receive(frame)).catch((error) => console.warn('Messaggio non valido', error));
      },
      onDown: () => this.hostIs(false),
    });
    this.link.start();
    return this;
  }

  disconnect() {
    this.link?.stop();
    this.hostIs(false);
    return this;
  }

  emit(event: string, ...args: unknown[]) {
    if (!this.connected) {
      this.early.push({ event, args, at: Date.now() });
      return this;
    }
    const resolve = args.pop() as (result: unknown) => void;
    const ack = ++this.nextAck;
    this.acks.set(ack, { resolve, event, at: performance.now() });
    this.outbox = this.outbox.then(async () => this.link!.send({ d: await (await this.sealers!.up).seal(JSON.stringify([event, args, ack])) }));
    return this;
  }

  private async receive(frame: Record<string, any>) {
    if (frame.t === 'ready' || frame.t === 'host' || frame.t === 'here') this.signAt = Date.now();
    if (frame.t === 'ready') this.hostIs(frame.host);
    if (frame.t === 'host') {
      // A host that comes back does not know this connection yet: the page has to introduce itself again.
      this.hostIs(false);
      this.hostIs(frame.on);
      if (!frame.on) this.signAt = Date.now() - SIGN_TIMEOUT_MS + HOST_AWAY_MS;
    }
    if (typeof frame.d !== 'string') return;
    const [event, args, ack] = JSON.parse(await (await this.sealers!.down).open(frame.d));
    if (event !== null) {
      const isPlaying = event === 'room:state' ? args[0].phase === 'playing' : this.isPlaying;
      if (isPlaying && !this.isPlaying) this.signAt = Date.now();
      this.isPlaying = isPlaying;
      return this.fire(event, ...args);
    }
    const waiting = this.acks.get(ack);
    this.acks.delete(ack);
    if (!waiting) return;
    report('ack', { event: waiting.event, ms: Math.round(performance.now() - waiting.at) });
    waiting.resolve(args[0]);
  }

  constructor() {
    super();
    setInterval(() => {
      // Without the host too: the relay may have stopped, and taken the host with it.
      if ((this.connected && !this.isPlaying) || Date.now() - this.signAt < SIGN_TIMEOUT_MS) return;
      this.signAt = Date.now();
      void this.link?.suspect(this.connected);
    }, SIGN_CHECK_MS);
  }

  private hostIs(isOn: boolean) {
    if (!isOn) this.acks.clear();
    this.setConnected(isOn);
    if (!isOn) return;
    const { early } = this;
    this.early = [];
    for (const { event, args, at } of early) if (Date.now() - at < EARLY_TAP_MS) this.emit(event, ...args);
  }
}
