import { DurableObject } from 'cloudflare:workers';
import { CLOSE } from './codes';

export interface Env {
  ROOMS: DurableObjectNamespace<RelayRoom>;
  DOORMEN: DurableObjectNamespace<Doorman>;
  // Only for the tests: other values for some of the limits, as JSON.
  LIMITS?: string;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const LIMITS = {
  // The largest message, in characters. A guest only sends short ones.
  hostFrame: 128 * 1024,
  guestFrame: 2 * 1024,
  // Messages in a row, and how many a second after those.
  hostBurst: 150,
  hostPerSecond: 40,
  guestBurst: 20,
  guestPerSecond: 5,
  guests: 30,
  // New rooms from the same network. Phones on mobile data can share an address, so it is generous.
  roomsPerNetwork: 20,
  networkMs: 24 * HOUR,
  // A host that never says who it is.
  unclaimedHosts: 3,
  claimMs: 10_000,
  // Pages send a ping every 10 seconds. Without one for this long, the device is asleep or gone.
  silentMs: 20_000,
  // Connected, but nobody plays.
  idleMs: HOUR,
  sweepMs: 15 * MINUTE,
  // Everything about a room is deleted this long after the last move, and in any case after a day.
  roomMs: 12 * HOUR,
  roomMaxMs: 24 * HOUR,
};

const limitsOf = (env: Env): typeof LIMITS => ({ ...LIMITS, ...JSON.parse(env.LIMITS ?? '{}') });

interface Seat {
  role: 'host' | 'guest';
  id: string;
  // A host counts only after it has shown its token.
  isReady: boolean;
  since: number;
  // The last message that was not a ping.
  active: number;
  // Only for hosts: a fingerprint of where they come from.
  network?: string;
}

export default {
  async fetch(request: Request, env: Env) {
    const { pathname, searchParams } = new URL(request.url);
    if (pathname === '/relay/alive') return answer(204);
    const [, isStatus, id] = pathname.match(/^\/relay\/(status\/)?([\w-]{16})$/) ?? [];
    if (!id) return answer(404);
    const room = env.ROOMS.get(env.ROOMS.idFromName(id));
    try {
      if (isStatus) return answer((await room.isAwake()) ? 204 : 503);
      const role = searchParams.get('as');
      if (role !== 'host' && role !== 'guest') return answer(404);
      if (request.headers.get('upgrade') !== 'websocket') return answer(426);
      // Other sites must not use this relay from their pages.
      const origin = request.headers.get('origin');
      if (!origin || new URL(origin).host !== request.headers.get('host')) return answer(403);
      return await room.fetch(request);
    } catch (error) {
      return answer(503, isOutOfQuota(error) ? 'limit' : 'error');
    }
  },
};

const answer = (status: number, reason?: string) => new Response(reason ?? null, { status, headers: { 'cache-control': 'no-store' } });

// Cloudflare does not document the exact words. Whatever else fails is still reported, as an error.
const isOutOfQuota = (error: unknown) => /free tier|exceeded allowed|daily limit/i.test(String(error));

// Counts the rooms opened from one network, for a day.
export class Doorman extends DurableObject<Env> {
  async admit() {
    const limits = limitsOf(this.env);
    const rooms = (await this.ctx.storage.get<number>('rooms')) ?? 0;
    if (rooms >= limits.roomsPerNetwork) return false;
    // First the alarm: without one, the count would never start again.
    if (rooms === 0) await this.ctx.storage.setAlarm(Date.now() + limits.networkMs);
    await this.ctx.storage.put('rooms', rooms + 1);
    return true;
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}

// Passes sealed messages between one host and its guests, and keeps the host's last sealed save.
// Cloudflare can put it to sleep between two messages, with the devices still connected: memory holds only what can be lost.
export class RelayRoom extends DurableObject<Env> {
  // Changes whenever the object wakes up from hibernation, so that a test can tell.
  private readonly instance = crypto.randomUUID().slice(0, 8);
  private readonly limits: typeof LIMITS;
  // How many messages each device can still send. After a sleep they would all be full again anyway.
  private readonly budgets = new Map<string, { left: number; at: number }>();
  // False while the free quota does not allow saves. Unknown after a sleep: the host is told again.
  private isSaving?: boolean;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.limits = limitsOf(env);
    // Answered by Cloudflare itself, without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async isAwake() {
    return true;
  }

