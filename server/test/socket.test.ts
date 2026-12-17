import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ClientToServerEvents,
  HostJoinResult,
  PlayerJoinResult,
  PlayerResumeResult,
  RoomState,
  ServerToClientEvents,
} from '@telequiz/shared';
import { attachSocketServer } from '../src/socket';
import { correctChoice, hiddenWord, leaks, secretWords, wrongChoice } from './helpers';

type Client = Socket<ServerToClientEvents, ClientToServerEvents> & { state?: RoomState };

let server: ReturnType<typeof attachSocketServer>;
let url: string;
let clients: Client[];
let questionPayloads: string[];

beforeEach(async () => {
  const httpServer = createServer();
  server = attachSocketServer(httpServer, (code) => `http://lan/play?room=${code}`);
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`;
  clients = [];
  questionPayloads = [];
});

afterEach(async () => {
  clients.forEach((c) => c.disconnect());
  server.room.backToLobby();
  await server.io.close();
});

async function connect(): Promise<Client> {
  const client: Client = io(url, { transports: ['websocket'], forceNew: true, reconnection: false });
  client.onAny((_event, payload) => payload?.game?.step === 'question' && questionPayloads.push(JSON.stringify(payload)));
  client.on('room:state', (state) => (client.state = state));
  clients.push(client);
  await new Promise<void>((resolve) => client.on('connect', resolve));
  return client;
}

// Sends exactly the given arguments, valid or not, followed by an acknowledgement.
const raw = (client: Client, event: unknown, ...args: unknown[]) =>
  (client.timeout(1000) as unknown as Socket).emitWithAck(event as string, ...args);

async function connectHost() {
  const client = await connect();
  const joined: HostJoinResult = await client.emitWithAck('host:join');
  if (!joined.ok) throw new Error(joined.error);
  client.state = joined.room;
  return { client, joined };
}

async function connectPlayer(nickname: string) {
  const client = await connect();
  const joined: PlayerJoinResult = await client.emitWithAck('player:join', { code: server.room.code, nickname });
  if (!joined.ok) throw new Error(joined.error);
  client.state = joined.room;
  return { client, ...joined };
}

async function resume(playerToken: string) {
  const client = await connect();
  const resumed: PlayerResumeResult = await client.emitWithAck('player:resume', { playerToken });
  return { client, resumed };
}

const waitForStep = (client: Client, step: string) =>
  vi.waitFor(() => expect(client.state?.game?.step ?? 'lobby').toBe(step), { timeout: 5000 });

describe('host', () => {
  it('receives the room and the join link', async () => {
    const { joined } = await connectHost();
    expect(joined).toMatchObject({ ok: true, joinUrl: `http://lan/play?room=${server.room.code}` });
  });

  it.each([
    ['host:selectGame', { gameId: 'quiz' }],
    ['host:setMatchLength', { length: 5 }],
    ['host:startGame'],
    ['host:skipTimer'],
    ['host:next'],
    ['host:hint'],
    ['host:playAgain'],
    ['host:backToLobby'],
    ['host:removePlayer', { playerId: 'x' }],
  ])('%s is refused to players', async (event, ...args) => {
    const { client } = await connectPlayer('Marco');
    expect(await raw(client, event, ...args)).toEqual({ ok: false, error: 'NOT_ALLOWED' });
  });

  it('removes a player, who is told and can join again', async () => {
    const { client: host } = await connectHost();
    const marco = await connectPlayer('Marco');
    const removed = new Promise<void>((resolve) => marco.client.on('player:removed', resolve));
    await host.emitWithAck('host:removePlayer', { playerId: marco.playerId });
    await removed;
    await vi.waitFor(() => expect(host.state?.players).toEqual([]));
    expect((await resume(marco.playerToken)).resumed).toEqual({ ok: false, error: 'INVALID_TOKEN' });
    expect(await raw(marco.client, 'player:join', { code: server.room.code, nickname: 'Marco' })).toMatchObject({ ok: true });
  });
});

describe('connection', () => {
  it('shows players going offline and coming back', async () => {
    const { client: host } = await connectHost();
    const marco = await connectPlayer('Marco');
    await vi.waitFor(() => expect(host.state?.players[0]?.connected).toBe(true));
    marco.client.disconnect();
    await vi.waitFor(() => expect(host.state?.players[0].connected).toBe(false));
    await resume(marco.playerToken);
    await vi.waitFor(() => expect(host.state?.players[0].connected).toBe(true));
  });

  it('replaces the old socket when the same token connects twice', async () => {
    const { client: host } = await connectHost();
    const marco = await connectPlayer('Marco');
    await resume(marco.playerToken);
    await vi.waitFor(() => expect(marco.client.connected).toBe(false));
    await vi.waitFor(() => expect(host.state?.players).toMatchObject([{ connected: true }]));
  });

  it('removes a player who leaves', async () => {
    const { client: host } = await connectHost();
    const marco = await connectPlayer('Marco');
    await marco.client.emitWithAck('player:leave');
    await vi.waitFor(() => expect(host.state?.players).toEqual([]));
  });
});

