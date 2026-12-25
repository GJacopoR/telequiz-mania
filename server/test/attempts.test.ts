import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_WRONG_GUESSES } from '@telequiz/shared';
import { Attempts } from '../src/attempts';

const ANSWERS = ['Pane', 'pani'];
// Anna and Bruno play in one team, Carla alone.
const SIDES: Record<string, string> = { anna: 'a', bruno: 'a', carla: 'carla' };

let attempts: Attempts;

beforeEach(() => {
  vi.useFakeTimers();
  attempts = new Attempts((playerId) => SIDES[playerId]);
});

afterEach(() => vi.useRealTimers());

// Different each time, spaced enough for the guess limit.
function guessWrong(playerId: string, times: number) {
  for (let i = 0; i < times; i++) {
    expect(attempts.check(playerId, `sbagliata${'x'.repeat(attempts.total)}`, ANSWERS)).toBe('wrong');
    vi.advanceTimersByTime(500);
  }
}

describe('attempts', () => {
  it('compares normalized guesses with the word and its accepted forms', () => {
    expect(attempts.check('anna', '  PÀNE! ', ANSWERS)).toBe('right');
    vi.advanceTimersByTime(500);
    expect(attempts.check('carla', 'Pa ni', ANSWERS)).toBe('right');
    expect(attempts.total).toBe(0);
  });

  it('ignores empty and repeated guesses, also from a teammate', () => {
    expect(attempts.check('anna', ' ?! ', ANSWERS)).toBe('repeated');
    expect(attempts.check('anna', 'Gatto', ANSWERS)).toBe('wrong');
    vi.advanceTimersByTime(500);
    expect(attempts.check('anna', 'gattò', ANSWERS)).toBe('repeated');
    expect(attempts.check('bruno', 'GATTO', ANSWERS)).toBe('repeated');
    expect(attempts.check('carla', 'gatto', ANSWERS)).toBe('wrong');
    expect([...attempts.triedBy('a').values()]).toEqual(['Gatto']);
    expect(attempts.wrongOf('bruno')).toBe(1);
    expect(attempts.total).toBe(2);
  });

  it('accepts at most two guesses per second from each player', () => {
    expect(attempts.check('anna', 'uno', ANSWERS)).toBe('wrong');
    vi.advanceTimersByTime(499);
    expect(attempts.check('anna', 'due', ANSWERS)).toBe('TOO_FAST');
    expect(attempts.check('bruno', 'due', ANSWERS)).toBe('wrong');
    vi.advanceTimersByTime(1);
    expect(attempts.check('anna', 'tre', ANSWERS)).toBe('wrong');
  });

  it('counts the errors after the first one of each player, for their side', () => {
    guessWrong('anna', 1);
    guessWrong('bruno', 1);
    expect([attempts.wrongOf('anna'), attempts.afterFirstOf('anna')]).toEqual([2, 0]);
    guessWrong('anna', 2);
    expect([attempts.madeBy('anna'), attempts.madeBy('bruno')]).toEqual([3, 1]);
    expect([attempts.afterFirstOf('anna'), attempts.afterFirstOf('bruno'), attempts.afterFirstOf('carla')]).toEqual([2, 2, 0]);
    attempts.clear();
    guessWrong('anna', 1);
    expect(attempts.afterFirstOf('anna')).toBe(0);
  });

  it(`blocks a side after ${MAX_WRONG_GUESSES} wrong guesses, until cleared`, () => {
    guessWrong('anna', MAX_WRONG_GUESSES - 1);
    expect(attempts.isBlocked('bruno')).toBe(false);
    guessWrong('anna', 1);
    expect(attempts.isBlocked('bruno')).toBe(true);
    expect(attempts.isBlocked('carla')).toBe(false);

    attempts.clear();
    expect(attempts.isBlocked('anna')).toBe(false);
    expect(attempts.total).toBe(0);
  });
});
