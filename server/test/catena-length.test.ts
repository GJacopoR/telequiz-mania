import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => vi.doUnmock('../src/bank/catena.json'));

const IDS = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;

// Plays the same script with the given hidden word and records every message each device receives.
async function transcriptFor(hidden: string) {
  vi.resetModules();
  const chain = {
    words: ['Prima', hidden, 'Dopo'],
    links: [{ type: 'frase', text: 'a' }, { type: 'frase', text: 'b' }],
    accept: [],
  };
  vi.doMock('../src/bank/catena.json', () => ({ default: Array.from({ length: 5 }, (_, i) => ({ ...chain, id: `${i}` })) }));
  const { attachSocketServer } = await import('../src/socket');
  const httpServer = createServer();
  const server = attachSocketServer(httpServer, () => null);
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  const received: Record<string, unknown[]> = {};

  const connect = async (name: string) => {
    const socket: Socket = io(`http://localhost:${(httpServer.address() as AddressInfo).port}`, { transports: ['websocket'], forceNew: true });
    received[name] = [];
    socket.onAny((event, ...args) => received[name].push([event, args]));
    await new Promise<void>((resolve) => socket.on('connect', resolve));
    const send = async (event: string, ...args: unknown[]) => {
      const reply = await socket.timeout(1000).emitWithAck(event, ...args);
      // Lets the broadcasts of this step arrive before the next one.
      await new Promise((resolve) => setTimeout(resolve, 30));
      received[name].push(['reply', event, reply]);
      return reply;
    };
    return { socket, send };
  };

  const host = await connect('host');
  const anna = await connect('anna');
  const bruno = await connect('bruno');
  await host.send('host:join');
  const { playerToken } = await anna.send('player:join', { code: server.room.code, nickname: 'Anna' });
  await bruno.send('player:join', { code: server.room.code, nickname: 'Bruno' });
  await host.send('host:selectGame', { gameId: 'catena' });
  await host.send('host:setMatchLength', { length: 5 });
  await host.send('host:startGame');
  await anna.send('player:guess', { index: 0, text: 'uno' });
  await anna.send('player:guess', { index: 0, text: 'UNO' });
  await host.send('host:hint');
  await new Promise((resolve) => setTimeout(resolve, 500));
  await anna.send('player:guess', { index: 0, text: 'due' });
  anna.socket.disconnect();
  const again = await connect('anna again');
  await again.send('player:resume', { playerToken });

  for (const { socket } of [host, bruno, again]) socket.disconnect();
  const roomCode = server.room.code;
  server.room.backToLobby();
  await server.io.close();

  const ids: string[] = [];
  const text = JSON.stringify(received, (key, value) => (['endsAt', 'serverNow', 'matchId'].includes(key) ? 0 : value));
  return text.replaceAll(roomCode, 'CODE').replace(IDS, (id) => {
    if (!ids.includes(id)) ids.push(id);
    return `id${ids.indexOf(id)}`;
  });
}

it('sends identical messages for words that differ only in length and later letters', async () => {
  const short = await transcriptFor('Casale');
  const long = await transcriptFor('Casalinghe');
  expect(short).toContain('"prefix":"CASA"');
  expect(short).toContain('"outcome":"repeated"');
  expect(long).toBe(short);
});
