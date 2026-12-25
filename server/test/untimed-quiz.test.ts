import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MATCH_LENGTHS, UNTIMED_QUIZ_LENGTH, type GameMode, type QuizState, type TeamId } from '@telequiz/shared';
import { Room } from '../src/room';
import { correctChoice, quizAt, wrongChoice } from './helpers';

// These tests count on the usual reveal, which a curiosity makes longer.
vi.mock('../src/bank/quiz.json', async (load) => {
  const { default: bank } = await load<{ default: { curiosita?: string }[] }>();
  return { default: bank.map(({ curiosita: _, ...question }) => question) };
});

const HOUR = 60 * 60 * 1000;

let room: Room;

beforeEach(() => {
  vi.useFakeTimers();
  room = new Room(() => {});
});

afterEach(() => vi.useRealTimers());

// Each player's socket id is their nickname.
function start(players: Record<string, TeamId | null>, length = UNTIMED_QUIZ_LENGTH) {
  const mode: GameMode = Object.values(players).some(Boolean) ? 'squadre' : 'solo';
  room.setMode(mode);
  const joined = Object.entries(players).map(([nickname, teamId]) => {
    const result = room.join(room.code, nickname, nickname);
    if (!result.ok) throw new Error(result.error);
    if (teamId) room.chooseTeam(nickname, teamId);
    return { ...result.player };
  });
  expect(room.setMatchLength(length)).toBe(true);
  expect(room.startGame()).toBe(true);
  return joined;
}

const SOLO = { Anna: null, Bruno: null };
const state = () => room.toState();
const step = () => state().game!.step;
const answer = (nickname: string, isRight: boolean) =>
  room.answer(nickname, (state().game as QuizState).index, (isRight ? correctChoice : wrongChoice)(state()));
const scoreOf = (nickname: string) => state().game!.standings.find((s) => s.nickname === nickname)!.score;
const team = (id: TeamId) => state().game!.teams!.find((t) => t.teamId === id)!;