describe('match', () => {
  it('plays a full match without leaking any answer', async () => {
    const { client: host } = await connectHost();
    const anna = await connectPlayer('Anna');
    const bruno = await connectPlayer('Bruno');
    await host.emitWithAck('host:setMatchLength', { length: 5 });
    await host.emitWithAck('host:startGame');

    for (let index = 0; index < 5; index++) {
      await vi.waitFor(() => expect(anna.client.state?.game).toMatchObject({ step: 'question', index }));
      const room = anna.client.state!;
      await anna.client.emitWithAck('player:answer', { index, choice: correctChoice(room) });
      await bruno.client.emitWithAck('player:answer', { index, choice: wrongChoice(room) });
      await waitForStep(host, 'reveal');
      await host.emitWithAck('host:next');
    }

    await waitForStep(bruno.client, 'finished');
    expect(bruno.client.state!.game!.standings).toMatchObject([
      { nickname: 'Anna', rank: 1 },
      { nickname: 'Bruno', rank: 2, score: 0 },
    ]);
    expect(questionPayloads.length).toBeGreaterThan(20);
    for (const payload of questionPayloads) expect(payload).not.toMatch(/correctIndex|picks|results|choice|points/);
  });

  it('restores a locked answer after a reload', async () => {
    const { client: host } = await connectHost();
    const anna = await connectPlayer('Anna');
    const bruno = await connectPlayer('Bruno');
    await host.emitWithAck('host:startGame');
    await waitForStep(anna.client, 'question');
    await anna.client.emitWithAck('player:answer', { index: 0, choice: 2 });
    anna.client.disconnect();
    bruno.client.disconnect();
    expect((await resume(anna.playerToken)).resumed).toMatchObject({ ok: true, own: { kind: 'quiz', choice: 2 } });
    expect((await resume(bruno.playerToken)).resumed).toMatchObject({ ok: true, own: null });
  });
});

describe('catena', () => {
  it('plays a full match without sending hidden words', async () => {
    const { client: host } = await connectHost();
    const anna = await connectPlayer('Anna');
    const bruno = await connectPlayer('Bruno');
    const received: string[] = [];
    bruno.client.onAny((_event, payload) => received.push(JSON.stringify(payload)));
    await host.emitWithAck('host:selectGame', { gameId: 'catena' });
    await host.emitWithAck('host:setMatchLength', { length: 2 });
    await host.emitWithAck('host:startGame');

    for (let i = 0; i < 20 && host.state?.game?.step !== 'finished'; i++) {
      if (host.state?.game?.step === 'link') {
        await vi.waitFor(() => expect(bruno.client.state?.game).toMatchObject({ step: 'link' }));
        const { chain, active } = bruno.client.state!.game as { chain: number; active: number };
        const word = hiddenWord(bruno.client.state!);
        const secrets = secretWords(bruno.client.state!);
        received.length = 0;
        expect(await raw(bruno.client, 'player:guess', { chain, active, text: 'boh' })).toEqual({ ok: true, word: null });
        expect(await raw(anna.client, 'player:guess', { chain, active, text: word })).toEqual({ ok: true, word });
        await vi.waitFor(() => expect(bruno.client.state?.game).toMatchObject({ solvedIds: [anna.playerId] }));
        expect(leaks(received.join(), secrets)).toEqual([]);
        await host.emitWithAck('host:skipTimer');
      }
      await host.emitWithAck('host:next');
      await vi.waitFor(() => expect(host.state?.game?.step).not.toBe('reveal'));
    }
    expect(host.state!.game!.standings).toMatchObject([{ nickname: 'Anna', rank: 1 }, { nickname: 'Bruno', score: 0 }]);
  });

  it('gives the solved word back after a reload', async () => {
    const { client: host } = await connectHost();
    const anna = await connectPlayer('Anna');
    await connectPlayer('Bruno');
    await host.emitWithAck('host:selectGame', { gameId: 'catena' });
    await host.emitWithAck('host:startGame');
    await waitForStep(anna.client, 'link');
    const word = hiddenWord(anna.client.state!);
    await anna.client.emitWithAck('player:guess', { chain: 0, active: 1, text: word });
    anna.client.disconnect();
    expect((await resume(anna.playerToken)).resumed).toMatchObject({ ok: true, own: { kind: 'catena', word } });
  });
});

describe('malformed messages', () => {
  it.each([
    ['a missing payload', 'player:join'],
    ['a null payload', 'player:answer', null],
    ['a text payload', 'player:resume', 'token'],
    ['an extra argument', 'player:join', {}, {}],
    ['an unexpected payload', 'player:leave', {}],
    ['a numeric event', 5],
    ['an object that breaks text conversion', 'player:join', { code: { toString: 1 }, nickname: 'Marco' }],
    ['fields of the wrong type', 'player:answer', { index: {}, choice: [] }],
    ['a guess that is not text', 'player:guess', { chain: 0, active: 1, text: { length: 3 } }],
    ['an empty object', 'player:resume', {}],
  ])('%s is refused without stopping the server', async (_name, event, ...args) => {
    const client = await connect();
    expect(await raw(client, event, ...args)).toMatchObject({ ok: false });
    expect(await raw(client, 'host:join')).toMatchObject({ ok: true });
  });

  it('refuses bad host payloads', async () => {
    const { client } = await connectHost();
    for (const event of ['host:selectGame', 'host:setMatchLength', 'host:removePlayer']) {
      expect(await raw(client, event, null)).toMatchObject({ ok: false });
      expect(await raw(client, event, {})).toMatchObject({ ok: false });
    }
  });

  it('ignores messages without an acknowledgement', async () => {
    const client = await connect();
    (client as unknown as Socket).emit('player:join', { code: server.room.code, nickname: 'Marco' });
    (client as unknown as Socket).emit('player:answer', null);
    expect(await raw(client, 'host:join')).toMatchObject({ ok: true, room: { players: [] } });
  });
});
