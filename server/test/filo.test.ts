import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FILO_CLUE_POINTS,
  FILO_CLUE_SECONDS,
  FILO_LAST_CLUE_SECONDS,
  FILO_LENGTH_AT_CLUE,
  FILO_LETTER_AT_CLUE,
  FILO_MIN_POINTS,
  FILO_REVEAL_SECONDS,
  MAX_WRONG_GUESSES,
  type FiloState,
} from '@telequiz/shared';
import threads from '../src/bank/filo.json';
import { normalizeGuess } from '../src/normalize';
import { Room } from '../src/room';
import { clueAt, leaksWord, threadAt } from './helpers';

const CLUE_MS = FILO_CLUE_SECONDS * 1000;
const LAST_MS = FILO_LAST_CLUE_SECONDS * 1000;

let room: Room;

beforeEach(() => {
  vi.useFakeTimers();
  room = new Room(() => {});
  room.selectGame('filo');
});

afterEach(() => vi.useRealTimers());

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
const game = () => state().game as FiloState;
const step = () => game().step;
const clue = () => clueAt(state());
const answer = () => threadAt(state()).word;
const guess = (socketId: string, text: string) => room.guess(socketId, game().index, text);
const own = (playerId: string) => {
  const move = room.ownMove(playerId);
  if (move?.kind !== 'filo') throw new Error('No filo move');
  return move;
};
const scoreOf = (nickname: string) => game().standings.find((s) => s.nickname === nickname)!.score;

// Different each time, spaced enough for the guess limit.
let wrongCount = 0;
function guessWrong(socketId: string, times: number) {
  for (let i = 0; i < times; i++) {
    expect(guess(socketId, `sbagliata${'x'.repeat(wrongCount++)}`)).toMatchObject({ outcome: 'wrong' });
    vi.advanceTimersByTime(500);
  }
}

describe('clues', () => {
  it('shows a clue at once, then one every 10 seconds, the length from the third and the first letter with the fifth', () => {
    join('Anna');
    start();
    const { word, clues } = threadAt(state());
    expect(clue()).toMatchObject({ clues: [clues[0].word], length: null, letter: null, durationMs: CLUE_MS });
    vi.advanceTimersByTime(CLUE_MS - 1);
    expect(clue().clues).toHaveLength(1);
    for (let shown = 2; shown <= 5; shown++) {
      vi.advanceTimersByTime(shown === 2 ? 1 : CLUE_MS);
      expect(clue().clues).toEqual(clues.slice(0, shown).map((c) => c.word));
      expect(clue().length).toBe(shown >= FILO_LENGTH_AT_CLUE ? word.length : null);
      expect(clue().letter).toBe(shown >= FILO_LETTER_AT_CLUE ? word[0].toUpperCase() : null);
    }
    expect(clue().durationMs).toBe(LAST_MS);
    vi.advanceTimersByTime(LAST_MS - 1);
    expect(step()).toBe('clue');
    vi.advanceTimersByTime(1);
    expect(step()).toBe('reveal');
  });

  it('lets the host show the next clue at once, with 10 seconds before the one after, and nothing after the fifth', () => {
    join('Anna');
    start();
    vi.advanceTimersByTime(4_000);
    expect(room.hint()).toBe(true);
    expect(clue()).toMatchObject({ clues: { length: 2 }, durationMs: CLUE_MS });
    vi.advanceTimersByTime(CLUE_MS - 1);
    expect(clue().clues).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(clue().clues).toHaveLength(3);
    while (room.hint());
    expect(clue().clues).toHaveLength(5);
    expect(room.hint()).toBe(false);
  });
});

