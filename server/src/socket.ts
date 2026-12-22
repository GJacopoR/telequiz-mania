import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { GUESS_MAX, type ClientToServerEvents, type Result, type ServerToClientEvents } from '@telequiz/shared';
import type { Blacklist } from './blacklist';
import type { History } from './history';
import { Room } from './room';
import type { SavedRoom } from './saved-room';

interface SocketData {
  isHost?: boolean;
}

const PAYLOAD_EVENTS = new Set([
  'host:selectGame',
  'host:setMode',
  'host:setFormat',
  'host:setLineup',
  'host:setAuto',
  'host:flag',
  'host:setMatchLength',
  'host:removePlayer',
  'host:setPresenter',
  'host:endIntro',
  'player:join',
  'player:resume',
  'player:chooseTeam',
  'player:answer',
  'player:guess',
]);

// Any device on the Wi-Fi can send anything, and an exception in a handler would stop the server.
function isWellFormed(event: unknown, args: unknown[]) {
  if (typeof event !== 'string') return false;
  if (!PAYLOAD_EVENTS.has(event)) return args.length === 1;
  return args.length === 2 && typeof args[0] === 'object' && args[0] !== null;
}

const asText = (value: unknown) => (typeof value === 'string' ? value : '');

const result = (ok: boolean): Result => (ok ? { ok } : { ok, error: 'NOT_ALLOWED' });

export function attachSocketServer(
  httpServer: HttpServer,
  getJoinUrl: (code: string) => string | null,
  savedRoom?: SavedRoom,
  history?: History,
  blacklist?: Blacklist,
  build: string | null = null,
) {
  const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(httpServer, {
    // Detects a phone in standby within ~18s.
    pingInterval: 10_000,
    pingTimeout: 8_000,
    // Leaves Vite's HMR WebSocket on the same port alone.
    destroyUpgrade: false,
  });
  const room: Room = new Room(() => broadcast(), savedRoom?.load(), history, blacklist);
  // Every change ends here, so this is also where it gets saved.
  const broadcast = () => {
    room.refreshAuto();
    savedRoom?.save(room.toSnapshot());
    io.to(room.code).emit('room:state', room.toState());
  };
  const sendOwn = (moves: ReturnType<Room['ownMoves']>) => {
    for (const { socketId, own } of moves) io.to(socketId).emit('player:own', own);
  };

  io.on('connection', (socket) => {
    socket.emit('server:version', build);
    socket.use(([event, ...args], next) => {
      const ack = args.at(-1);
      if (typeof ack !== 'function') return;
      if (!isWellFormed(event, args)) return ack(result(false));
      if (event.startsWith('host:') && event !== 'host:join' && !socket.data.isHost) return ack(result(false));
      next();
    });

    socket.on('host:join', (ack) => {
      socket.data.isHost = true;
      socket.join(room.code);
      ack({ ok: true, room: room.toState(), joinUrl: getJoinUrl(room.code) });
    });

    socket.on('host:selectGame', (payload, ack) => {
      ack(result(room.selectGame(payload.gameId)));
      broadcast();
    });

    socket.on('host:setMode', (payload, ack) => {
      ack(result(room.setMode(payload.mode)));
      broadcast();
    });

    socket.on('host:setFormat', (payload, ack) => {
      ack(result(room.setFormat(payload.format)));
      broadcast();
    });

    socket.on('host:setLineup', (payload, ack) => {
      ack(result(room.setLineup(payload.lineup)));
      broadcast();
    });

    socket.on('host:setAuto', (payload, ack) => {
      ack(result(room.setAuto(payload.isAuto)));
      broadcast();
    });

    socket.on('host:flag', (payload, ack) => {
      ack(result(room.flag(payload.index, payload.isWrong)));
      broadcast();
    });

    socket.on('host:setMatchLength', (payload, ack) => {
      ack(result(room.setMatchLength(payload.length)));
      broadcast();
    });

    socket.on('host:startGame', (ack) => {
      ack(result(room.startGame()));
      broadcast();
    });

    socket.on('host:skipTimer', (ack) => {
      ack(result(room.skipTimer()));
      broadcast();
    });

    socket.on('host:hint', (ack) => {
      ack(result(room.hint()));
      sendOwn(room.ownMoves());
      broadcast();
    });

    socket.on('host:next', (ack) => {
      ack(result(room.next()));
      broadcast();
    });

    socket.on('host:playAgain', (ack) => {
      ack(result(room.playAgain()));
      broadcast();
    });

    socket.on('host:backToLobby', (ack) => {
      room.backToLobby();
      ack(result(true));
      broadcast();
    });

    socket.on('host:removePlayer', (payload, ack) => {
      const removed = room.remove(payload.playerId);
      if (removed?.socketId) {
        io.to(removed.socketId).emit('player:removed');
        io.in(removed.socketId).socketsLeave(room.code);
      }
      ack(result(removed !== undefined));
      broadcast();
    });

    socket.on('host:setPresenter', (payload, ack) => {
      ack(result(room.setPresenter(socket.id, payload.isOn)));
      broadcast();
    });

    socket.on('host:extendAuto', (ack) => {
      ack(result(room.extendAuto()));
      broadcast();
    });

    socket.on('host:endIntro', (payload, ack) => {
      ack(result(room.endIntro(payload.id, payload.isSkipped)));
      broadcast();
    });

    socket.on('player:join', (payload, ack) => {
      const joined = room.join(asText(payload.code), asText(payload.nickname), socket.id);
      if (!joined.ok) return ack(joined);
      const { token, id } = joined.player;
      socket.join(room.code);
      ack({ ok: true, playerToken: token, playerId: id, own: room.ownMove(id), room: room.toState() });
      broadcast();
    });

    socket.on('player:resume', (payload, ack) => {
      const resumed = room.resume(payload.playerToken, socket.id);
      if (!resumed) return ack({ ok: false, error: 'INVALID_TOKEN' });
      const { player, previousSocketId } = resumed;
      if (previousSocketId && previousSocketId !== socket.id) io.in(previousSocketId).disconnectSockets(true);
      socket.join(room.code);
      ack({ ok: true, playerId: player.id, own: room.ownMove(player.id), room: room.toState() });
      broadcast();
    });

    socket.on('player:chooseTeam', (payload, ack) => {
      ack(result(room.chooseTeam(socket.id, payload.teamId)));
      broadcast();
    });

    socket.on('player:answer', (payload, ack) => {
      const choice = room.answer(socket.id, payload.index, payload.choice);
      ack(choice === null ? { ok: false, error: 'NOT_ALLOWED' } : { ok: true, choice });
      broadcast();
    });

    socket.on('player:guess', (payload, ack) => {
      const text = asText(payload.text).slice(0, GUESS_MAX);
      const guess = room.guess(socket.id, payload.index, text);
      if (typeof guess === 'string') return ack({ ok: false, error: guess });
      ack({ ok: true, ...guess });
      if (guess.outcome === 'repeated') return;
      sendOwn(room.teamMoves(socket.id));
      broadcast();
    });

    socket.on('player:leave', (ack) => {
      room.removeBySocket(socket.id);
      socket.leave(room.code);
      ack(result(true));
      broadcast();
    });

    socket.on('disconnect', () => {
      const hasLeft = socket.data.isHost ? room.setPresenter(socket.id, false) : room.markOffline(socket.id);
      if (hasLeft) broadcast();
    });
  });

  return { io, room };
}
