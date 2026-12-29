import { GUESS_MAX, type ClientToServerEvents, type Result, type ServerToClientEvents } from '@telequiz/shared';
import type { FlaggedItems } from './flagged-items';
import type { PlayedItems } from './played-items';
import { Room } from './room';
import type { LobbySnapshot, RoomStore } from './room-store';

// A connected device, whatever carries its messages.
export interface Peer {
  readonly id: string;
  send<E extends keyof ServerToClientEvents>(event: E, ...args: Parameters<ServerToClientEvents[E]>): void;
  close(): void;
}

// For a host that lives in a web page: a page reload loses the game in progress, not the players.
export interface LobbyKeeper {
  saved: LobbySnapshot | null;
  save(snapshot: LobbySnapshot): void;
}

type Handlers = { [E in keyof ClientToServerEvents]: (peer: Peer, ...args: Parameters<ClientToServerEvents[E]>) => void };

const PAYLOAD_EVENTS = new Set([
  'host:selectGame',
  'host:setMode',
  'host:setFormat',
  'host:setLineup',
  'host:setAuto',
  'host:flag',
  'host:setSettings',
  'host:setMatchLength',
  'host:removePlayer',
  'host:setPresenter',
  'host:endIntro',
  'host:endReading',
  'player:join',
  'player:resume',
  'player:chooseTeam',
  'player:answer',
  'player:guess',
  'player:call',
  'player:stop',
]);

// Any device on the Wi-Fi can send anything, and an exception in a handler would stop the server.
function isWellFormed(event: unknown, args: unknown[]): event is string {
  if (typeof event !== 'string') return false;
  if (!PAYLOAD_EVENTS.has(event)) return args.length === 1;
  return args.length === 2 && typeof args[0] === 'object' && args[0] !== null;
}

const asText = (value: unknown) => (typeof value === 'string' ? value : '');

const result = (ok: boolean): Result => (ok ? { ok } : { ok, error: 'NOT_ALLOWED' });

