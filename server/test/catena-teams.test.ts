import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatenaState, TeamId } from '@telequiz/shared';
import { maxShownLetters } from '../src/catena';
import { Room } from '../src/room';
import { hiddenWord, leaksWord, wordAt } from './helpers';

let room: Room;
const ids: Record<string, string> = {};

// Anna and Aldo against Bruno and Bea. Each player's socket id is their nickname.
beforeEach(() => {
  vi.useFakeTimers();
  room = new Room(() => {});
  room.selectGame('catena');
  room.setMode('squadre');
  room.setSettings({ isRace: true, waitsForVoice: false });
  for (const [nickname, teamId] of [['Anna', 'a'], ['Aldo', 'a'], ['Bruno', 'b'], ['Bea', 'b']] as const) join(nickname, teamId);
  room.setMatchLength(5);
  // A long word leaves room for several revealed letters.
  do {
    room.backToLobby();
    room.startGame();
  } while (answer().length < 7);
});

afterEach(() => vi.useRealTimers());

function join(nickname: string, teamId?: TeamId) {
  const joined = room.join(room.code, nickname, nickname);
  if (!joined.ok) throw new Error(joined.error);
  ids[nickname] = joined.player.id;
  if (teamId) room.chooseTeam(nickname, teamId);
  return { ...joined.player };
}

const state = () => room.toState();
const game = () => state().game as CatenaState;
const answer = () => hiddenWord(state());
const guess = (nickname: string, text: string) => room.guess(nickname, game().index, text);
const team = (id: TeamId) => game().teams!.find((t) => t.teamId === id)!;
const pointsOf = (nickname: string) => game().standings.find((s) => s.nickname === nickname)!.score;
const own = (nickname: string) => {
  const move = room.ownMove(ids[nickname]);
  if (move?.kind !== 'catena') throw new Error('No catena move');
  return move;
};

function guessWrong(nicknames: string[], times: number) {
  for (let i = 0; i < times; i++) {
    expect(guess(nicknames[i % nicknames.length], `sbagliata${'x'.repeat(i)}`)).toMatchObject({ outcome: 'wrong' });
    vi.advanceTimersByTime(500);
  }
}

describe('shared guesses', () => {
  it('gives letters, errors and tried words to the whole team, and to nobody else', () => {
    guess('Anna', ' Città ');
    expect(own('Aldo')).toEqual(own('Anna'));
    expect(own('Aldo')).toMatchObject({ prefix: answer().slice(0, 2).toUpperCase(), wrong: 1, tried: ['Città'] });
    expect(own('Bruno')).toMatchObject({ prefix: answer()[0].toUpperCase(), wrong: 0, tried: [] });
    expect(wordAt(state())).toMatchObject({ prefix: answer()[0].toUpperCase(), wrongGuesses: 1, teamWrong: { a: 1, b: 0 } });
  });

  it('never puts the tried words in the state sent to everyone', () => {
    guess('Anna', 'zzzquesta');
    expect(JSON.stringify(state())).not.toContain('zzzquesta');
    expect(leaksWord(JSON.stringify(state()), answer())).toBe(false);
  });

  it('does not charge a word a teammate already tried, but charges the other team', () => {
    guess('Anna', 'sbagliata');
    expect(guess('Aldo', 'SBAGLIATA')).toMatchObject({ outcome: 'repeated', own: { wrong: 1 } });
    expect(guess('Bruno', 'sbagliata')).toMatchObject({ outcome: 'wrong', own: { wrong: 1 } });
  });

  it('lets teammates guess at the same moment', () => {
    expect(guess('Anna', 'prima')).toMatchObject({ outcome: 'wrong' });
    expect(guess('Anna', 'seconda')).toBe('TOO_FAST');
    expect(guess('Aldo', 'seconda')).toMatchObject({ outcome: 'wrong', own: { wrong: 2 } });
  });

  it('stops the whole team after 12 wrong guesses, and lets the other one go on', () => {
    guessWrong(['Anna', 'Aldo'], 12);
    for (const name of ['Anna', 'Aldo']) {
      expect(own(name)).toMatchObject({ isBlocked: true, wrong: 12 });
      expect(own(name).prefix).toHaveLength(maxShownLetters(answer().length));
      expect(guess(name, answer())).toBe('NOT_ALLOWED');
    }
    expect(game().step).toBe('word');
    expect(guess('Bea', answer())).toMatchObject({ outcome: 'right' });
    expect(team('b').gained).toBeGreaterThan(0);
  });

  it('reveals when both teams are out of guesses', () => {
    guessWrong(['Anna', 'Aldo'], 12);
    guessWrong(['Bruno', 'Bea'], 12);
    expect(game().step).toBe('reveal');
    expect(game().teams!.map((t) => t.gained)).toEqual([0, 0]);
  });

  it('does not wait for a team that is offline', () => {
    room.markOffline('Bruno');
    room.markOffline('Bea');
    vi.advanceTimersByTime(4_000);
    guessWrong(['Anna', 'Aldo'], 12);
    expect(game().step).toBe('reveal');
  });

  it('starts every word with nothing tried', () => {
    guess('Anna', 'sbagliata');
    room.skipTimer();
    room.next();
    expect(own('Anna')).toMatchObject({ wrong: 0, tried: [] });
    expect(wordAt(state()).teamWrong).toEqual({ a: 0, b: 0 });
  });

  it('brings a late or returning player up to date', () => {
    guess('Anna', 'sbagliata');
    room.removeBySocket('Aldo');
    join('Dino');
    expect(state().players.at(-1)!.teamId).toBe('a');
    expect(own('Dino')).toMatchObject({ wrong: 1, tried: ['sbagliata'] });
  });
});