  async fetch(request: Request) {
    const role = new URL(request.url).searchParams.get('as') as Seat['role'];
    const { 0: client, 1: server } = new WebSocketPair();
    const refusal = role === 'guest' ? await this.refusal() : null;
    if (refusal) {
      server.accept();
      server.close(refusal, 'REFUSED');
      return new Response(null, { status: 101, webSocket: client });
    }
    if (role === 'host') this.dropUnclaimed();
    this.ctx.acceptWebSocket(server, [role]);
    const now = Date.now();
    const seat: Seat = { role, id: crypto.randomUUID(), isReady: role === 'guest', since: now, active: now };
    if (role === 'host') seat.network = await fingerprint(request.headers.get('cf-connecting-ip') ?? '');
    server.serializeAttachment(seat);
    // Also for a host that never says who it is: the alarm finds a room without an owner, and closes it.
    await this.attempt(() => this.checkWithin(role === 'host' ? this.limits.claimMs : this.limits.sweepMs));
    if (role === 'guest') {
      const host = this.host();
      send(server, { t: 'ready', host: host !== undefined });
      send(host, { t: 'open', peer: seat.id });
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket: WebSocket, data: string | ArrayBuffer) {
    const seat = seatOf(socket);
    const isHost = seat.role === 'host';
    if (!this.canSend(seat)) return this.expel(socket, CLOSE.tooFast, 'TOO_FAST');
    const frame = parse(data, isHost ? this.limits.hostFrame : this.limits.guestFrame);
    if (!frame) return this.expel(socket, CLOSE.badFrame, 'BAD_FRAME');
    if (isHost && !seat.isReady) return this.claim(socket, seat, frame.token);
    if (!seat.isReady) return;
    // Asking who is there is not playing.
    if (!frame.who) socket.serializeAttachment({ ...seat, active: Date.now() } satisfies Seat);
    if (isHost) await this.fromHost(socket, frame);
    else if (typeof frame.d === 'string') send(this.host(), { t: 'from', peer: seat.id, d: frame.d });
  }

  async webSocketClose(socket: WebSocket) {
    this.left(socket);
  }

  async webSocketError(socket: WebSocket) {
    this.left(socket);
  }

  // Runs every quarter of an hour while someone is connected, then once more when everything has to go.
  async alarm() {
    const { idleMs, sweepMs, roomMs, roomMaxMs } = this.limits;
    const now = Date.now();
    const { storage } = this.ctx;
    const born = (await storage.get<number>('born')) ?? 0;
    const saved = (await storage.get<number>('seen')) ?? 0;
    const seen = Math.max(saved, ...this.present().map((s) => seatOf(s).active));
    const end = Math.min(seen + roomMs, born + roomMaxMs);
    if (now >= end) {
      for (const socket of this.ctx.getWebSockets()) this.dismiss(socket, CLOSE.expired, 'EXPIRED');
      return storage.deleteAll();
    }
    this.dropUnclaimed();
    this.dropSilent();
    if (now >= seen + idleMs) for (const socket of this.present()) this.dismiss(socket, CLOSE.idle, 'IDLE');
    if (seen !== saved) await storage.put('seen', seen);
    await storage.setAlarm(this.present().length > 0 ? Math.min(end, now + sweepMs, seen + idleMs) : end);
  }

  // The first host to arrive owns the room. Only a hash of its token is kept.
  private async claim(socket: WebSocket, seat: Seat, token: unknown) {
    if (typeof token !== 'string' || token.length < 40) return this.expel(socket, CLOSE.notHost, 'NOT_HOST');
    const hash = await sha256(token);
    let owner = await this.ctx.storage.get<string>('owner');
    if (owner === undefined) {
      try {
        const isAdmitted = await this.env.DOORMEN.get(this.env.DOORMEN.idFromName(seat.network!)).admit();
        if (!isAdmitted) return this.expel(socket, CLOSE.tooManyRooms, 'TOO_MANY_ROOMS');
        // Someone else may have been quicker in the meantime.
        owner = await this.ctx.storage.get<string>('owner');
        if (owner === undefined) await this.ctx.storage.put({ owner: hash, born: Date.now() });
        owner ??= hash;
      } catch (error) {
        if (isOutOfQuota(error)) return this.expel(socket, CLOSE.limit, 'LIMIT');
        throw error;
      }
    }
    if (owner !== hash) return this.expel(socket, CLOSE.notHost, 'NOT_HOST');
    const now = Date.now();
    this.isSaving = await this.attempt(async () => {
      await this.ctx.storage.put('seen', now);
      await this.checkWithin(Math.min(this.limits.sweepMs, this.limits.idleMs));
    });

    for (const other of this.ctx.getWebSockets('host')) {
      if (other !== socket && seatOf(other).isReady) this.dismiss(other, CLOSE.replaced, 'REPLACED');
    }
    socket.serializeAttachment({ ...seat, isReady: true, since: now, active: now } satisfies Seat);
    const guests = this.guests();
    const save = (await this.ctx.storage.get<string>('save')) ?? null;
    send(socket, { t: 'ready', guests: guests.map((g) => seatOf(g).id), save, saving: this.isSaving, instance: this.instance });
    for (const guest of guests) send(guest, { t: 'host', on: true });
  }

  private async fromHost(host: WebSocket, frame: Record<string, unknown>) {
    // Saved before anyone sees it, so that a page reload never goes back in time.
    // Out of quota the match goes on without saves, and the host is told.
    if (typeof frame.save === 'string') {
      const wasSaving = this.isSaving;
      this.isSaving = await this.attempt(() => this.keep(frame.save as string));
      if (this.isSaving !== wasSaving) send(host, { t: 'saving', saving: this.isSaving });
    }
    const guests = new Map(this.guests().map((g) => [seatOf(g).id, g]));
    if (Array.isArray(frame.to)) {
      for (const { peers, d } of frame.to) for (const peer of peers) send(guests.get(peer), { d });
    }
    const replaced = guests.get(frame.replaced as string);
    if (replaced) this.expel(replaced, CLOSE.replaced, 'REPLACED');
    if (frame.who) {
      this.dropSilent();
      // A sign of life for everyone: it comes from the object itself, unlike the answers to the pings.
      for (const socket of this.present()) send(socket, { t: 'here' });
    }
  }

  protected async keep(save: string) {
    await this.ctx.storage.put('save', save);
  }

  // False if the free quota is over: what is already open goes on.
  private async attempt(write: () => Promise<unknown>) {
    try {
      await write();
      return true;
    } catch (error) {
      if (!isOutOfQuota(error)) throw error;
      return false;
    }
  }

  private async checkWithin(ms: number) {
    const planned = await this.ctx.storage.getAlarm();
    if (planned === null || planned > Date.now() + ms) await this.ctx.storage.setAlarm(Date.now() + ms);
  }

  private async refusal() {
    if ((await this.ctx.storage.get('owner')) === undefined) return CLOSE.noRoom;
    if (this.guests().length >= this.limits.guests) this.dropSilent();
    return this.guests().length >= this.limits.guests ? CLOSE.full : null;
  }

  private canSend({ id, role }: Seat) {
    const [burst, perSecond] = role === 'host' ? [this.limits.hostBurst, this.limits.hostPerSecond] : [this.limits.guestBurst, this.limits.guestPerSecond];
    const now = Date.now();
    const { left, at } = this.budgets.get(id) ?? { left: burst, at: now };
    const budget = Math.min(burst, left + ((now - at) / 1000) * perSecond);
    this.budgets.set(id, { left: Math.max(0, budget - 1), at: now });
    return budget >= 1;
  }

  private dropSilent() {
    for (const guest of this.guests()) {
      if (!this.isSilent(guest)) continue;
      const { id } = seatOf(guest);
      this.dismiss(guest, CLOSE.silent, 'SILENT');
      send(this.host(), { t: 'closed', peer: id });
    }
  }

  // Makes room for the next one: whoever knows the address could otherwise keep the real host out.
  private dropUnclaimed() {
    const waiting = this.ctx
      .getWebSockets('host')
      .filter((h) => h.readyState === WebSocket.OPEN && !seatOf(h).isReady)
      .sort((a, b) => seatOf(b).since - seatOf(a).since);
    waiting.forEach((h, i) => {
      if (i >= this.limits.unclaimedHosts - 1 || Date.now() - seatOf(h).since > this.limits.claimMs) h.close(CLOSE.notHost, 'NOT_CLAIMED');
    });
  }

  private left(socket: WebSocket) {
    const seat = seatOf(socket);
    this.budgets.delete(seat.id);
    try {
      socket.close();
    } catch {
      // Already closed.
    }
    if (!seat.isReady) return;
    socket.serializeAttachment({ ...seat, isReady: false } satisfies Seat);
    if (seat.role === 'guest') return send(this.host(), { t: 'closed', peer: seat.id });
    for (const guest of this.guests()) send(guest, { t: 'host', on: false });
  }

  // Closes a device, and tells the others that it left.
  private expel(socket: WebSocket, code: number, reason: string) {
    const seat = seatOf(socket);
    this.dismiss(socket, code, reason);
    if (!seat.isReady) return;
    if (seat.role === 'guest') send(this.host(), { t: 'closed', peer: seat.id });
    else for (const guest of this.guests()) send(guest, { t: 'host', on: false });
  }

  // Closes a device whose place is taken at once, or when the whole room goes.
  private dismiss(socket: WebSocket, code: number, reason: string) {
    socket.serializeAttachment({ ...seatOf(socket), isReady: false } satisfies Seat);
    socket.close(code, reason);
  }

  private present() {
    return this.ctx.getWebSockets().filter((s) => seatOf(s).isReady);
  }

  private guests() {
    return this.ctx.getWebSockets('guest').filter((g) => seatOf(g).isReady);
  }

  private host() {
    const host = this.ctx.getWebSockets('host').find((h) => seatOf(h).isReady);
    if (!host || !this.isSilent(host)) return host;
    this.expel(host, CLOSE.silent, 'SILENT');
    return undefined;
  }

  private isSilent(socket: WebSocket) {
    const heard = this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? 0;
    return Date.now() - Math.max(heard, seatOf(socket).since) > this.limits.silentMs;
  }
}

const seatOf = (socket: WebSocket) => socket.deserializeAttachment() as Seat;

function send(socket: WebSocket | undefined, frame: object) {
  try {
    socket?.send(JSON.stringify(frame));
  } catch {
    // The device left in the meantime: its close event follows.
  }
}

function parse(data: string | ArrayBuffer, limit: number): Record<string, unknown> | null {
  if (typeof data !== 'string' || data.length > limit) return null;
  try {
    const frame = JSON.parse(data);
    return typeof frame === 'object' && frame !== null ? frame : null;
  } catch {
    return null;
  }
}

// A home has one IPv4 address, or a whole range of IPv6 ones that begin in the same way.
function fingerprint(ip: string) {
  if (!ip.includes(':')) return sha256(ip);
  const [start, end = ''] = ip.split('::');
  const groups = [start.split(':'), end.split(':').filter(Boolean)];
  const zeros = ip.includes('::') ? Array(Math.max(0, 8 - groups[0].length - groups[1].length)).fill('0') : [];
  return sha256([...groups[0], ...zeros, ...groups[1]].slice(0, 4).map((g) => parseInt(g || '0', 16).toString(16)).join(':'));
}

async function sha256(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
