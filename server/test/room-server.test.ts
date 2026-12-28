import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { RoomState } from '@telequiz/shared';
import { Room } from '../src/room';
import { createRoomServer, type Peer } from '../src/room-server';
import { correctChoice, hiddenWord, threadAt } from './helpers';

// Devices in memory: the room must work whatever carries the messages.
let server: ReturnType<typeof createRoomServer>;

class Device implements Peer {
  received: [event: string, payload: unknown][] = [];
  isClosed = false;

  constructor(readonly id: string) {
    server.open(this);
  }

  send(event: string, payload?: unknown) {
    this.received.push([event, structuredClone(payload)]);
  }

  close() {
    this.isClosed = true;
    server.closed(this);
  }

  // Undefined when nothing answers.
  ask(event: unknown, ...payload: unknown[]) {
    let reply: any;
    server.receive(this, event, [...payload, (result: unknown) => (reply = structuredClone(result))]);
    return reply;
  }

  all = (event: string) => this.received.filter(([name]) => name === event).map(([, payload]) => payload);
  get state() {
    return this.all('room:state').at(-1) as RoomState;
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  server = createRoomServer((code) => `https://example.test/#${code}`, undefined, undefined, undefined, 'build-1');
});

afterEach(() => {
  server.room.backToLobby();
  vi.useRealTimers();
});

function openRoom(joinUrl: string | null = `https://example.test/#${server.room.code}`) {
  const host = new Device('tv');
  expect(host.ask('host:join')).toMatchObject({ ok: true, joinUrl });
  const anna = new Device('anna');
  const { playerToken } = anna.ask('player:join', { code: server.room.code, nickname: 'Anna' });
  return { host, anna, playerToken };
}

it('plays a question without any network', () => {
  const { host, anna } = openRoom();
  expect(anna.all('server:version')).toEqual(['build-1']);
  expect(host.ask('host:startGame')).toEqual({ ok: true });
  expect(anna.ask('player:answer', { index: 0, choice: correctChoice(anna.state) })).toMatchObject({ ok: true });
  expect(anna.state.game).toMatchObject({ step: 'reveal' });
  expect(host.state).toEqual(anna.state);
});

// The PC keeps only tournaments, in its own way. The lobby is saved for the online host.
it('makes no save of the lobby unless someone keeps it', () => {
  const makeSave = vi.spyOn(Room.prototype, 'toLobbySnapshot');
  const { host } = openRoom();
  host.ask('host:startGame');
  expect(makeSave).not.toHaveBeenCalled();

  server.room.backToLobby();
  const save = vi.fn();
  server = createRoomServer(() => null, undefined, undefined, undefined, null, { saved: null, save });
  openRoom(null);
  expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ version: 1, code: server.room.code }));
});

it('gives the host rights only to who asked for them', () => {
  const { anna } = openRoom();
  expect(anna.ask('host:startGame')).toEqual({ ok: false, error: 'NOT_ALLOWED' });
  expect(anna.state.phase).toBe('lobby');
});

it('sends nothing to a device that has not joined, was removed or has left', () => {
  const { host, anna } = openRoom();
  const stranger = new Device('stranger');
  const bruno = new Device('bruno');
  bruno.ask('player:join', { code: server.room.code, nickname: 'Bruno' });
  host.ask('host:removePlayer', { playerId: host.state.players[0].id });
  bruno.ask('player:leave');
  const before = [anna, bruno].map((d) => d.received.length);
  host.ask('host:setMode', { mode: 'squadre' });
  expect(anna.received.at(-1)).toEqual(['player:removed', undefined]);
  expect([anna, bruno].map((d) => d.received.length)).toEqual(before);
  expect(stranger.all('room:state')).toEqual([]);
});

it('closes the old connection of a player who comes back, and keeps the seat', () => {
  const { host, anna, playerToken } = openRoom();
  const again = new Device('anna-2');
  expect(again.ask('player:resume', { playerToken })).toMatchObject({ ok: true });
  expect(anna.isClosed).toBe(true);
  expect(host.state.players).toMatchObject([{ nickname: 'Anna', connected: true }]);
});

// The phone gave it up after 3 seconds without a reply, and opened a new one.
it('does not give the seat back to an older connection, whose request arrives late', () => {
  const { host, anna, playerToken } = openRoom();
  const abandoned = new Device('anna-2');
  const good = new Device('anna-3');
  expect(good.ask('player:resume', { playerToken })).toMatchObject({ ok: true });
  expect(anna.isClosed).toBe(true);
  expect(abandoned.ask('player:resume', { playerToken })).toBeUndefined();
  expect([abandoned.isClosed, good.isClosed]).toEqual([true, false]);
  expect(host.state.players).toMatchObject([{ nickname: 'Anna', connected: true }]);
  host.ask('host:startGame');
  expect(good.ask('player:answer', { index: 0, choice: correctChoice(good.state) })).toMatchObject({ ok: true });
});

it('lets an older connection come back when the newer one is gone', () => {
  const { host, playerToken } = openRoom();
  const older = new Device('anna-2');
  const newer = new Device('anna-3');
  newer.ask('player:resume', { playerToken });
  newer.close();
  expect(older.ask('player:resume', { playerToken })).toMatchObject({ ok: true });
  expect(host.state.players).toMatchObject([{ nickname: 'Anna', connected: true }]);
});

const MOVES = {
  quiz: (state: RoomState) => ['player:answer', { choice: correctChoice(state) }] as const,
  catena: (state: RoomState) => ['player:guess', { text: hiddenWord(state) }] as const,
  filo: (state: RoomState) => ['player:guess', { text: threadAt(state).word }] as const,
};

// The number of the question alone is the same in every match.
it.each(['quiz', 'catena', 'filo'] as const)('does not count in a match of %s what was sent for the one before', (gameId) => {
  const { host, anna } = openRoom();
  host.ask('host:selectGame', { gameId });
  host.ask('host:startGame');
  const { matchId: old, step } = anna.state.game!;
  host.ask('host:backToLobby');
  host.ask('host:startGame');
  const [event, move] = MOVES[gameId](anna.state);
  expect(anna.ask(event, { ...move, index: 0, matchId: old })).toEqual({ ok: false, error: 'NOT_ALLOWED' });
  expect(anna.state.game).toMatchObject({ step, index: 0 });
  expect(anna.ask(event, { ...move, index: 0, matchId: anna.state.game!.matchId })).toMatchObject({ ok: true });
  expect(anna.state.game).toMatchObject({ step: 'reveal' });
});

// In a tournament the phones keep their page after the PC is updated.
it.each(['quiz', 'catena', 'filo'] as const)('still counts a move in %s from a page that does not name its match', (gameId) => {
  const { host, anna } = openRoom();
  host.ask('host:selectGame', { gameId });
  host.ask('host:startGame');
  const [event, move] = MOVES[gameId](anna.state);
  expect(anna.ask(event, { ...move, index: 0 })).toMatchObject({ ok: true });
});

it.each(['toString', 'constructor', '__proto__', 'unknown'])('does not answer to an event called %s', (event) => {
  const { anna } = openRoom();
  expect(anna.ask(event)).toBeUndefined();
});
