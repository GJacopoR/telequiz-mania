import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FILO_CLUE_POINTS, FILO_REVEAL_SECONDS, MAX_WRONG_GUESSES, type FiloState, type TeamId } from '@telequiz/shared';
import { Room } from '../src/room';
import { clueAt, threadAt } from './helpers';

let room: Room;
const ids: Record<string, string> = {};

// Anna and Aldo against Bruno and Bea. Each player's socket id is their nickname.
beforeEach(() => {
  vi.useFakeTimers();
  room = new Room(() => {});
  room.selectGame('filo');
  room.setMode('squadre');
  room.setSettings({ isRace: true, waitsForVoice: false });
  for (const [nickname, teamId] of [['Anna', 'a'], ['Aldo', 'a'], ['Bruno', 'b'], ['Bea', 'b']] as const) {
    const joined = room.join(room.code, nickname, nickname);
    if (!joined.ok) throw new Error(joined.error);
    ids[nickname] = joined.player.id;
    room.chooseTeam(nickname, teamId);
  }
  room.setMatchLength(5);
  room.startGame();
});

afterEach(() => vi.useRealTimers());

const state = () => room.toState();
const game = () => state().game as FiloState;
const answer = () => threadAt(state()).word;
const guess = (nickname: string, text: string) => room.guess(nickname, game().index, text);
const team = (id: TeamId) => game().teams!.find((t) => t.teamId === id)!;
const own = (nickname: string) => {
  const move = room.ownMove(ids[nickname]);
  if (move?.kind !== 'filo') throw new Error('No filo move');
  return move;
};

let wrongCount = 0;
function guessWrong(nicknames: string[], times: number) {
  for (let i = 0; i < times; i++) {
    expect(guess(nicknames[i % nicknames.length], `sbagliata${'x'.repeat(wrongCount++)}`)).toMatchObject({ outcome: 'wrong' });
    vi.advanceTimersByTime(500);
  }
}

describe('shared guesses', () => {
  it('gives errors and tried words to the whole team, and to nobody else', () => {
    guess('Anna', ' Città ');
    expect(own('Aldo')).toEqual({ ...own('Anna'), myWrong: 0 });
    expect(own('Aldo')).toMatchObject({ wrong: 1, tried: ['Città'] });
    expect(own('Bruno')).toMatchObject({ wrong: 0, tried: [] });
    expect(clueAt(state())).toMatchObject({ wrongGuesses: 1, teamWrong: { a: 1, b: 0 } });
    expect(JSON.stringify(state())).not.toContain('Città');
  });

  it(`stops the whole team after ${MAX_WRONG_GUESSES} wrong guesses, and lets the other one go on`, () => {
    guessWrong(['Anna', 'Aldo'], MAX_WRONG_GUESSES);
    expect(own('Aldo').isBlocked).toBe(true);
    expect(guess('Aldo', answer())).toBe('NOT_ALLOWED');
    expect(guess('Bruno', answer())).toMatchObject({ outcome: 'right' });
  });
});

describe('the race', () => {
  it('ends the word at the first right guess, with the points for that team only', () => {
    room.hint();
    guess('Bea', answer());
    expect(game().step).toBe('reveal');
    expect(team('b').gained).toBe(FILO_CLUE_POINTS[1]);
    expect(team('a').gained).toBe(0);
  });

  it('gives each member a free error of their own', () => {
    guessWrong(['Anna', 'Aldo'], 2);
    expect(own('Aldo')).toMatchObject({ wrong: 2, charged: 0, myWrong: 1 });
    guess('Aldo', answer());
    expect(team('a').gained).toBe(FILO_CLUE_POINTS[0]);
  });

  it('charges the other errors of the whole team to whoever solves it', () => {
    guessWrong(['Anna'], 3);
    expect(own('Aldo')).toMatchObject({ wrong: 3, charged: 2, myWrong: 0 });
    // The first one of Aldo is still free.
    guessWrong(['Aldo'], 1);
    expect(own('Aldo')).toMatchObject({ wrong: 4, charged: 2, myWrong: 1 });
    guess('Aldo', answer());
    expect(team('a').gained).toBe(FILO_CLUE_POINTS[0] - 200);
  });

  it(`keeps the solution up for ${FILO_REVEAL_SECONDS} seconds, as in solo`, () => {
    guess('Anna', answer());
    vi.advanceTimersByTime(FILO_REVEAL_SECONDS * 1000 - 1);
    expect(game().step).toBe('reveal');
    vi.advanceTimersByTime(1);
    expect(game().step).toBe('clue');
  });
});