describe('scoring', () => {
  it.each([1, 2, 3, 4, 5])('gives the points of %i clues on screen', (shown) => {
    join('Anna');
    start();
    for (let i = 1; i < shown; i++) room.hint();
    expect(guess('Anna', answer())).toMatchObject({ outcome: 'right' });
    expect(step()).toBe('reveal');
    expect(scoreOf('Anna')).toBe(FILO_CLUE_POINTS[shown - 1]);
  });

  it('gives the full prize when the first guess is right, or after one wrong guess, which is free', () => {
    const [anna, bruno] = join('Anna', 'Bruno');
    start();
    expect(guess('Anna', answer())).toMatchObject({ outcome: 'right', own: { wrong: 0, charged: 0, myWrong: 0 } });
    expect(guess('Bruno', 'sbagliata')).toMatchObject({ outcome: 'wrong', own: { wrong: 1, charged: 0, myWrong: 1 } });
    vi.advanceTimersByTime(500);
    guess('Bruno', answer());
    expect([scoreOf('Anna'), scoreOf('Bruno')]).toEqual([FILO_CLUE_POINTS[0], FILO_CLUE_POINTS[0]]);
    expect(game().step === 'reveal' && game()).toMatchObject({
      results: expect.arrayContaining([
        { playerId: anna.id, points: FILO_CLUE_POINTS[0], wrong: 0, charged: 0, shown: 1 },
        { playerId: bruno.id, points: FILO_CLUE_POINTS[0], wrong: 1, charged: 0, shown: 1 },
      ]),
    });
  });

  it('keeps the free guess after an empty, repeated or too fast one', () => {
    const [anna] = join('Anna');
    start();
    guess('Anna', '');
    guess('Anna', ' ?! ');
    expect(own(anna.id)).toMatchObject({ wrong: 0, charged: 0, myWrong: 0 });
    guess('Anna', 'gatto');
    expect(guess('Anna', 'cane')).toBe('TOO_FAST');
    vi.advanceTimersByTime(500);
    expect(guess('Anna', 'Gatto')).toMatchObject({ outcome: 'repeated' });
    expect(own(anna.id)).toMatchObject({ wrong: 1, charged: 0, myWrong: 1 });
    guess('Anna', answer());
    expect(scoreOf('Anna')).toBe(FILO_CLUE_POINTS[0]);
  });

  it('gives a new free guess with the next word, not to a player who drops, or leaves and comes back', () => {
    const [anna] = join('Anna', 'Bruno');
    start();
    guessWrong('Anna', 1);
    room.markOffline('Anna');
    room.resume(anna.token, 'Anna');
    guessWrong('Anna', 1);
    expect(own(anna.id)).toMatchObject({ wrong: 2, charged: 1, myWrong: 2 });
    room.remove(anna.id);
    join('Anna');
    guessWrong('Anna', 1);
    expect(own(anna.id)).toMatchObject({ wrong: 3, charged: 2, myWrong: 3 });

    room.skipTimer();
    room.next();
    guessWrong('Anna', 1);
    expect(own(anna.id)).toMatchObject({ wrong: 1, charged: 0, myWrong: 1 });
    guess('Anna', answer());
    room.skipTimer();
    expect(scoreOf('Anna')).toBe(FILO_CLUE_POINTS[0]);
  });

  it('takes away 100 points for each wrong guess after the first, but never goes below 200', () => {
    const [anna, bruno] = join('Anna', 'Bruno');
    start();
    guessWrong('Anna', 2);
    guess('Anna', answer());
    while (room.hint());
    guessWrong('Bruno', 11);
    guess('Bruno', answer());
    expect(scoreOf('Anna')).toBe(FILO_CLUE_POINTS[0] - 100);
    expect(game().step === 'reveal' && game()).toMatchObject({
      results: expect.arrayContaining([
        { playerId: anna.id, points: FILO_CLUE_POINTS[0] - 100, wrong: 2, charged: 1, shown: 1 },
        { playerId: bruno.id, points: FILO_MIN_POINTS, wrong: 11, charged: 10, shown: 5 },
      ]),
    });
  });

  it('keeps the first right guess', () => {
    const [anna] = join('Anna', 'Bruno');
    start();
    guess('Anna', answer());
    room.hint();
    expect(guess('Anna', answer())).toMatchObject({ outcome: 'right' });
    expect(own(anna.id).word).toBe(answer());
    room.skipTimer();
    expect(scoreOf('Anna')).toBe(FILO_CLUE_POINTS[0]);
  });
});

describe('guesses, through the shared Attempts', () => {
  it('accepts the listed variants, whatever the case, accents and spaces', () => {
    join('Anna', 'Bruno');
    start(8);
    while (threadAt(state()).accept.length === 0) {
      room.skipTimer();
      room.next();
    }
    const [variant] = threadAt(state()).accept;
    expect(guess('Anna', ` ${variant.toUpperCase()} `)).toMatchObject({ outcome: 'right' });
  });

  it('ignores empty and repeated guesses, and takes at most two a second', () => {
    const [anna] = join('Anna');
    start();
    expect(guess('Anna', ' ?! ')).toMatchObject({ outcome: 'repeated' });
    expect(guess('Anna', 'Gatto')).toMatchObject({ outcome: 'wrong' });
    expect(guess('Anna', 'altra')).toBe('TOO_FAST');
    vi.advanceTimersByTime(500);
    expect(guess('Anna', 'GATTÒ')).toMatchObject({ outcome: 'repeated' });
    expect(own(anna.id)).toMatchObject({ wrong: 1, tried: ['Gatto'] });
  });

  it(`blocks a player after ${MAX_WRONG_GUESSES} wrong guesses, and reveals when nobody is left`, () => {
    const [anna] = join('Anna');
    start();
    guessWrong('Anna', MAX_WRONG_GUESSES - 1);
    expect(own(anna.id).isBlocked).toBe(false);
    guessWrong('Anna', 1);
    expect(step()).toBe('reveal');
  });

  it('refuses guesses for another word, from strangers, or after the reveal', () => {
    join('Anna');
    start();
    expect(room.guess('Anna', game().index + 1, answer())).toBe('NOT_ALLOWED');
    expect(room.guess('nessuno', game().index, answer())).toBe('NOT_ALLOWED');
    room.skipTimer();
    expect(guess('Anna', 'x')).toBe('NOT_ALLOWED');
  });
});

