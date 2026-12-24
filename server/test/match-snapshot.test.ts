import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { QuizState } from '@telequiz/shared';
import bank from '../src/bank/quiz.json';
import { Room } from '../src/room';

beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => void vi.useRealTimers());

const quizOf = (room: Room) => room.toState().game as QuizState & Record<string, any>;

function start(names = ['Anna', 'Bruno'], prepare: (room: Room) => void = () => {}) {
  const room = new Room(() => {});
  const tokens = names.map((name, i) => {
    const joined = room.join(room.code, name, `s${i}`);
    if (!joined.ok) throw new Error(joined.error);
    return joined.player.token;
  });
  room.setMatchLength(5);
  prepare(room);
  room.startGame();
  return { room, tokens };
}

// The page closes, stays closed for a while, and opens again.
function reopen(room: Room, tokens: string[], awayMs = 0) {
  const text = JSON.stringify(room.toMatchSnapshot());
  const stoppedAt = Date.now();
  room.backToLobby();
  vi.setSystemTime(stoppedAt + awayMs);
  const next = new Room(() => {}, null, undefined, undefined, { saved: JSON.parse(text), stoppedAt });
  tokens.forEach((token, i) => expect(next.resume(token, `n${i}`)).not.toBeNull());
  return next;
}

function rightChoice(room: Room) {
  const { text, options } = quizOf(room).question;
  const question = bank.find((q) => q.text === text)!;
  return options.indexOf(question.options[question.correctIndex]);
}

test('a question resumes with its answers and the seconds that were left', () => {
  const { room, tokens } = start();
  vi.advanceTimersByTime(7_000);
  room.answer('s0', 0, rightChoice(room));
  const before = quizOf(room);

  const next = reopen(room, tokens, 120_000);
  const after = quizOf(next);
  expect(after.question).toEqual(before.question);
  expect(after.answeredIds).toEqual(before.answeredIds);
  expect(after.endsAt - after.serverNow).toBe(13_000);
  // The first answer still counts.
  expect(next.answer('n0', 0, (rightChoice(next) + 1) % 4)).toBe(rightChoice(next));

  vi.advanceTimersByTime(12_999);
  expect(quizOf(next).step).toBe('question');
  vi.advanceTimersByTime(1);
  expect(quizOf(next).step).toBe('reveal');
});

test('the speed bonus does not change because of the pause', () => {
  const steady = start();
  vi.advanceTimersByTime(5_000);
  steady.room.answer('s0', 0, rightChoice(steady.room));
  steady.room.skipTimer();
  const expected = quizOf(steady.room).standings[0].score;

  const paused = start();
  vi.advanceTimersByTime(5_000);
  const next = reopen(paused.room, paused.tokens, 60_000);
  next.answer('n0', 0, rightChoice(next));
  next.skipTimer();
  expect(quizOf(next).standings[0].score).toBe(expected);
});

test('the reveal, the standings and the podium resume too, with the same scores', () => {
  let { room, tokens } = start();
  room.answer('s0', 0, rightChoice(room));
  room.skipTimer();
  const { results, standings } = quizOf(room);
  room = reopen(room, tokens, 30_000);
  expect(quizOf(room)).toMatchObject({ step: 'reveal', results, standings });

  vi.advanceTimersByTime(12_000);
  expect(quizOf(room).step).toBe('leaderboard');
  room = reopen(room, tokens, 30_000);
  expect(quizOf(room)).toMatchObject({ step: 'leaderboard', standings });

  for (let i = 1; i < 5; i++) {
    expect(room.next()).toBe(true);
    expect(quizOf(room)).toMatchObject({ step: 'question', index: i });
    room.skipTimer();
  }
  room.next();
  expect(quizOf(room).step).toBe('finished');
  room = reopen(room, tokens, 30_000);
  expect(quizOf(room)).toMatchObject({ step: 'finished', standings });
  expect(room.playAgain()).toBe(true);
});

test('the lobby and a tournament come back, with the match in progress', () => {
  const lobby = new Room(() => {});
  const joined = lobby.join(lobby.code, 'Anna', 's0');
  lobby.setAuto(true);
  lobby.setMatchLength(15);
  const back = reopen(lobby, joined.ok ? [joined.player.token] : []);
  expect(back.toState()).toMatchObject({ code: lobby.code, phase: 'lobby', isAuto: true, matchLength: { quiz: 15 } });

  const { room, tokens } = start(['Anna', 'Bruno'], (r) => void (r.setFormat('torneo'), r.setMode('squadre')));
  room.answer('s0', 0, rightChoice(room));
  const { tournament, players, game } = room.toState();
  const next = reopen(room, tokens, 5_000).toState();
  expect(next.tournament).toEqual(tournament);
  expect(next.players).toEqual(players);
  expect(next.game).toMatchObject({ step: 'question', answeredIds: (game as any).answeredIds, teams: (game as any).teams });
});

test('a match of another game ends, and keeps the players', () => {
  const { room, tokens } = start(['Anna', 'Bruno'], (r) => void r.selectGame('catena'));
  const next = reopen(room, tokens).toState();
  expect(next).toMatchObject({ phase: 'lobby', selectedGame: 'catena' });
  expect(next.players.map((p) => p.nickname)).toEqual(['Anna', 'Bruno']);
});

test('in a tournament that game starts again, and the standings stay', () => {
  const lineup = [{ gameId: 'catena', length: 5 }, { gameId: 'quiz', length: 5 }];
  const { room, tokens } = start(['Anna', 'Bruno'], (r) => void (r.setFormat('torneo'), r.setLineup(lineup)));
  expect(room.toState().game?.kind).toBe('catena');
  const next = reopen(room, tokens);
  expect(next.toState()).toMatchObject({ phase: 'playing', game: null, tournament: { lineup } });
  expect(next.next()).toBe(true);
  expect(next.toState().game).toMatchObject({ kind: 'catena', index: 0 });
});
