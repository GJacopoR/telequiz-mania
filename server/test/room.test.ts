import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuizState } from '@telequiz/shared';
import { Room } from '../src/room';
import { correctChoice, quizAt, wrongChoice } from './helpers';

// These tests count on the usual reveal, which a curiosity makes longer.
vi.mock('../src/bank/quiz.json', async (load) => {
  const { default: bank } = await load<{ default: { curiosita?: string }[] }>();
  return { default: bank.map(({ curiosita: _, ...question }) => question) };
});

let room: Room;

beforeEach(() => {
  vi.useFakeTimers();
  room = new Room(() => {});
});

afterEach(() => vi.useRealTimers());

// Each player's socket id is their nickname, to keep the tests readable.
function join(...nicknames: string[]) {
  return nicknames.map((nickname) => {
    const joined = room.join(room.code, nickname, nickname);
    if (!joined.ok) throw new Error(joined.error);
    return { ...joined.player };
  });
}

function start(length = 5) {
  room.setMatchLength(length);
  room.startGame();
}

const state = () => room.toState();
const step = () => state().game?.step;
const answer = (socketId: string, choice: number) => room.answer(socketId, (state().game as QuizState).index, choice);
const answerRight = (socketId: string) => answer(socketId, correctChoice(state()));
const answerWrong = (socketId: string) => answer(socketId, wrongChoice(state()));
const standing = (nickname: string) => state().game!.standings.find((s) => s.nickname === nickname)!;

describe('joining', () => {
  it('uses a four-letter code without vowels', () => {
    expect(room.code).toMatch(/^[BCDFGHJKLMNPQRSTVWXYZ]{4}$/);
  });

  it('accepts the code in lower case and tidies the nickname', () => {
    expect(room.join(room.code.toLowerCase(), '  Nonna \t  Pia ', 's1').ok).toBe(true);
    expect(state().players[0].nickname).toBe('Nonna Pia');
  });

  it.each(['', ' a ', 'x'.repeat(15)])('rejects the nickname "%s"', (nickname) => {
    expect(room.join(room.code, nickname, 's1')).toEqual({ ok: false, error: 'INVALID_NICKNAME' });
  });

  it('rejects a wrong code', () => {
    expect(room.join('AAAA', 'Marco', 's1')).toEqual({ ok: false, error: 'ROOM_NOT_FOUND' });
  });

  it('rejects a nickname in use, whatever its case', () => {
    join('Papà');
    expect(room.join(room.code, 'PAPÀ', 's2')).toEqual({ ok: false, error: 'NICKNAME_TAKEN' });
  });

  it('rejects a second player on the same socket', () => {
    join('Marco');
    expect(room.join(room.code, 'Luca', 'Marco')).toEqual({ ok: false, error: 'NOT_ALLOWED' });
  });

  it('never exposes tokens', () => {
    const [marco] = join('Marco');
    expect(JSON.stringify(state())).not.toContain(marco.token);
  });
});

describe('reconnecting', () => {
  it('resumes the same player with the token', () => {
    const [marco] = join('Marco');
    room.markOffline('Marco');
    expect(state().players[0].connected).toBe(false);
    expect(room.resume(marco.token, 'new-socket')?.player.id).toBe(marco.id);
    expect(state().players[0].connected).toBe(true);
  });

  it('ignores a late disconnect from a replaced socket', () => {
    const [marco] = join('Marco');
    room.resume(marco.token, 'new-socket');
    expect(room.markOffline('Marco')).toBe(false);
    expect(state().players[0].connected).toBe(true);
  });

  it('gives an offline nickname to a new device and locks out the old one', () => {
    const [old] = join('Marco');
    room.markOffline('Marco');
    const taken = room.join(room.code, 'marco', 'new-phone');
    expect(taken.ok && taken.player.id).toBe(old.id);
    expect(room.resume(old.token, 'old-phone')).toBeNull();
    expect(state().players).toHaveLength(1);
  });

  it('invalidates the token of a removed player', () => {
    const [marco] = join('Marco');
    room.remove(marco.id);
    expect(room.resume(marco.token, 'Marco')).toBeNull();
  });
});

describe('lobby', () => {
  it('starts with the quiz and 10 questions selected', () => {
    expect(state()).toMatchObject({ phase: 'lobby', selectedGame: 'quiz', matchLength: { quiz: 10, catena: 10 }, game: null });
  });

  it('refuses games that are not available and odd match lengths', () => {
    expect(room.selectGame('lettere')).toBe(false);
    expect(room.setMatchLength(7)).toBe(false);
  });

  it('needs at least one player to start', () => {
    expect(room.startGame()).toBe(false);
    join('Marco');
    expect(room.startGame()).toBe(true);
  });

  it('locks the settings during a match', () => {
    join('Marco');
    start();
    expect(room.setMatchLength(15)).toBe(false);
    expect(room.selectGame('quiz')).toBe(false);
    expect(room.startGame()).toBe(false);
  });
});

