import type { MatchKeeper } from '../../../server/src/room-server';
import { createSealer, hostKeys, randomBytes, toBytes, toText } from './crypto';
import { Link } from './link';
import { useRelay } from './notice';
import { hostSession, joinUrl, keepAlive, lastAlive } from './session';
import { RelaySocket } from './relay-socket';

type RoomServer = ReturnType<typeof import('../../../server/src/room-server').createRoomServer>;
type Peer = Parameters<RoomServer['open']>[0];
type Resumed = MatchKeeper['resumed'];

// A save of another version of the game is not used: it changes when the shape of the saves does.
const SAVE_VERSION: NonNullable<Resumed>['saved']['version'] = 1;

const CHECK_MS = 5_000;
// Every 10 seconds during a match. Otherwise nothing is urgent, and the relay can sleep.
const PLAYING_CHECKS = 2;
const QUIET_CHECKS = 12;
const RELOAD_MS = 10_000;

// The TV: the room runs in this page, and the phones reach it through the relay.
export class LocalHost extends RelaySocket {
  private link: Link | null = null;
  private server: RoomServer | null = null;
  private readonly guests = new Map<string, Peer>();
  private queue: { peer: string; text: string }[] = [];
  private snapshot: string | null = null;
  private isFlushing = false;
  private checks = 0;
  private isWaiting = false;
  private outbox = Promise.resolve();
  private keys: Promise<Awaited<ReturnType<LocalHost['openKeys']>>> | null = null;

  // Goes in front of every save, to tell those of this page from those of another one.
  private readonly pageId = toText(randomBytes(6));

  private readonly self: Peer = { id: 'host', send: (event, ...args) => this.fire(event, ...args), close: () => {} };

  connect() {
    this.keys ??= this.openKeys();
    // The code of the room first: a page without it must not take the room.
    void Promise.all([this.keys, loadRoom()]).then(([{ token, session }]) => {
      this.link ??= new Link({
        room: session.room,
        role: 'host',
        hello: () => ({ t: 'claim', token }),
        onFrame: (frame) => this.receive(frame),
        onDown: () => this.allLeft(),
      });
      this.link.start();
    }, (error) => this.reloadLater(error));
    return this;
  }

  disconnect() {
    this.link?.stop();
    return this;
  }

  // The room is right here: this works even when the relay cannot be reached.
  emit(event: string, ...args: unknown[]) {
    this.server?.receive(this.self, event, args);
    return this;
  }

  private async openKeys() {
    const session = hostSession();
    const { token, saveKey } = await hostKeys(toBytes(session.secret));
    const key = toBytes(session.key);
    return {
      session,
      token,
      up: await createSealer(key, `${session.room} up`),
      down: await createSealer(key, `${session.room} down`),
      save: await createSealer(saveKey, `${session.room} save`),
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
    if ('saving' in frame) useRelay.setState({ isSaving: frame.saving });
    if (frame.t === 'ready') {
      // Another page went on with the match while this one was away: its save is the truth, not what is remembered here.
      if (this.server && frame.save && !frame.save.startsWith(this.pageId)) return location.reload();
      this.server ??= await this.openRoom(frame.save);
      for (const id of frame.guests) this.arrived(id);
      this.setConnected(true);
    } else if (frame.t === 'open') this.arrived(frame.peer);
    else if (frame.t === 'closed') this.left(frame.peer);
    else if (frame.t === 'from') await this.fromGuest(frame.peer, frame.d);
  }

  private async openRoom(sealed: string | null) {
    const { save, session } = await this.keys!;
    const [{ createRoomServer }, { PlayedItems }, { FlaggedItems }] = await loadRoom();
    const open = (resumed: Resumed) =>
      createRoomServer((code) => joinUrl(session, code), undefined, new PlayedItems(inBrowser('history')), new FlaggedItems(inBrowser('flagged')), null, {
        resumed,
        save: (snapshot) => {
          this.snapshot = JSON.stringify(snapshot);
          this.flush();
        },
      });
    const stoppedAt = lastAlive() ?? 0;
    keepAlive(() => this.connected);
    keepScreenOn();
    if (!sealed) return open(null);
    try {
      const saved = JSON.parse(await save.open(sealed.slice(sealed.indexOf('.') + 1)));
      if (saved.version !== SAVE_VERSION) throw new Error(`versione ${saved.version}`);
      return open({ saved, stoppedAt: Math.max(saved.savedAt, stoppedAt) });
    } catch (error) {
      // After a new version, or a rollback. An empty lobby is better than a TV that never opens.
      console.warn('Partita salvata non utilizzabile', error);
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

  // Everything that happens at once leaves in a single frame, together with the save.
  private flush() {
    if (this.isFlushing) return;
    this.isFlushing = true;
    queueMicrotask(() => {
      this.isFlushing = false;
      const { queue, snapshot } = this;
      this.queue = [];
      this.snapshot = null;
      this.outbox = this.outbox.then(() => this.sendOut(queue, snapshot));
    });
  }

  private async sendOut(queue: { peer: string; text: string }[], snapshot: string | null) {
    const { down, save } = await this.keys!;
    const to: { peers: string[]; d: string; text: string }[] = [];
    for (const { peer, text } of queue) {
      const last = to.at(-1);
      if (last?.text === text) last.peers.push(peer);
      else to.push({ peers: [peer], text, d: await down.seal(text) });
    }
    this.link!.send({ to: to.map(({ peers, d }) => ({ peers, d })), ...(snapshot && { save: `${this.pageId}.${await save.seal(snapshot)}` }) });
  }

  constructor() {
    super();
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