describe('the quiz of 20 questions', () => {
  it('gives one point to every right answer, however late, and nothing to the others', () => {
    start({ ...SOLO, Carla: null, Dino: null });
    answer('Anna', true);
    vi.advanceTimersByTime(HOUR);
    answer('Bruno', true);
    answer('Carla', false);
    room.skipTimer();
    expect(quizAt(state(), 'reveal').results.map((r) => r.points)).toEqual([1, 1, 0, 0]);
    expect(state().game!.standings.map((s) => [s.score, s.rank])).toEqual([[1, 1], [1, 1], [0, 3], [0, 3]]);
  });

  it('has no deadline, and tells the screens so', () => {
    start(SOLO);
    expect(quizAt(state(), 'question')).toMatchObject({ isTimed: false, endsAt: null, durationMs: null });
    vi.advanceTimersByTime(HOUR);
    expect(step()).toBe('question');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('closes a question when everyone present has answered', () => {
    start(SOLO);
    answer('Anna', true);
    expect(step()).toBe('question');
    answer('Bruno', false);
    expect(step()).toBe('reveal');
  });

  it('lets the host close a question, also when nobody has answered', () => {
    start(SOLO);
    expect(room.skipTimer()).toBe(true);
    expect(quizAt(state(), 'reveal').results.map((r) => [r.choice, r.points])).toEqual([[null, 0], [null, 0]]);
  });

  it('keeps the usual time for the other screens, and no old timer reaches the next question', () => {
    start(SOLO);
    room.skipTimer();
    vi.advanceTimersByTime(6_000);
    expect(step()).toBe('leaderboard');
    room.next();
    room.skipTimer();
    room.next();
    vi.advanceTimersByTime(HOUR);
    expect(state().game).toMatchObject({ step: 'question', index: 2 });
  });

  it('goes on to the podium, where the most right answers win and equal ones share the place', () => {
    start({ ...SOLO, Carla: null });
    for (let i = 0; i < UNTIMED_QUIZ_LENGTH; i++) {
      expect(state().game).toMatchObject({ step: 'question', index: i, total: 20 });
      answer('Carla', i < 5);
      vi.advanceTimersByTime(i * 1_000);
      answer('Anna', i % 2 === 0);
      answer('Bruno', i % 2 === 1);
      room.next();
    }
    expect(step()).toBe('finished');
    expect(state().game!.standings.map(({ nickname, score, rank }) => [nickname, score, rank])).toEqual([['Anna', 10, 1], ['Bruno', 10, 1], ['Carla', 5, 3]]);
  });
});

describe('phones that drop, without a time limit', () => {
  it('never lose an answer already given, and do not hold the question', () => {
    start({ ...SOLO, Carla: null });
    answer('Anna', true);
    room.markOffline('Anna');
    room.markOffline('Carla');
    vi.advanceTimersByTime(HOUR);
    expect(step()).toBe('question');
    answer('Bruno', false);
    expect(step()).toBe('reveal');
    expect([scoreOf('Anna'), scoreOf('Bruno'), scoreOf('Carla')]).toEqual([1, 0, 0]);
  });

  it('can still answer when they come back after a long time', () => {
    const [anna] = start(SOLO);
    room.markOffline('Anna');
    room.markOffline('Bruno');
    vi.advanceTimersByTime(HOUR);
    expect(step()).toBe('question');
    room.resume(anna.token, 'Anna');
    vi.advanceTimersByTime(HOUR);
    expect(step()).toBe('question');
    answer('Anna', true);
    expect(step()).toBe('reveal');
  });

  it('close the question if only those who had answered come back, after waiting for the others', () => {
    const [anna, bruno] = start(SOLO);
    const dropAll = () => {
      room.markOffline('Anna');
      room.markOffline('Bruno');
      vi.advanceTimersByTime(10_000);
    };
    answer('Anna', true);
    dropAll();
    room.resume(anna.token, 'Anna');
    vi.advanceTimersByTime(2_000);
    room.resume(bruno.token, 'Bruno');
    vi.advanceTimersByTime(HOUR);
    expect(step()).toBe('question');

    dropAll();
    room.resume(anna.token, 'Anna');
    vi.advanceTimersByTime(3_100);
    expect(step()).toBe('reveal');
    expect(scoreOf('Anna')).toBe(1);
  });
});

describe('teams, without a time limit', () => {
  it('score the average of fixed points, so more players give no advantage', () => {
    start({ Anna: 'a', Bruno: 'b', Bea: 'b', Berto: 'b' });
    for (const nickname of ['Anna', 'Bruno', 'Bea', 'Berto']) answer(nickname, true);
    expect([team('a').gained, team('b').gained]).toEqual([1, 1]);
    room.next();
    answer('Anna', true);
    for (const nickname of ['Bruno', 'Bea', 'Berto']) answer(nickname, false);
    expect([team('a').score, team('b').score]).toEqual([2, 1]);
    expect([team('a').rank, team('b').rank]).toEqual([1, 2]);
  });
});

describe('the other quizzes', () => {
  it.each(MATCH_LENGTHS.quiz)('keep the time limit and the speed points with %i questions', (length) => {
    start(SOLO, length);
    expect(quizAt(state(), 'question')).toMatchObject({ isTimed: true, durationMs: 20_000 });
    answer('Anna', true);
    vi.advanceTimersByTime(19_999);
    expect(step()).toBe('question');
    vi.advanceTimersByTime(1);
    expect(step()).toBe('reveal');
    expect(scoreOf('Anna')).toBe(1500);
  });

  it('cannot be 20 questions long in a tournament', () => {
    expect(room.setLineup([{ gameId: 'quiz', length: UNTIMED_QUIZ_LENGTH }, { gameId: 'catena', length: 5 }])).toBe(false);
    room.selectGame('catena');
    expect(room.setMatchLength(UNTIMED_QUIZ_LENGTH)).toBe(false);
  });
});