describe('answering', () => {
  it('awards 1500 points for an instant answer and 1000 at the last moment', () => {
    join('Anna', 'Bruno', 'Carla');
    start();
    answerRight('Anna');
    vi.advanceTimersByTime(10_000);
    answerRight('Bruno');
    vi.advanceTimersByTime(9_999);
    answerRight('Carla');
    expect([standing('Anna').score, standing('Bruno').score, standing('Carla').score]).toEqual([1500, 1250, 1000]);
  });

  it('gives nothing for wrong or missing answers', () => {
    join('Anna', 'Bruno');
    start();
    answerWrong('Anna');
    vi.advanceTimersByTime(20_000);
    const reveal = quizAt(state(), 'reveal');
    expect(reveal.results.map((r) => r.points)).toEqual([0, 0]);
    expect(reveal.results.map((r) => r.choice !== null)).toEqual([true, false]);
  });

  it('keeps the first answer', () => {
    join('Anna', 'Bruno');
    start();
    const right = correctChoice(state());
    expect(answerRight('Anna')).toBe(right);
    expect(answerWrong('Anna')).toBe(right);
  });

  it.each([-1, 4, 1.5, NaN, '0', 'length', null, undefined])('refuses the choice %s', (choice) => {
    join('Anna');
    start();
    expect(answer('Anna', choice as number)).toBeNull();
  });

  it('refuses answers for another question, from strangers, or after the reveal', () => {
    join('Anna', 'Bruno');
    start();
    expect(room.answer('Anna', 1, 0)).toBeNull();
    expect(answer('stranger', 0)).toBeNull();
    room.skipTimer();
    expect(answer('Anna', 0)).toBeNull();
  });

  it('does not change the standings before the reveal', () => {
    join('Anna', 'Bruno');
    start();
    answerRight('Anna');
    expect(standing('Anna').score).toBe(0);
  });

  it('shares the rank between tied players', () => {
    join('Anna', 'Bruno', 'Carla');
    start();
    answerRight('Anna');
    answerRight('Bruno');
    answerWrong('Carla');
    expect(state().game!.standings.map((s) => s.rank)).toEqual([1, 1, 3]);
  });

  it('counts how many players picked each option', () => {
    join('Anna', 'Bruno', 'Carla');
    start();
    const right = correctChoice(state());
    answerRight('Anna');
    answerRight('Bruno');
    answerWrong('Carla');
    const reveal = quizAt(state(), 'reveal');
    expect(reveal.correctIndex).toBe(right);
    expect(reveal.picks[right]).toBe(2);
    expect(reveal.picks[(right + 1) % 4]).toBe(1);
  });
});

describe('anti-cheat', () => {
  it('sends no answer data during a question', () => {
    join('Anna', 'Bruno');
    start();
    answerRight('Anna');
    const quiz = quizAt(state(), 'question');
    expect(Object.keys(quiz).sort()).toEqual(
      ['answeredIds', 'durationMs', 'endsAt', 'index', 'isRace', 'isReading', 'isTimed', 'kind', 'matchId', 'question', 'serverNow', 'standings', 'step', 'teams', 'total'].sort(),
    );
    expect(Object.keys(quiz.question).sort()).toEqual(['category', 'options', 'text']);
  });

  it('shuffles the options, so the right one is not always first', () => {
    join('Anna');
    start(15);
    const positions = new Set<number>();
    for (let i = 0; i < 15; i++) {
      positions.add(correctChoice(state()));
      room.skipTimer();
      room.next();
    }
    expect(positions.size).toBeGreaterThan(1);
  });
});

