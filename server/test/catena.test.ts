import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatenaState } from '@telequiz/shared';
import chains from '../src/bank/catena.json';
import { maxShownLetters } from '../src/catena';
import { normalizeGuess } from '../src/normalize';
import { Room } from '../src/room';
import { chainAt, hiddenWord, leaksWord, wordAt } from './helpers';

let room: Room;

beforeEach(() => {
  vi.useFakeTimers();
  room = new Room(() => {});
  room.selectGame('catena');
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
const game = () => state().game as CatenaState;
const step = () => game().step;
const current = () => wordAt(state());
const answer = () => hiddenWord(state());
const guess = (socketId: string, text: string) => room.guess(socketId, current().index, text);
const own = (playerId: string) => {
  const move = room.ownMove(playerId);
  if (move?.kind !== 'catena') throw new Error('No catena move');
  return move;
};
const scoreOf = (nickname: string) => game().standings.find((s) => s.nickname === nickname)!.score;

// Different each time, spaced enough for the guess limit.
function guessWrong(socketId: string, times: number) {
  for (let i = 0; i < times; i++) {
    expect(guess(socketId, `sbagliata${'x'.repeat(i)}`)).toMatchObject({ outcome: 'wrong' });
    vi.advanceTimersByTime(500);
  }
}

// Restarts until the hidden word is as requested.
function startWhere(accepts: (word: string) => boolean) {
  do {
    room.backToLobby();
    start();
  } while (!accepts(answer()));
}

describe('matching', () => {
  it.each([
    ['venerdi', 'Venerdì'],
    ['  VENERDÌ ', 'Venerdì'],
    ['l’ orso', 'L’orso'],
  ])('treats "%s" as "%s"', (typed, word) => {
    expect(normalizeGuess(typed)).toBe(normalizeGuess(word));
  });

  it('accepts the variants listed in the bank', () => {
    join('Anna', 'Bruno');
    startWhere((word) => word === 'Cuore');
    expect(guess('Anna', 'cuor')).toMatchObject({ outcome: 'right', own: { word: 'Cuore' } });
  });

  it('refuses guesses for another word, from strangers, or after the reveal', () => {
    join('Anna', 'Bruno');
    start();
    const { index } = current();
    const word = answer();
    expect(room.guess('Anna', index + 1, word)).toBe('NOT_ALLOWED');
    expect(room.guess('stranger', index, word)).toBe('NOT_ALLOWED');
    room.skipTimer();
    expect(room.guess('Anna', index, word)).toBe('NOT_ALLOWED');
  });

  it('does not mix moves between games', () => {
    join('Anna');
    start();
    expect(room.answer('Anna', 0, 0)).toBeNull();
    room.backToLobby();
    room.selectGame('quiz');
    room.startGame();
    expect(room.guess('Anna', 0, 'latte')).toBe('NOT_ALLOWED');
    expect(room.hint()).toBe(false);
  });
});

describe('scoring', () => {
  it.each([
    [30, 0, 1500],
    [15, 0, 1250],
    [20, 2, 1133],
    [5, 6, 483],
    [0.001, 8, 200],
    [0.001, 11, 200],
    [15, 11, 450],
  ])('with %s seconds left and %s errors gives %s points', (secondsLeft, errors, points) => {
    join('Anna', 'Bruno');
    start();
    guessWrong('Anna', errors);
    vi.advanceTimersByTime((30 - secondsLeft) * 1000 - errors * 500);
    guess('Anna', answer());
    room.skipTimer();
    expect(scoreOf('Anna')).toBe(points);
    expect(scoreOf('Bruno')).toBe(0);
  });

  it('never takes away points won in earlier rounds', () => {
    join('Anna', 'Bruno');
    start();
    guess('Anna', answer());
    room.skipTimer();
    room.next();
    guessWrong('Anna', 12);
    room.skipTimer();
    expect(scoreOf('Anna')).toBe(1500);
    expect(game()).toMatchObject({ results: [{ points: 0, wrong: 12 }, { points: 0, wrong: 0 }] });
  });

  it('keeps the first right guess', () => {
    join('Anna', 'Bruno');
    start();
    const word = answer();
    guess('Anna', word);
    vi.advanceTimersByTime(10_000);
    expect(guess('Anna', 'altro')).toMatchObject({ outcome: 'right', own: { word, wrong: 0 } });
    room.skipTimer();
    expect(scoreOf('Anna')).toBe(1500);
  });
});

describe('letters', () => {
  it.each([
    [4, 3],
    [5, 3],
    [6, 4],
    [7, 5],
    [8, 6],
    [9, 6],
    [10, 7],
  ])('shows at most, for %s letters, %s', (length, shown) => {
    expect(maxShownLetters(length)).toBe(shown);
  });

  it('starts with the first letter and adds one per wrong guess, up to the limit', () => {
    const [anna] = join('Anna', 'Bruno');
    startWhere((word) => word.length >= 7);
    const word = answer().toUpperCase();
    expect(own(anna.id).prefix).toBe(word[0]);
    for (let wrong = 1; wrong <= 9; wrong++) {
      guess('Anna', `no${'x'.repeat(wrong)}`);
      vi.advanceTimersByTime(500);
      expect(own(anna.id).prefix).toBe(word.slice(0, Math.min(1 + wrong, maxShownLetters(word.length))));
    }
  });

  it('keeps letters earned by mistakes on that player’s phone', () => {
    const [anna, bruno] = join('Anna', 'Bruno');
    start();
    guessWrong('Anna', 2);
    expect(own(anna.id).prefix).toHaveLength(3);
    expect(own(bruno.id).prefix).toHaveLength(1);
    expect(current()).toMatchObject({ prefix: answer()[0].toUpperCase(), wrongGuesses: 2 });
  });

  it('gives every player one free letter for each "Aiuto", within the limit', () => {
    const [anna, bruno] = join('Anna', 'Bruno');
    startWhere((word) => word.length >= 7);
    guessWrong('Anna', 1);
    expect(room.hint()).toBe(true);
    expect([own(anna.id).prefix.length, own(bruno.id).prefix.length, current().prefix.length]).toEqual([3, 2, 2]);
    while (room.hint());
    expect(current().prefix).toHaveLength(maxShownLetters(answer().length));
    expect(own(anna.id)).toMatchObject({ prefix: current().prefix, wrong: 1 });
    guess('Bruno', answer());
    room.skipTimer();
    expect(scoreOf('Bruno')).toBeGreaterThan(1480);
  });

  it('does not add letters by itself', () => {
    join('Anna');
    start();
    vi.advanceTimersByTime(29_900);
    expect(current().prefix).toHaveLength(1);
  });

  it('starts again from one letter at the next word', () => {
    const [anna] = join('Anna', 'Bruno');
    start();
    guessWrong('Anna', 3);
    room.hint();
    room.skipTimer();
    room.next();
    expect(own(anna.id)).toMatchObject({ prefix: answer()[0].toUpperCase(), wrong: 0 });
    expect(current()).toMatchObject({ wrongGuesses: 0 });
  });
});

describe('wrong guesses', () => {
  it('ignores repeated and empty ones', () => {
    const [anna] = join('Anna', 'Bruno');
    start();
    guess('Anna', 'Sbagliàta');
    for (const text of ['sbagliata', ' SBAGLIATA! ', '', '  ', '?!']) {
      expect(guess('Anna', text)).toMatchObject({ outcome: 'repeated', own: { wrong: 1 } });
    }
    expect(own(anna.id).prefix).toHaveLength(2);
  });

  it('accepts at most two guesses per second', () => {
    join('Anna', 'Bruno');
    start();
    guess('Anna', 'uno');
    vi.advanceTimersByTime(499);
    expect(guess('Anna', answer())).toBe('TOO_FAST');
    vi.advanceTimersByTime(1);
    expect(guess('Anna', answer())).toMatchObject({ outcome: 'right' });
  });

  it('blocks a player after 12, until the next word', () => {
    const [anna] = join('Anna', 'Bruno');
    start();
    guessWrong('Anna', 11);
    expect(own(anna.id).isBlocked).toBe(false);
    expect(guess('Anna', 'ultima')).toMatchObject({ outcome: 'wrong', own: { wrong: 12, isBlocked: true } });
    vi.advanceTimersByTime(500);
    expect(guess('Anna', answer())).toBe('NOT_ALLOWED');
    expect(own(anna.id)).toMatchObject({ wrong: 12, word: null });
    room.skipTimer();
    expect(scoreOf('Anna')).toBe(0);
    room.next();
    expect(own(anna.id).isBlocked).toBe(false);
    expect(guess('Anna', answer())).toMatchObject({ outcome: 'right' });
  });

  it('can still be followed by the right word after 11', () => {
    join('Anna', 'Bruno');
    start();
    guessWrong('Anna', 11);
    expect(guess('Anna', answer())).toMatchObject({ outcome: 'right' });
  });

  it('does not make the others wait for a blocked player', () => {
    join('Anna', 'Bruno');
    start();
    guess('Bruno', answer());
    guessWrong('Anna', 11);
    expect(step()).toBe('word');
    guess('Anna', 'ultima');
    expect(step()).toBe('reveal');
  });
});

describe('anti-cheat', () => {
  it('sends only the agreed fields, and never the word, in every chain', () => {
    const [anna, bruno] = join('Anna', 'Bruno');
    const seen = new Set<string>();
    for (let match = 0; match < Math.ceil(chains.length / 15); match++) {
      start(15);
      while (step() !== 'finished') {
        if (step() === 'word') {
          const word = answer();
          seen.add(word);
          guessWrong('Anna', 8);
          while (room.hint());
          guess('Bruno', word);
          expect(Object.keys(current()).sort()).toEqual(
            ['after', 'before', 'durationMs', 'endsAt', 'index', 'isRace', 'kind', 'matchId', 'prefix', 'serverNow', 'solvedIds', 'standings', 'step', 'teamWrong', 'teams', 'total', 'wrongGuesses'],
          );
          expect(Object.keys(own(anna.id)).sort()).toEqual(['isBlocked', 'kind', 'prefix', 'tried', 'word', 'wrong']);
          expect(current().prefix.length).toBeLessThan(word.length);
          expect(leaksWord(JSON.stringify([state(), own(anna.id)]), word)).toBe(false);
          expect(own(bruno.id).word).toBe(word);
        }
        room.skipTimer();
        room.next();
      }
      room.backToLobby();
    }
    expect(seen.size).toBe(chains.length);
  });
});

describe('match flow', () => {
  it('lasts 30 seconds per word, then reveals for 6 and moves on', () => {
    join('Anna');
    start();
    vi.advanceTimersByTime(29_999);
    expect(step()).toBe('word');
    vi.advanceTimersByTime(1);
    expect(step()).toBe('reveal');
    vi.advanceTimersByTime(5_999);
    expect(step()).toBe('reveal');
    vi.advanceTimersByTime(1);
    expect(current()).toMatchObject({ index: 1 });
  });

  it('shows the word and both typed explanations at the reveal', () => {
    join('Anna');
    start();
    const { words, links } = chainAt(state());
    room.skipTimer();
    expect(game()).toMatchObject({ step: 'reveal', words, links });
  });

  it.each([
    [5, []],
    [10, [5]],
    [15, [5, 10]],
  ])('with %s words stops for the leaderboard after %s', (length, stops) => {
    join('Anna');
    start(length);
    const seen: number[] = [];
    while (step() !== 'finished') {
      if (step() === 'leaderboard') {
        vi.advanceTimersByTime(600_000);
        expect(step()).toBe('leaderboard');
        seen.push(game().index + 1);
      }
      room.skipTimer();
      room.next();
    }
    expect(seen).toEqual(stops);
  });

  it('reveals early once everyone connected has solved it', () => {
    join('Anna', 'Bruno');
    start();
    guess('Anna', answer());
    expect(step()).toBe('word');
    guess('Bruno', answer());
    expect(step()).toBe('reveal');
  });

  it('waits 3 seconds for a player who reloads', () => {
    const [, bruno] = join('Anna', 'Bruno');
    start();
    room.markOffline('Bruno');
    guess('Anna', answer());
    vi.advanceTimersByTime(2_000);
    expect(step()).toBe('word');
    room.resume(bruno.token, 'Bruno');
    vi.advanceTimersByTime(3_000);
    expect(step()).toBe('word');
  });

  it('can be played again with scores reset', () => {
    join('Anna');
    start();
    while (step() !== 'finished') {
      if (step() === 'word') guess('Anna', answer());
      room.next();
    }
    expect(scoreOf('Anna')).toBe(7500);
    expect(room.playAgain()).toBe(true);
    expect(current()).toMatchObject({ index: 0 });
    expect(scoreOf('Anna')).toBe(0);
  });

  it('keeps a separate length for each game', () => {
    expect(room.setMatchLength(3)).toBe(false);
    expect(room.setMatchLength(5)).toBe(true);
    room.selectGame('quiz');
    expect(room.setMatchLength(15)).toBe(true);
    expect(state().matchLength).toEqual({ quiz: 15, catena: 5, filo: 5, lettere: 5 });
  });
});
