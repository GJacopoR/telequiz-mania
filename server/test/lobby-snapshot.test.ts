import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@telequiz/shared';
import { Room } from '../src/room';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function open(prepare: (room: Room) => void = () => {}) {
  const room = new Room(() => {});
  const tokens = ['Anna', 'Bruno'].map((name, i) => {
    const joined = room.join(room.code, name, `s${i}`);
    if (!joined.ok) throw new Error(joined.error);
    return joined.player.token;
  });
  prepare(room);
  return { room, tokens };
}

// The host's page closes and opens again, and the phones come back with their tokens.
function reopen(room: Room, tokens: string[]) {
  const next = new Room(() => {}, null, undefined, undefined, JSON.parse(JSON.stringify(room.toLobbySnapshot())));
  tokens.forEach((token, i) => expect(next.resume(token, `n${i}`)).not.toBeNull());
  return next;
}

test('the lobby comes back, with its players, teams and settings', () => {
  const { room, tokens } = open((r) => {
    r.setMode('squadre');
    r.setAuto(true);
    r.setSettings({ isRace: true, waitsForVoice: true });
    r.selectGame('filo');
    r.setMatchLength(8);
  });
  const next = reopen(room, tokens);
  expect(next.toState()).toEqual(room.toState());
  // Also what does not show: which games Telio has already explained.
  expect(next.toLobbySnapshot()).toEqual(room.toLobbySnapshot());
});

test.each([undefined, null, { isRace: 'yes' }])('a lobby saved before the settings, or with wrong ones, gets the usual ones: %j', (settings) => {
  const { room } = open();
  const saved = JSON.parse(JSON.stringify({ ...room.toLobbySnapshot(), settings }));
  const next = new Room(() => {}, null, undefined, undefined, saved);
  expect(next.toState()).toMatchObject({ settings: DEFAULT_SETTINGS, players: [{ nickname: 'Anna' }, { nickname: 'Bruno' }] });
});

test('Telio does not introduce himself twice in an evening', () => {
  const { room, tokens } = open((r) => void r.setPresenter('tv', true));
  room.startGame();
  expect(room.toState().intro).toMatchObject({ kind: 'opening', isFirst: true, isKnown: false });
  const next = reopen(room, tokens);
  next.setPresenter('tv', true);
  next.startGame();
  expect(next.toState().intro).toMatchObject({ kind: 'opening', isFirst: false, isKnown: true });
});

test.each(['quiz', 'catena', 'filo', 'lettere'] as const)('a match of %s does not come back, and the next one starts from zero', (gameId) => {
  const { room, tokens } = open((r) => void r.selectGame(gameId));
  room.startGame();
  if (gameId === 'quiz') for (let choice = 0; choice < 2; choice++) room.answer(`s${choice}`, 0, choice);
  room.skipTimer();
  // Whoever has left the match has no place in the next one.
  room.removeBySocket('s1');

  const next = reopen(room, tokens.slice(0, 1));
  expect(next.toState()).toMatchObject({ code: room.code, phase: 'lobby', game: null, selectedGame: gameId, players: [{ nickname: 'Anna' }] });
  expect(next.startGame()).toBe(true);
  expect(next.toState().game).toMatchObject({ kind: gameId, index: 0, standings: [{ nickname: 'Anna', score: 0 }] });
});

test('a tournament keeps the games that are over, and the one in progress starts again', () => {
  const lineup = [{ gameId: 'quiz', length: 5 }, { gameId: 'catena', length: 5 }];
  const { room, tokens } = open((r) => void (r.setFormat('torneo'), r.setLineup(lineup)));
  room.startGame();
  for (let i = 0; i < 5; i++) {
    for (let choice = 0; choice < 2; choice++) room.answer(`s${choice}`, i, choice);
    room.skipTimer();
    room.next();
  }
  room.next();
  const { tournament } = room.toState();
  room.next();
  expect(room.toState().game?.kind).toBe('catena');

  const next = reopen(room, tokens);
  expect(next.toState()).toMatchObject({ phase: 'playing', game: null, tournament: { standings: tournament!.standings } });
  expect(next.next()).toBe(true);
  expect(next.toState().game).toMatchObject({ kind: 'catena', index: 0 });
});