describe('the race', () => {
  it('ends the word at the first right guess, with points for that team only', () => {
    expect(guess('Bruno', answer())).toMatchObject({ outcome: 'right' });
    expect(game().step).toBe('reveal');
    expect(team('b')).toMatchObject({ gained: 1500, score: 1500, rank: 1 });
    expect(team('a')).toMatchObject({ gained: 0, score: 0, rank: 2 });
  });

  it('counts only the first of two right guesses', () => {
    const { index } = game();
    const word = answer();
    room.guess('Anna', index, word);
    expect(room.guess('Bruno', index, word)).toBe('NOT_ALLOWED');
    expect(team('b').score).toBe(0);
  });

  it('charges the errors of the whole team to whoever solves it', () => {
    guess('Anna', 'prima');
    guess('Aldo', 'seconda');
    guess('Bruno', 'terza');
    vi.advanceTimersByTime(500);
    guess('Anna', answer());
    expect(team('a').gained).toBe(1000 - 200 + Math.round(500 * (29.5 / 30)));
  });

  it('credits the solver for the MVP', () => {
    guess('Aldo', answer());
    expect([pointsOf('Aldo'), pointsOf('Anna')]).toEqual([1500, 0]);
    expect(team('a').score).toBe(1500);
  });

  it('keeps the solution up for 4 seconds, whoever guessed it', () => {
    const { words } = (guess('Anna', answer()), game() as Extract<CatenaState, { step: 'reveal' }>);
    expect(words).toHaveLength(3);
    vi.advanceTimersByTime(3_999);
    expect(game().step).toBe('reveal');
    vi.advanceTimersByTime(1);
    expect(game()).toMatchObject({ step: 'word', index: 1 });

    room.skipTimer();
    vi.advanceTimersByTime(3_999);
    expect(game().step).toBe('reveal');
    vi.advanceTimersByTime(1);
    expect(game()).toMatchObject({ step: 'word', index: 2 });
  });

  it('plays to the end', () => {
    for (let i = 0; i < 5; i++) {
      guess(i < 2 ? 'Anna' : 'Bruno', answer());
      room.next();
    }
    expect(game()).toMatchObject({ step: 'finished', teams: [{ teamId: 'b', score: 4500 }, { teamId: 'a', score: 3000 }] });
  });
});
