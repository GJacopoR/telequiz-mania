import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatenaState } from '@telequiz/shared';
import { normalizeGuess } from '../src/catena';
import chains from '../src/chains.json';
import { Room } from '../src/room';
import { hiddenWord, leaks, linkAt, secretWords } from './helpers';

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

function start(length = 2) {
  room.setMatchLength(length);
  room.startGame();
}

const state = () => room.toState();
const game = () => state().game as CatenaState;
const step = () => game().step;
const link = () => linkAt(state());
const guess = (socketId: string, text: string) => room.guess(socketId, link().chain, link().active, text);
const guessRight = (socketId: string) => guess(socketId, hiddenWord(state()));
const scoreOf = (nickname: string) => game().standings.find((s) => s.nickname === nickname)!.score;
const shownLetters = () => link().mask.filter((letter) => letter !== null).length;

// Restarts until the active word has at least this many letters.
function startWithWordOf(minLetters: number) {
  do {
    room.backToLobby();
    start();
  } while (link().mask.length < minLetters);
}

describe('guessing', () => {
  it.each([
    ['citta', 'Città'],
    ['  CITTÀ ', 'Città'],
    ['l’ oro', 'L’oro'],
    ['perche', 'Perché'],
  ])('treats "%s" as "%s"', (typed, word) => {
    expect(normalizeGuess(typed)).toBe(normalizeGuess(word));
  });

  it('accepts the word whatever its case and spacing', () => {
    join('Anna', 'Bruno');
    start();
    const word = hiddenWord(state());
    expect(guess('Anna', `  ${word.toUpperCase()} `)).toEqual({ word });
  });

  it('accepts the variants listed in the bank', () => {
    join('Anna', 'Bruno');
    const withVariant = chains.find((c) => c.words[1] === 'Fuoco')!;
    do {
      room.backToLobby();
      start();
    } while (link().words[0] !== withVariant.words[0]);
    room.skipTimer();
    room.next();
    expect(hiddenWord(state())).toBe('Cuore');
    expect(guess('Anna', 'cuor')).toEqual({ word: 'Cuore' });
  });

  it('lets players try again without losing points', () => {
    join('Anna', 'Bruno');
    start();
    expect(guess('Anna', 'sbagliato')).toEqual({ word: null });
    expect(guess('Anna', '')).toBe('TOO_FAST');
    vi.advanceTimersByTime(500);
    expect(guessRight('Anna')).toMatchObject({ word: hiddenWord(state()) });
    room.skipTimer();
    expect(scoreOf('Anna')).toBe(1490);
  });

  it('keeps the first right guess', () => {
    join('Anna', 'Bruno');
    start();
    guessRight('Anna');
    vi.advanceTimersByTime(10_000);
    expect(guess('Anna', 'altro')).toEqual({ word: hiddenWord(state()) });
    room.skipTimer();
    expect(scoreOf('Anna')).toBe(1500);
  });

  it('refuses guesses for another link, from strangers, or after the reveal', () => {
    join('Anna', 'Bruno');
    start();
    const { chain, active } = link();
    const word = hiddenWord(state());
    expect(room.guess('Anna', chain, active + 2, word)).toBe('NOT_ALLOWED');
    expect(room.guess('Anna', chain + 1, active, word)).toBe('NOT_ALLOWED');
    expect(room.guess('stranger', chain, active, word)).toBe('NOT_ALLOWED');
    room.skipTimer();
    expect(room.guess('Anna', chain, active, word)).toBe('NOT_ALLOWED');
  });

  it('does not mix moves between games', () => {
    join('Anna');
    start();
    expect(room.answer('Anna', 0, 0)).toBeNull();
    room.backToLobby();
    room.selectGame('quiz');
    room.startGame();
    expect(room.guess('Anna', 0, 1, 'latte')).toBe('NOT_ALLOWED');
    expect(room.hint()).toBe(false);
  });
});

describe('hints and scoring', () => {
  it('starts with the first letter only', () => {
    join('Anna');
    start();
    const word = hiddenWord(state());
    expect(link().mask).toEqual([word[0].toUpperCase(), ...Array(word.length - 1).fill(null)]);
  });

  it('shows one more letter halfway, for 250 points less', () => {
    join('Anna', 'Bruno');
    startWithWordOf(4);
    vi.advanceTimersByTime(12_499);
    expect(shownLetters()).toBe(1);
    vi.advanceTimersByTime(1);
    expect(shownLetters()).toBe(2);
    guessRight('Anna');
    room.skipTimer();
    expect(scoreOf('Anna')).toBe(1000);
  });

  it('gives the host one extra letter per link', () => {
    join('Anna', 'Bruno');
    startWithWordOf(5);
    expect(link().canHint).toBe(true);
    expect(room.hint()).toBe(true);
    expect(link().canHint).toBe(false);
    expect(room.hint()).toBe(false);
    guessRight('Anna');
    vi.advanceTimersByTime(13_000);
    expect(shownLetters()).toBe(3);
    room.skipTimer();
    expect(scoreOf('Anna')).toBe(1250);
  });

  it('always keeps two letters hidden', () => {
    join('Anna');
    start(5);
    for (let i = 0; i < 40 && step() !== 'finished'; i++) {
      if (step() === 'link') {
        room.hint();
        vi.advanceTimersByTime(20_000);
        expect(link().mask.filter((letter) => letter === null).length).toBeGreaterThanOrEqual(2);
        room.skipTimer();
      }
      room.next();
    }
    expect(step()).toBe('finished');
  });

  it('gives nothing to players who did not solve it', () => {
    join('Anna', 'Bruno');
    start();
    guessRight('Anna');
    room.skipTimer();
    expect(scoreOf('Bruno')).toBe(0);
  });
});