describe('match flow', () => {
  it('reveals after 20 seconds, then shows the leaderboard after 6', () => {
    join('Anna');
    start();
    vi.advanceTimersByTime(19_999);
    expect(step()).toBe('question');
    vi.advanceTimersByTime(1);
    expect(step()).toBe('reveal');
    vi.advanceTimersByTime(5_999);
    expect(step()).toBe('reveal');
    vi.advanceTimersByTime(1);
    expect(step()).toBe('leaderboard');
    vi.advanceTimersByTime(600_000);
    expect(step()).toBe('leaderboard');
  });

  it('notifies clients when a timer changes the step', () => {
    const onTimer = vi.fn();
    room = new Room(onTimer);
    join('Anna');
    start();
    vi.advanceTimersByTime(26_000);
    expect(onTimer).toHaveBeenCalledTimes(2);
  });

  it('reveals as soon as everyone connected has answered', () => {
    join('Anna', 'Bruno');
    start();
    answerRight('Anna');
    expect(step()).toBe('question');
    answerWrong('Bruno');
    expect(step()).toBe('reveal');
  });

  it('waits 3 seconds for a dropped player before going on', () => {
    join('Anna', 'Bruno');
    start();
    room.markOffline('Bruno');
    answerRight('Anna');
    vi.advanceTimersByTime(2_900);
    expect(step()).toBe('question');
    vi.advanceTimersByTime(200);
    expect(step()).toBe('reveal');
  });

  it('lets a player who reloads in time still answer', () => {
    const [, bruno] = join('Anna', 'Bruno');
    start();
    room.markOffline('Bruno');
    answerRight('Anna');
    vi.advanceTimersByTime(2_000);
    room.resume(bruno.token, 'Bruno');
    vi.advanceTimersByTime(5_000);
    expect(step()).toBe('question');
    answerRight('Bruno');
    expect(standing('Bruno').score).toBeGreaterThan(1000);
  });

  it('restores a locked answer only during its question', () => {
    const [anna] = join('Anna', 'Bruno');
    start();
    const right = correctChoice(state());
    answerRight('Anna');
    expect(room.ownMove(anna.id)).toEqual({ kind: 'quiz', choice: right });
    room.skipTimer();
    expect(room.ownMove(anna.id)).toBeNull();
  });

  it('lets a late player join with zero points', () => {
    join('Anna');
    start();
    join('Dino');
    answerRight('Anna');
    expect(step()).toBe('question');
    answerRight('Dino');
    expect(standing('Dino').score).toBe(1500);
  });

  it('keeps the score when a nickname moves to a new device', () => {
    join('Anna', 'Bruno');
    start();
    answerRight('Anna');
    answerWrong('Bruno');
    room.markOffline('Anna');
    room.join(room.code, 'Anna', 'new-phone');
    expect(standing('Anna').score).toBe(1500);
  });

  it('freezes the standings once the question is over, whoever leaves or joins', () => {
    const [anna] = join('Anna', 'Bruno');
    start();
    answerRight('Anna');
    answerWrong('Bruno');
    const before = state().game!.standings;
    room.removeBySocket('Anna');
    join('Carla');
    expect(state().game!.standings).toEqual(before);
    vi.advanceTimersByTime(6_000);
    expect(step()).toBe('leaderboard');
    expect(state().game!.standings).toEqual(before);

    expect(join('Anna')[0].id).toBe(anna.id);
    room.next();
    expect(standing('Anna').score).toBe(1500);
    expect(standing('Carla').score).toBe(0);
  });

  it('keeps the podium when players leave it', () => {
    join('Anna', 'Bruno');
    start();
    for (let i = 0; i < 5; i++) {
      answerRight('Anna');
      room.skipTimer();
      room.next();
    }
    const podium = state().game!.standings;
    room.removeBySocket('Anna');
    room.removeBySocket('Bruno');
    expect(state().game!.standings).toEqual(podium);
    expect(room.playAgain()).toBe(false);
    expect(state()).toMatchObject({ phase: 'lobby', players: [] });
  });

  it('counts the answer of a player who then left, but not one who left without answering', () => {
    join('Anna', 'Bruno', 'Carla');
    start();
    answerRight('Anna');
    room.removeBySocket('Anna');
    room.removeBySocket('Bruno');
    answerWrong('Carla');
    expect(quizAt(state(), 'reveal').results).toHaveLength(2);
    expect(standing('Anna').score).toBe(1500);
    expect(standing('Bruno').score).toBe(0);
  });

  it('does not wait for a removed player', () => {
    const [, bruno] = join('Anna', 'Bruno');
    start();
    answerRight('Anna');
    room.remove(bruno.id);
    expect(step()).toBe('reveal');
  });

  it('ignores "next" during a question and "skip" outside it', () => {
    join('Anna');
    start();
    expect(room.next()).toBe(false);
    room.skipTimer();
    expect(room.skipTimer()).toBe(false);
  });

  it('goes from the last reveal straight to the podium', () => {
    join('Anna');
    start();
    for (let i = 0; i < 4; i++) {
      room.skipTimer();
      room.next();
    }
    expect(state().game).toMatchObject({ index: 4, total: 5 });
    room.skipTimer();
    vi.advanceTimersByTime(6_000);
    expect(step()).toBe('finished');
    expect(room.next()).toBe(false);
  });

  it('plays again only from the podium, with scores reset', () => {
    join('Anna');
    start();
    expect(room.playAgain()).toBe(false);
    for (let i = 0; i < 5; i++) {
      answerRight('Anna');
      room.next();
    }
    expect(standing('Anna').score).toBe(7500);
    expect(room.playAgain()).toBe(true);
    expect(state().game).toMatchObject({ step: 'question', index: 0 });
    expect(standing('Anna').score).toBe(0);
  });

  it('stops the timers when the match is ended early', () => {
    join('Anna');
    start();
    room.backToLobby();
    vi.advanceTimersByTime(60_000);
    expect(state()).toMatchObject({ phase: 'lobby', game: null });
  });

  it('asks all 15 questions once before repeating any', () => {
    join('Anna');
    const asked: string[] = [];
    for (let match = 0; match < 3; match++) {
      start(5);
      for (let i = 0; i < 5; i++) {
        asked.push(quizAt(state(), 'question').question.text);
        room.skipTimer();
        room.next();
      }
      room.backToLobby();
    }
    expect(new Set(asked).size).toBe(15);
  });

  it('never repeats a question within a match', () => {
    join('Anna');
    for (let match = 0; match < 3; match++) {
      start(10);
      const asked = new Set<string>();
      for (let i = 0; i < 10; i++) {
        asked.add(quizAt(state(), 'question').question.text);
        room.skipTimer();
        room.next();
      }
      expect(asked.size).toBe(10);
      room.backToLobby();
    }
  });
});