const valuesOf = (value: unknown): string[] =>
  typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(valuesOf) : [];

describe('anti-cheat', () => {
  it('sends only the clues already shown, never the word or the links, in every thread', () => {
    const [anna, bruno] = join('Anna', 'Bruno');
    const seen = new Set<string>();
    for (let match = 0; match < Math.ceil(threads.length / 8) + 2 && seen.size < threads.length; match++) {
      start(8);
      while (step() !== 'finished') {
        if (step() === 'clue') {
          const thread = threadAt(state());
          seen.add(thread.word);
          guessWrong('Anna', 3);
          for (let shown = 1; shown <= 5; shown++) {
            expect(Object.keys(clue()).sort()).toEqual(
              ['clues', 'durationMs', 'endsAt', 'index', 'isRace', 'kind', 'length', 'letter', 'matchId', 'serverNow', 'solvedIds', 'standings', 'step', 'teamWrong', 'teams', 'total', 'wrongGuesses'],
            );
            expect(clue().clues).toEqual(thread.clues.slice(0, shown).map((c) => c.word));
            expect(Object.keys(own(anna.id)).sort()).toEqual(['charged', 'isBlocked', 'kind', 'myWrong', 'tried', 'word', 'wrong']);
            const sent = [state(), own(anna.id)];
            expect(leaksWord(JSON.stringify(sent), thread.word)).toBe(false);
            // Only values count, or «Auto» would match «isAuto». Two letters, as in «Tè», are inside «catena» too: the list of clues above covers them.
            const values = valuesOf(sent).map(normalizeGuess);
            const hidden = [...thread.accept, ...thread.clues.slice(shown).map((c) => c.word), ...thread.clues.map((c) => c.text)].map(normalizeGuess);
            for (const text of hidden.filter((h) => h.length > 2)) expect(values.filter((v) => v.includes(text))).toEqual([]);
            room.hint();
          }
          guess('Bruno', thread.word);
          expect(own(bruno.id).word).toBe(thread.word);
        }
        room.skipTimer();
        room.next();
      }
      room.backToLobby();
    }
    expect(seen.size).toBe(threads.length);
  });

  it('shows the whole thread at the reveal', () => {
    join('Anna');
    start();
    const thread = threadAt(state());
    room.skipTimer();
    expect(game()).toMatchObject({ step: 'reveal', word: thread.word, clues: thread.clues.map(({ word, type, text }) => ({ word, type, text })) });
  });

  it('brings a player who reconnects mid-word only the clues shown, and the time left', () => {
    const [anna] = join('Anna');
    start();
    room.hint();
    vi.advanceTimersByTime(4_000);
    room.markOffline('Anna');
    vi.advanceTimersByTime(1_000);
    room.resume(anna.token, 'new-phone');
    const now = clue();
    expect(now.clues).toHaveLength(2);
    expect(now.endsAt - now.serverNow).toBe(CLUE_MS - 5_000);
    expect(leaksWord(JSON.stringify([state(), room.ownMove(anna.id)]), answer())).toBe(false);
  });
});

describe('match flow', () => {
  it(`keeps the solution up for ${FILO_REVEAL_SECONDS} seconds, then moves on`, () => {
    join('Anna');
    start();
    room.skipTimer();
    vi.advanceTimersByTime(FILO_REVEAL_SECONDS * 1000 - 1);
    expect(step()).toBe('reveal');
    vi.advanceTimersByTime(1);
    expect(clue()).toMatchObject({ index: 1, clues: { length: 1 } });
  });

  it('shows the standings every five words, and can be played again with scores reset', () => {
    join('Anna');
    start(8);
    const steps: string[] = [];
    while (step() !== 'finished') {
      if (step() === 'clue') guess('Anna', answer());
      steps.push(step());
      room.next();
    }
    expect(steps.filter((s) => s === 'leaderboard')).toHaveLength(1);
    expect(scoreOf('Anna')).toBe(8 * FILO_CLUE_POINTS[0]);
    expect(room.playAgain()).toBe(true);
    expect(clue()).toMatchObject({ index: 0 });
    expect(scoreOf('Anna')).toBe(0);
  });

  it('mixes the levels as 30% easy, 50% medium and 20% hard', () => {
    join('Anna');
    const levels = new Map(threads.map((t) => [t.word, t.difficulty]));
    for (const length of [5, 8]) {
      start(length);
      const drawn: number[] = [];
      while (step() !== 'finished') {
        if (step() === 'clue') drawn.push(levels.get(answer())!);
        room.skipTimer();
        room.next();
      }
      const count = (level: number) => drawn.filter((d) => d === level).length;
      // Out of 8 the last pick is a tie between the three levels.
      if (length === 5) expect([count(1), count(2), count(3)]).toEqual([1, 3, 1]);
      else expect([count(1) >= 2, count(2) >= 4, count(3) >= 1]).toEqual([true, true, true]);
      room.backToLobby();
    }
  });
});
