import type { LobbySnapshot } from '../../../server/src/room-store';
import { createSealer, hostToken, toBytes } from './crypto';
import { Link } from './link';
import { useRelay } from './notice';
import { hostSession, joinUrl, keepAlive } from './session';
import { RelaySocket } from './relay-socket';

type RoomServer = ReturnType<typeof import('../../../server/src/room-server').createRoomServer>;
type Peer = Parameters<RoomServer['open']>[0];

// A lobby saved by another version of the game is not used: it changes when its shape does.
const LOBBY_VERSION: LobbySnapshot['version'] = 1;

const CHECK_MS = 5_000;
// Every 10 seconds during a match. Otherwise nothing is urgent, and the relay can sleep.
const PLAYING_CHECKS = 2;
const QUIET_CHECKS = 12;
const RELOAD_MS = 10_000;
// A page that reloads may still hold the place for a moment.
const PLACE_TIMEOUT_MS = 1_000;

// The TV: the room runs in this page, and the phones reach it through the relay.
export class LocalHost extends RelaySocket {
  private link: Link | null = null;
  private server: RoomServer | null = null;
  private readonly guests = new Map<string, Peer>();
  private queue: { peer: string; text: string }[] = [];
  private isFlushing = false;
  private checks = 0;
  private isWaiting = false;
  private outbox = Promise.resolve();
  private keys: Promise<Awaited<ReturnType<LocalHost['openKeys']>>> | null = null;
  private place: Promise<boolean> | null = null;
  private hasLeft = false;

  private readonly self: Peer = { id: 'host', send: (event, ...args) => this.fire(event, ...args), close: () => {} };

  connect() {
    if (this.hasLeft) return this;
    // The code of the room first: a page without it must not host. Then the place: a page without it must not touch the room.
    void loadRoom().then(async () => {
      if (!(await this.takePlace())) return;
      const { token, session } = await (this.keys ??= this.openKeys());
      this.link ??= new Link({
        room: session.room,
        role: 'host',
        hello: () => ({ t: 'claim', token }),
        onFrame: (frame) => this.receive(frame),
        onDown: () => this.allLeft(),
      });
      this.link.start();
    }).catch((error) => this.reloadLater(error));
    return this;
  }

  disconnect() {
    this.link?.stop();
    return this;
  }

  // One page at a time can host. The browser keeps the place while the page is open, also without Internet, and frees it
  // as soon as the page closes, reloads or crashes. Nobody can take it from an open page: the match lives only there.
  private async takePlace() {
    const refuse = (notice: 'elsewhere' | 'tooOld') => {
      useRelay.setState({ notice, retry: () => this.connect() });
      return false;
    };
    if (!navigator.locks) return refuse('tooOld');
    this.place ??= new Promise((resolve) => {
      const waiting = new AbortController();
      setTimeout(() => waiting.abort(), PLACE_TIMEOUT_MS);
      const hold = () => {
        useRelay.setState({ notice: null });
        resolve(true);
        return new Promise(() => {});
      };
      navigator.locks.request('telequiz:host', { signal: waiting.signal }, hold).catch(() => resolve(false));
    });
    if (await this.place) return true;
    this.place = null;
    return refuse('elsewhere');
  }

  // The room is right here: this works even when the relay cannot be reached.
  emit(event: string, ...args: unknown[]) {
    this.server?.receive(this.self, event, args);
    return this;
  }

  private async openKeys() {
    const session = hostSession();
    const key = toBytes(session.key);
    return {
      session,
      token: await hostToken(toBytes(session.secret)),
      up: await createSealer(key, `${session.room} up`),
      down: await createSealer(key, `${session.room} down`),
    };
  }

  // Something this page cannot do without is missing. There is no match to lose yet.
  private reloadLater(error: unknown) {
    console.warn('La stanza non si apre', error);
    useRelay.setState({ notice: 'down', retry: () => location.reload() });
    setTimeout(() => !this.link && location.reload(), RELOAD_MS);
  }

  private async receive(frame: Record<string, any>) {
    this.isWaiting = false;
    if (frame.t === 'ready') {
      this.server ??= await this.openRoom();
      for (const id of frame.guests) this.arrived(id);
      this.setConnected(true);
    } else if (frame.t === 'open') this.arrived(frame.peer);
    else if (frame.t === 'closed') this.left(frame.peer);
    else if (frame.t === 'from') await this.fromGuest(frame.peer, frame.d);
  }