describe('anti-cheat', () => {
  it('hides every unsolved word of the chain until its reveal', () => {
    join('Anna', 'Bruno');
    start(5);
    for (let i = 0; i < 40 && step() !== 'finished'; i++) {
      if (step() === 'link') {
        const secrets = secretWords(state());
        guessRight('Anna');
        expect(leaks(JSON.stringify(state()), secrets)).toEqual([]);
        expect(state().game).not.toHaveProperty('links');
        room.skipTimer();
        expect(game()).toMatchObject({ step: 'reveal' });
        expect(leaks(JSON.stringify(state()), secrets)).toContain(secrets[0]);
      }
      room.next();
    }
  });

  it('returns the word only to the player who solved it', () => {
    const [anna, bruno] = join('Anna', 'Bruno');
    start();
    guessRight('Anna');
    expect(room.ownMove(anna.id)).toEqual({ kind: 'catena', word: hiddenWord(state()) });
    expect(room.ownMove(bruno.id)).toBeNull();
  });
});

describe('match flow', () => {
  it('moves to the next link by itself, and stops at the end of the chain', () => {
    join('Anna');
    start();
    const hidden = link().words.filter((w) => w === null).length;
    for (let i = 0; i < hidden; i++) {
      expect(link().active).toBe(1 + i * 2);
      vi.advanceTimersByTime(25_000);
      expect(step()).toBe('reveal');
      vi.advanceTimersByTime(5_000);
    }
    expect(step()).toBe('leaderboard');
    vi.advanceTimersByTime(600_000);
    expect(step()).toBe('leaderboard');
    room.next();
    expect(link()).toMatchObject({ chain: 1, active: 1 });
  });

  it('explains both connections at the reveal', () => {
    join('Anna');
    start();
    const [first] = link().words;
    room.skipTimer();
    const chain = chains.find((c) => c.words[0] === first && game().step === 'reveal' && c.words[1] === (game() as { words: string[] }).words[1])!;
    expect(game()).toMatchObject({ links: chain.links.slice(0, 2) });
  });

  it('reveals early once everyone connected has solved it', () => {
    join('Anna', 'Bruno');
    start();
    guessRight('Anna');
    expect(step()).toBe('link');
    guessRight('Bruno');
    expect(step()).toBe('reveal');
  });

  it('waits 3 seconds for a player who reloads', () => {
    const [, bruno] = join('Anna', 'Bruno');
    start();
    room.markOffline('Bruno');
    guessRight('Anna');
    vi.advanceTimersByTime(2_000);
    expect(step()).toBe('link');
    room.resume(bruno.token, 'Bruno');
    vi.advanceTimersByTime(3_000);
    expect(step()).toBe('link');
  });

  it('ends on the podium and can be played again', () => {
    join('Anna');
    start(2);
    while (step() !== 'finished') {
      if (step() === 'link') guessRight('Anna');
      vi.advanceTimersByTime(500);
      room.next();
    }
    expect(scoreOf('Anna')).toBeGreaterThan(0);
    expect(room.playAgain()).toBe(true);
    expect(link()).toMatchObject({ chain: 0, active: 1 });
    expect(scoreOf('Anna')).toBe(0);
  });

  it('plays all 15 chains before repeating any', () => {
    join('Anna');
    const seen: string[] = [];
    for (let match = 0; match < 3; match++) {
      start(5);
      while (step() !== 'finished') {
        if (step() === 'link' && link().active === 1) seen.push(link().words[0]!);
        room.skipTimer();
        room.next();
      }
      room.backToLobby();
    }
    expect(new Set(seen).size).toBe(15);
  });

  it('keeps a separate length for each game', () => {
    expect(room.setMatchLength(10)).toBe(false);
    expect(room.setMatchLength(5)).toBe(true);
    room.selectGame('quiz');
    expect(room.setMatchLength(15)).toBe(true);
    expect(state().matchLength).toEqual({ quiz: 15, catena: 5 });
  });

  it('stops hints and timers when the match is ended early', () => {
    join('Anna');
    start();
    room.backToLobby();
    vi.advanceTimersByTime(60_000);
    expect(state().game).toBeNull();
  });
});
