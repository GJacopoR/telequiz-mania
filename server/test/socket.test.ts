import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
import catena from '../src/bank/catena.json';
import quiz from '../src/bank/quiz.json';
import { SavedRoom } from '../src/saved-room';
import { attachSocketServer } from '../src/socket';
import { correctChoice, hiddenWord, leaksWord, threadAt, wrongChoice } from './helpers';

type Client = Socket<ServerToClientEvents, ClientToServerEvents> & { state?: RoomState };

let server: ReturnType<typeof attachSocketServer>;
let url: string;
let clients: Client[];
let questionPayloads: string[];

async function startServer(savedRoom?: SavedRoom, build: string | null = null) {
  const httpServer = createServer();
  server = attachSocketServer(httpServer, (code) => `http://lan/play?room=${code}`, savedRoom, undefined, undefined, build);
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`;
}

beforeEach(async () => {
  await startServer();
  clients = [];
  questionPayloads = [];
});

afterEach(async () => {
  clients.forEach((c) => c.disconnect());
  server.room.backToLobby();
  server.room.refreshAuto();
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
    ['host:setMode', { mode: 'squadre' }],
    ['host:setFormat', { format: 'torneo' }],
    ['host:setAuto', { isAuto: true }],
    ['host:flag', { index: 0, isWrong: true }],
    ['host:setLineup', { lineup: [{ gameId: 'quiz', length: 5 }, { gameId: 'quiz', length: 5 }] }],
    ['host:setMatchLength', { length: 5 }],
    ['host:setSettings', { isRace: true, waitsForVoice: true }],
    ['host:endReading', { index: 0 }],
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

describe('teams', () => {
  it('lets players choose on their own phone and restores the team after a reload', async () => {
    const { client: host } = await connectHost();
    const anna = await connectPlayer('Anna');
    const bruno = await connectPlayer('Bruno');
    await host.emitWithAck('host:setMode', { mode: 'squadre' });
    expect(await anna.client.emitWithAck('player:chooseTeam', { teamId: 'a' })).toEqual({ ok: true });
    expect(await bruno.client.emitWithAck('player:chooseTeam', { teamId: 'b' })).toEqual({ ok: true });
    await host.emitWithAck('host:startGame');
    expect(await anna.client.emitWithAck('player:chooseTeam', { teamId: 'b' })).toEqual({ ok: false, error: 'NOT_ALLOWED' });

    anna.client.disconnect();
    const { resumed } = await resume(anna.playerToken);
    expect(resumed.ok && resumed.room.players.map((p) => p.teamId)).toEqual(['a', 'b']);
    for (const payload of questionPayloads) expect(payload).not.toMatch(/correctIndex|picks|results|choice|points/);
  });
});

describe('catena', () => {
  async function startCatena(host: Client) {
    await host.emitWithAck('host:selectGame', { gameId: 'catena' });
    await host.emitWithAck('host:setMatchLength', { length: 5 });
    await host.emitWithAck('host:startGame');
  }
  const guess = (client: Client, index: number, text: string) => raw(client, 'player:guess', { index, text });

  it('plays a full match without sending hidden words', async () => {
    const { client: host } = await connectHost();
    const anna = await connectPlayer('Anna');
    const bruno = await connectPlayer('Bruno');
    const received: string[] = [];
    bruno.client.onAny((_event, payload) => received.push(JSON.stringify(payload)));
    await startCatena(host);

    for (let index = 0; index < 5; index++) {
      await vi.waitFor(() => expect(bruno.client.state?.game).toMatchObject({ step: 'word', index }));
      const word = hiddenWord(bruno.client.state!);
      const reply = await guess(bruno.client, index, 'boh');
      expect(reply).toMatchObject({ ok: true, outcome: 'wrong', own: { wrong: 1, word: null } });
      expect(await guess(anna.client, index, word)).toMatchObject({ ok: true, outcome: 'right', own: { word } });
      await vi.waitFor(() => expect(bruno.client.state?.game).toMatchObject({ solvedIds: [anna.playerId] }));
      expect(leaksWord([...received, JSON.stringify(reply)].join(), word)).toBe(false);
      await host.emitWithAck('host:skipTimer');
      await waitForStep(bruno.client, 'reveal');
      await host.emitWithAck('host:next');
      received.length = 0;
    }
    await waitForStep(host, 'finished');
    expect(host.state!.game!.standings).toMatchObject([{ nickname: 'Anna', rank: 1 }, { nickname: 'Bruno', score: 0 }]);
  });

  it('keeps personal letters and errors private, and restores them after a reload', async () => {
    const { client: host } = await connectHost();
    const anna = await connectPlayer('Anna');
    const bruno = await connectPlayer('Bruno');
    await startCatena(host);
    await waitForStep(anna.client, 'word');
    const word = hiddenWord(anna.client.state!).toUpperCase();
    await guess(anna.client, 0, 'boh');
    await vi.waitFor(() => expect(bruno.client.state?.game).toMatchObject({ prefix: word[0], wrongGuesses: 1 }));
    anna.client.disconnect();
    bruno.client.disconnect();
    expect((await resume(anna.playerToken)).resumed).toMatchObject({ own: { prefix: word.slice(0, 2), wrong: 1 } });
    expect((await resume(bruno.playerToken)).resumed).toMatchObject({ own: { prefix: word[0], wrong: 0 } });
  });

  it('sends each player their own letters when the host helps', async () => {
    const { client: host } = await connectHost();
    const anna = await connectPlayer('Anna');
    const bruno = await connectPlayer('Bruno');
    const own: Record<string, unknown> = {};
    anna.client.on('player:own', (move) => (own.anna = move));
    bruno.client.on('player:own', (move) => (own.bruno = move));
    await startCatena(host);
    await waitForStep(anna.client, 'word');
    await host.emitWithAck('host:hint');
    await vi.waitFor(() => expect(own).toMatchObject({ anna: { wrong: 0 }, bruno: { wrong: 0 } }));
    expect(own.anna).toMatchObject({ prefix: hiddenWord(anna.client.state!).slice(0, 2).toUpperCase() });
  });
});

describe('il filo comune', () => {
  it('takes guesses and the host help, and sends each player only their own move', async () => {
    const { client: host } = await connectHost();
    const anna = await connectPlayer('Anna');
    const bruno = await connectPlayer('Bruno');
    const own: Record<string, unknown> = {};
    anna.client.on('player:own', (move) => (own.anna = move));
    bruno.client.on('player:own', (move) => (own.bruno = move));
    await host.emitWithAck('host:selectGame', { gameId: 'filo' });
    await host.emitWithAck('host:startGame');
    await waitForStep(anna.client, 'clue');
    const word = threadAt(anna.client.state!).word;

    expect(await raw(anna.client, 'player:guess', { index: 0, text: 'zzzprova' })).toMatchObject({ ok: true, outcome: 'wrong', own: { kind: 'filo', wrong: 1 } });
    await host.emitWithAck('host:hint');
    await vi.waitFor(() => expect(bruno.client.state?.game).toMatchObject({ clues: { length: 2 } }));
    expect(JSON.stringify(own.bruno ?? {})).not.toContain('zzzprova');
    expect(await raw(bruno.client, 'player:guess', { index: 0, text: word })).toMatchObject({ ok: true, outcome: 'right', own: { word } });
    expect(leaksWord(JSON.stringify(anna.client.state), word)).toBe(false);
  });
});

describe('a race between teams in catena', () => {
  it('sends letters and tried words to teammates only', async () => {
    const { client: host } = await connectHost();
    await host.emitWithAck('host:setSettings', { isRace: true, waitsForVoice: false });
    const players = { anna: await connectPlayer('Anna'), aldo: await connectPlayer('Aldo'), bruno: await connectPlayer('Bruno') };
    const { anna, aldo, bruno } = players;
    await host.emitWithAck('host:setMode', { mode: 'squadre' });
    await anna.client.emitWithAck('player:chooseTeam', { teamId: 'a' });
    await aldo.client.emitWithAck('player:chooseTeam', { teamId: 'a' });
    await bruno.client.emitWithAck('player:chooseTeam', { teamId: 'b' });
    await host.emitWithAck('host:selectGame', { gameId: 'catena' });
    await host.emitWithAck('host:startGame');
    await waitForStep(bruno.client, 'word');

    const received: Record<string, string[]> = { aldo: [], bruno: [], host: [] };
    aldo.client.onAny((...args) => received.aldo.push(JSON.stringify(args)));
    bruno.client.onAny((...args) => received.bruno.push(JSON.stringify(args)));
    host.onAny((...args) => received.host.push(JSON.stringify(args)));

    const word = hiddenWord(bruno.client.state!);
    await raw(anna.client, 'player:guess', { index: 0, text: 'zzzprova' });
    await vi.waitFor(() => expect(bruno.client.state?.game).toMatchObject({ teamWrong: { a: 1, b: 0 } }));
    await vi.waitFor(() => expect(received.aldo.join()).toContain('zzzprova'));
    expect(received.aldo.join()).toContain(`"prefix":"${word.slice(0, 2).toUpperCase()}"`);
    for (const other of [received.bruno, received.host]) {
      expect(other.join()).not.toContain('zzzprova');
      expect(other.join()).not.toContain('player:own');
      expect(other.join()).toContain(`"prefix":"${word[0].toUpperCase()}"`);
    }

    await raw(aldo.client, 'player:guess', { index: 0, text: word });
    await waitForStep(bruno.client, 'reveal');
    expect(bruno.client.state!.game!.teams).toMatchObject([{ teamId: 'a' }, { teamId: 'b', score: 0 }]);
  });
});

describe('tournament', () => {
  it('survives a server restart, with the same room, players and points', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'telequiz-'));
    const path = join(dir, 'tournament.json');
    await server.io.close();
    await startServer(new SavedRoom(path));

    const { client: host } = await connectHost();
    const anna = await connectPlayer('Anna');
    const bruno = await connectPlayer('Bruno');
    await host.emitWithAck('host:setFormat', { format: 'torneo' });
    await host.emitWithAck('host:startGame');
    for (let index = 0; index < 5; index++) {
      await vi.waitFor(() => expect(anna.client.state?.game).toMatchObject({ step: 'question', index }));
      const choice = correctChoice(anna.client.state!);
      await anna.client.emitWithAck('player:answer', { index, choice });
      await host.emitWithAck('host:skipTimer');
      await host.emitWithAck('host:next');
    }
    await host.emitWithAck('host:next');
    await host.emitWithAck('host:next');
    await waitForStep(anna.client, 'word');
    const { code } = server.room;
    const { standings } = anna.client.state!.tournament!;
    await server.io.close();

    await startServer(new SavedRoom(path));
    expect(server.room.code).toBe(code);
    const back = await connectHost();
    expect(back.joined).toMatchObject({ room: { game: null, tournament: { step: 'standings', played: 1 } } });
    const { resumed } = await resume(anna.playerToken);
    expect(resumed).toMatchObject({ ok: true, playerId: anna.playerId, room: { tournament: { standings } } });
    expect((await resume(bruno.playerToken)).resumed.ok).toBe(true);
    expect(await back.client.emitWithAck('host:next')).toEqual({ ok: true });

    await back.client.emitWithAck('host:backToLobby');
    expect(new SavedRoom(path).load()).toBeNull();
    rmSync(dir, { recursive: true });
  });

  it('never sends tokens or the tie-break figures', async () => {
    const { client: host } = await connectHost();
    const anna = await connectPlayer('Anna');
    await host.emitWithAck('host:setFormat', { format: 'torneo' });
    await host.emitWithAck('host:startGame');
    await waitForStep(host, 'question');
    const payload = JSON.stringify(host.state);
    expect(payload).not.toContain(anna.playerToken);
    expect(payload).not.toContain('closeness');
  });
});

describe('auto mode', () => {
  it('can be switched on and off in the middle of a match', async () => {
    const { client: host } = await connectHost();
    const anna = await connectPlayer('Anna');
    await host.emitWithAck('host:setMatchLength', { length: 5 });
    await host.emitWithAck('host:startGame');
    await host.emitWithAck('host:setAuto', { isAuto: true });
    await vi.waitFor(() => expect(host.state).toMatchObject({ isAuto: true, autoNext: null }));
    await anna.client.emitWithAck('player:answer', { index: 0, choice: 0 });
    await waitForStep(host, 'reveal');
    // The timings themselves are covered with fake timers in auto.test.ts.
    await host.emitWithAck('host:setAuto', { isAuto: false });
    await vi.waitFor(() => expect(host.state).toMatchObject({ isAuto: false, autoNext: null }));
  });
});

describe('telio', () => {
  it('holds the game while the TV speaks, and only the TV can end that', async () => {
    const { client: host } = await connectHost();
    const anna = await connectPlayer('Anna');
    expect(await host.emitWithAck('host:setPresenter', { isOn: true })).toEqual({ ok: true });
    await host.emitWithAck('host:startGame');
    await vi.waitFor(() => expect(anna.client.state).toMatchObject({ phase: 'playing', game: null, intro: { kind: 'opening' } }));
    const { id } = host.state!.intro!;
    expect(await raw(anna.client, 'host:endIntro', { id, isSkipped: true })).toMatchObject({ ok: false });
    expect(await raw(host, 'host:endIntro', { id })).toMatchObject({ ok: false });
    expect(await host.emitWithAck('host:endIntro', { id, isSkipped: true })).toEqual({ ok: true });
    await waitForStep(anna.client, 'question');
  });

  it('starts the game when the speaking TV goes away', async () => {
    const { client: host } = await connectHost();
    const anna = await connectPlayer('Anna');
    await host.emitWithAck('host:setPresenter', { isOn: true });
    await host.emitWithAck('host:startGame');
    await vi.waitFor(() => expect(anna.client.state!.intro).not.toBeNull());
    host.disconnect();
    await waitForStep(anna.client, 'question');
  });

  it('tells every device which build the server has', async () => {
    await server.io.close();
    await startServer(undefined, 'abc123');
    const client: Client = io(url, { transports: ['websocket'], forceNew: true, reconnection: false });
    clients.push(client);
    expect(await new Promise((resolve) => client.on('server:version', resolve))).toBe('abc123');
  });
});

describe('bank details', () => {
  it('never reach a device, in any step of any game', async () => {
    const { client: host } = await connectHost();
    const anna = await connectPlayer('Anna');
    const received: string[] = [];
    for (const client of [host, anna.client]) client.onAny((...args) => received.push(JSON.stringify(args)));
    await host.emitWithAck('host:setFormat', { format: 'torneo' });
    await host.emitWithAck('host:startGame');
    while (host.state?.tournament?.step !== 'finished') {
      await host.emitWithAck('host:skipTimer');
      await host.emitWithAck('host:next');
      await host.emitWithAck('host:next');
    }
    for (const step of ['question', 'word', 'reveal', 'finished']) expect(received.join()).toContain(`"step":"${step}"`);
    expect(received.join()).not.toMatch(/"(source|reviewed|asOf|difficulty|accept)"/);
    const ids = [...quiz, ...catena].map(({ id }) => `"${id}"`);
    expect(ids.filter((id) => received.join().includes(`"id":${id}`))).toEqual([]);
  });
});

describe('malformed messages', () => {
  it.each([
    ['a missing payload', 'player:join'],
    ['a null payload', 'player:answer', null],
    ['a null team', 'player:chooseTeam', null],
    ['a team of the wrong type', 'player:chooseTeam', { teamId: {} }],
    ['a mode of the wrong type', 'host:setMode', { mode: [] }],
    ['a text payload', 'player:resume', 'token'],
    ['an extra argument', 'player:join', {}, {}],
    ['an unexpected payload', 'player:leave', {}],
    ['a numeric event', 5],
    ['an object that breaks text conversion', 'player:join', { code: { toString: 1 }, nickname: 'Marco' }],
    ['fields of the wrong type', 'player:answer', { index: {}, choice: [] }],
    ['a guess that is not text', 'player:guess', { index: 0, text: { length: 3 } }],
    ['an empty object', 'player:resume', {}],
  ])('%s is refused without stopping the server', async (_name, event, ...args) => {
    const client = await connect();
    expect(await raw(client, event, ...args)).toMatchObject({ ok: false });
    expect(await raw(client, 'host:join')).toMatchObject({ ok: true });
  });

  it('refuses bad host payloads', async () => {
    const { client } = await connectHost();
    for (const event of ['host:selectGame', 'host:setMode', 'host:setFormat', 'host:setLineup', 'host:setAuto', 'host:flag', 'host:setMatchLength', 'host:removePlayer']) {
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