  private async openRoom() {
    const { session } = await this.keys!;
    const [{ createRoomServer }, { PlayedItems }, { FlaggedItems }] = await loadRoom();
    const lobby = inBrowser('lobby');
    const save = (snapshot: LobbySnapshot) => {
      if (this.hasLeft) return;
      try {
        lobby.write(snapshot);
      } catch (error) {
        console.warn('Lobby non salvata', error);
      }
    };
    const open = (saved: LobbySnapshot | null) =>
      createRoomServer((code) => joinUrl(session, code), undefined, new PlayedItems(inBrowser('history')), new FlaggedItems(inBrowser('flagged')), null, { saved, save });
    keepAlive(() => this.connected);
    keepScreenOn();
    try {
      const saved = lobby.read() ?? null;
      if (saved && saved.version !== LOBBY_VERSION) throw new Error(`versione ${saved.version}`);
      return open(saved);
    } catch (error) {
      // After a new version, or a rollback. An empty lobby is better than a TV that never opens.
      console.warn('Lobby salvata non utilizzabile', error);
      return open(null);
    }
  }

  private arrived(id: string) {
    if (this.guests.has(id)) return;
    const peer: Peer = {
      id,
      send: (event, ...args) => this.queueFor(id, [event, args]),
      close: () => this.link?.send({ replaced: id }),
    };
    this.guests.set(id, peer);
    this.server?.open(peer);
  }

  private left(id: string) {
    const peer = this.guests.get(id);
    this.guests.delete(id);
    if (peer) this.server?.closed(peer);
  }

  private allLeft() {
    this.setConnected(false);
    for (const id of [...this.guests.keys()]) this.left(id);
  }

  private async fromGuest(id: string, sealed: string) {
    const peer = this.guests.get(id);
    const message = JSON.parse(await (await this.keys!).up.open(sealed));
    if (!peer || !Array.isArray(message)) return;
    const [event, args, ack] = message;
    // Whoever scans the QR code can play, not run the match: on the relay only this page is the host.
    if (typeof event !== 'string' || !event.startsWith('player:') || !Array.isArray(args)) return;
    this.server!.receive(peer, event, [...args, (result: unknown) => this.queueFor(id, [null, [result], ack])]);
  }

  private queueFor(peer: string, message: unknown[]) {
    this.queue.push({ peer, text: JSON.stringify(message) });
    this.flush();
  }

  // Everything that happens at once leaves in a single frame.
  private flush() {
    if (this.isFlushing) return;
    this.isFlushing = true;
    queueMicrotask(() => {
      this.isFlushing = false;
      const { queue } = this;
      this.queue = [];
      this.outbox = this.outbox.then(() => this.sendOut(queue));
    });
  }

  private async sendOut(queue: { peer: string; text: string }[]) {
    const { down } = await this.keys!;
    const to: { peers: string[]; d: string; text: string }[] = [];
    for (const { peer, text } of queue) {
      const last = to.at(-1);
      if (last?.text === text) last.peers.push(peer);
      else to.push({ peers: [peer], text, d: await down.seal(text) });
    }
    this.link!.send({ to: to.map(({ peers, d }) => ({ peers, d })) });
  }

  constructor() {
    super();
    // A page that was left is over. Safari can bring it back as it was, but another one may have hosted since: it starts again.
    addEventListener('pagehide', () => {
      this.hasLeft = true;
      this.link?.stop();
    });
    addEventListener('pageshow', ({ persisted }) => persisted && location.reload());
    // A locked phone may never say goodbye. It matters only during a match, when the others wait for it.
    setInterval(() => {
      if (!this.connected) return;
      if (this.isWaiting) {
        this.isWaiting = false;
        return void this.link!.suspect(true);
      }
      const isPlaying = this.guests.size > 0 && this.server?.room.toState().phase === 'playing';
      if (++this.checks % (isPlaying ? PLAYING_CHECKS : QUIET_CHECKS) !== 0) return;
      this.isWaiting = true;
      this.link!.send({ who: true });
    }, CHECK_MS);
  }
}

// The rules and the questions. They are large, and only the host needs them.
const loadRoom = () =>
  Promise.all([import('../../../server/src/room-server'), import('../../../server/src/played-items'), import('../../../server/src/flagged-items')]);

const inBrowser = (name: string) => {
  const key = `telequiz:${name}`;
  return {
    name: key,
    read: () => JSON.parse(localStorage.getItem(key) ?? 'null') ?? undefined,
    write: (value: unknown) => localStorage.setItem(key, JSON.stringify(value)),
    remove: () => localStorage.removeItem(key),
  };
};

// Browsers let go of it when the page is hidden.
function keepScreenOn() {
  const hold = () => {
    if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').catch(() => undefined);
  };
  hold();
  document.addEventListener('visibilitychange', hold);
}