// The room as devices see it: checks what they send, answers, and tells everyone what changed.
export function createRoomServer(
  getJoinUrl: (code: string) => string | null,
  savedRoom?: RoomStore,
  history?: PlayedItems,
  blacklist?: FlaggedItems,
  build: string | null = null,
  lobby?: LobbyKeeper,
) {
  const hosts = new Set<string>();
  // Who receives the state of the room.
  const members = new Map<string, Peer>();
  // The order in which the devices connected.
  const arrivals = new WeakMap<Peer, number>();
  let arrived = 0;
  const room: Room = new Room(() => broadcast(), savedRoom?.load(), history, blacklist, lobby?.saved);
  // Every change ends here, so this is also where it gets saved.
  const broadcast = () => {
    room.refreshAuto();
    savedRoom?.save(room.toSnapshot());
    lobby?.save(room.toLobbySnapshot());
    const state = room.toState();
    for (const peer of members.values()) peer.send('room:state', state);
  };
  const sendOwn = (moves: ReturnType<Room['ownMoves']>) => {
    for (const { socketId, own } of moves) members.get(socketId)?.send('player:own', own);
  };

  const handlers: Handlers = {
    'host:join'(peer, ack) {
      hosts.add(peer.id);
      members.set(peer.id, peer);
      ack({ ok: true, room: room.toState(), joinUrl: getJoinUrl(room.code) });
    },

    'host:selectGame'(_, payload, ack) {
      ack(result(room.selectGame(payload.gameId)));
      broadcast();
    },

    'host:setMode'(_, payload, ack) {
      ack(result(room.setMode(payload.mode)));
      broadcast();
    },

    'host:setFormat'(_, payload, ack) {
      ack(result(room.setFormat(payload.format)));
      broadcast();
    },

    'host:setLineup'(_, payload, ack) {
      ack(result(room.setLineup(payload.lineup)));
      broadcast();
    },

    'host:setAuto'(_, payload, ack) {
      ack(result(room.setAuto(payload.isAuto)));
      broadcast();
    },

    'host:flag'(_, payload, ack) {
      ack(result(room.flag(payload.index, payload.isWrong)));
      broadcast();
    },

    'host:setSettings'(_, payload, ack) {
      ack(result(room.setSettings(payload)));
      broadcast();
    },

    'host:setMatchLength'(_, payload, ack) {
      ack(result(room.setMatchLength(payload.length)));
      broadcast();
    },

    'host:startGame'(_, ack) {
      ack(result(room.startGame()));
      broadcast();
    },

    'host:skipTimer'(_, ack) {
      ack(result(room.skipTimer()));
      broadcast();
    },

    'host:hint'(_, ack) {
      ack(result(room.hint()));
      sendOwn(room.ownMoves());
      broadcast();
    },

    'host:next'(_, ack) {
      ack(result(room.next()));
      broadcast();
    },

    'host:playAgain'(_, ack) {
      ack(result(room.playAgain()));
      broadcast();
    },

    'host:backToLobby'(_, ack) {
      room.backToLobby();
      ack(result(true));
      broadcast();
    },

    'host:removePlayer'(_, payload, ack) {
      const removed = room.remove(payload.playerId);
      if (removed?.socketId) {
        members.get(removed.socketId)?.send('player:removed');
        members.delete(removed.socketId);
      }
      ack(result(removed !== undefined));
      broadcast();
    },

    'host:setPresenter'(peer, payload, ack) {
      ack(result(room.setPresenter(peer.id, payload.isOn)));
      broadcast();
    },

    'host:extendAuto'(_, ack) {
      ack(result(room.extendAuto()));
      broadcast();
    },

    'host:endIntro'(_, payload, ack) {
      ack(result(room.endIntro(payload.id, payload.isSkipped)));
      broadcast();
    },

    'host:endReading'(_, payload, ack) {
      ack(result(room.endReading(payload.index)));
      broadcast();
    },

    'player:join'(peer, payload, ack) {
      const joined = room.join(asText(payload.code), asText(payload.nickname), peer.id);
      if (!joined.ok) return ack(joined);
      const { token, id } = joined.player;
      members.set(peer.id, peer);
      ack({ ok: true, playerToken: token, playerId: id, own: room.ownMove(id), room: room.toState() });
      broadcast();
    },

    'player:resume'(peer, payload, ack) {
      // On a slow line this can arrive after the phone gave the connection up, and came back on a new one: that one keeps the seat.
      const seated = members.get(room.socketOf(payload.playerToken) ?? '');
      if (seated && arrivals.get(peer)! < arrivals.get(seated)!) return peer.close();
      const resumed = room.resume(payload.playerToken, peer.id);
      if (!resumed) return ack({ ok: false, error: 'INVALID_TOKEN' });
      const { player, previousSocketId } = resumed;
      if (previousSocketId && previousSocketId !== peer.id) members.get(previousSocketId)?.close();
      members.set(peer.id, peer);
      ack({ ok: true, playerId: player.id, own: room.ownMove(player.id), room: room.toState() });
      broadcast();
    },

    'player:chooseTeam'(peer, payload, ack) {
      ack(result(room.chooseTeam(peer.id, payload.teamId)));
      broadcast();
    },

    'player:answer'(peer, payload, ack) {
      const choice = room.answer(peer.id, payload.index, payload.choice, payload.matchId);
      ack(choice === null ? { ok: false, error: 'NOT_ALLOWED' } : { ok: true, choice });
      broadcast();
    },

    'player:guess'(peer, payload, ack) {
      const text = asText(payload.text).slice(0, GUESS_MAX);
      const guess = room.guess(peer.id, payload.index, text, payload.matchId);
      if (typeof guess === 'string') return ack({ ok: false, error: guess });
      ack({ ok: true, ...guess });
      if (guess.outcome === 'repeated') return;
      sendOwn(room.teamMoves(peer.id));
      broadcast();
    },

    'player:call'(peer, payload, ack) {
      const own = room.call(peer.id, payload.index, asText(payload.letter), payload.matchId);
      ack(own ? { ok: true, own } : { ok: false, error: 'NOT_ALLOWED' });
      broadcast();
    },

    'player:stop'(peer, payload, ack) {
      ack(result(room.stopBoard(peer.id, payload.index, payload.matchId)));
      broadcast();
    },

    'player:leave'(peer, ack) {
      room.removeBySocket(peer.id);
      members.delete(peer.id);
      ack(result(true));
      broadcast();
    },
  };

  return {
    room,

    open(peer: Peer) {
      arrivals.set(peer, ++arrived);
      peer.send('server:version', build);
    },

    // The last argument is the acknowledgement. Without one, the message is ignored.
    receive(peer: Peer, event: unknown, args: unknown[]) {
      const ack = args.at(-1);
      if (typeof ack !== 'function') return;
      if (!isWellFormed(event, args)) return ack(result(false));
      if (event.startsWith('host:') && event !== 'host:join' && !hosts.has(peer.id)) return ack(result(false));
      if (Object.hasOwn(handlers, event)) (handlers[event as keyof Handlers] as (peer: Peer, ...args: unknown[]) => void)(peer, ...args);
    },

    closed(peer: Peer) {
      members.delete(peer.id);
      const hasLeft = hosts.delete(peer.id) ? room.setPresenter(peer.id, false) : room.markOffline(peer.id);
      if (hasLeft) broadcast();
    },
  };
}
