import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Room } from '../src/room';
import { correctChoice, hiddenWord, threadAt } from './helpers';

let room: Room;

const act = <T>(action: () => T) => {
  const result = action();
  room.refreshAuto();
  return result;
};

beforeEach(() => {
  vi.useFakeTimers();
  room = new Room(() => room.refreshAuto());
  room.join(room.code, 'Anna', 'anna');
});

afterEach(() => vi.useRealTimers());

const state = () => room.toState();
const intro = () => state().intro;
const finish = (isSkipped = false) => expect(act(() => room.endIntro(intro()!.id, isSkipped))).toBe(true);

function playToPodium() {
  while (state().game!.step !== 'finished') {
    const { step, index } = state().game!;
    if (step === 'question') room.answer('anna', index, correctChoice(state()));
    if (step === 'word') room.guess('anna', index, hiddenWord(state()));
    if (step === 'clue') room.guess('anna', index, threadAt(state()).word);
    room.skipTimer();
    room.next();
  }
}

describe('with Telio off', () => {
  it('starts the game at once', () => {
    room.startGame();
    expect(intro()).toBeNull();
    expect(state().game!.step).toBe('question');
  });
});

describe('the opening of a single game', () => {
  beforeEach(() => room.setPresenter('tv', true));

  it('comes before the game, with no timer running, and explains it', () => {
    room.startGame();
    expect(intro()).toMatchObject({ kind: 'opening', gameId: 'quiz', lineup: null, number: null });
    expect(state()).toMatchObject({ phase: 'playing', game: null });
    expect(room.setMode('squadre')).toBe(false);
    vi.advanceTimersByTime(30_000);
    expect(state().game).toBeNull();

    finish();
    const game = state().game!;
    expect(game.step).toBe('question');
    if (game.step === 'question') expect(game.endsAt! - Date.now()).toBe(game.durationMs);
  });

  it('says whether the quiz has a time limit', () => {
    room.startGame();
    expect(intro()).toMatchObject({ isTimed: true });
    room.backToLobby();
    room = new Room(() => room.refreshAuto());
    room.join(room.code, 'Anna', 'anna');
    room.setPresenter('tv', true);
    room.setMatchLength(20);
    room.startGame();
    expect(intro()).toMatchObject({ kind: 'opening', gameId: 'quiz', isTimed: false });
  });

  it('is said once per session: not on a rematch, not after going back to the lobby', () => {
    room.startGame();
    finish();
    playToPodium();
    expect(room.playAgain()).toBe(true);
    expect(intro()).toBeNull();
    room.backToLobby();
    room.startGame();
    expect(intro()).toBeNull();
  });

  it('is followed by the rules of another game the first time it is played', () => {
    room.startGame();
    finish();
    room.backToLobby();
    room.selectGame('filo');
    room.startGame();
    expect(intro()).toMatchObject({ kind: 'rules', gameId: 'filo', number: null });
    finish(true);
    expect(state().game!.kind).toBe('filo');
  });

  it('ignores the end of an intro that is no longer on screen', () => {
    room.startGame();
    const { id } = intro()!;
    expect(room.endIntro(id + 1, false)).toBe(false);
    expect(room.endIntro(id, 'yes' as unknown as boolean)).toBe(false);
    finish();
    expect(room.endIntro(id, false)).toBe(false);
  });

  it('never holds the game for longer than 40 seconds', () => {
    room.startGame();
    vi.advanceTimersByTime(40_000);
    expect(intro()).toBeNull();
    expect(state().game!.step).toBe('question');
  });

  it('ends when no screen can speak any more, and waits while one still can', () => {
    room.setPresenter('tv2', true);
    room.startGame();
    room.setPresenter('tv', false);
    expect(intro()).not.toBeNull();
    room.setPresenter('tv2', false);
    expect(intro()).toBeNull();
    expect(state().game).not.toBeNull();
  });

  it('is dropped with the match, and its timer with it', () => {
    room.startGame();
    room.backToLobby();
    vi.advanceTimersByTime(60_000);
    expect(state()).toMatchObject({ phase: 'lobby', intro: null, game: null });
  });
});

describe('in a tournament', () => {
  beforeEach(() => {
    room.setPresenter('tv', true);
    room.setFormat('torneo');
    room.setLineup([
      { gameId: 'catena', length: 5 },
      { gameId: 'quiz', length: 5 },
      { gameId: 'catena', length: 5 },
    ]);
  });

  it('introduces the lineup, then the rules of each game when it first starts', () => {
    act(() => room.setAuto(true));
    room.startGame();
    expect(intro()).toMatchObject({ kind: 'opening', lineup: ['catena', 'quiz', 'catena'] });
    expect(state().autoNext).toBeNull();
    expect(room.next()).toBe(false);
    finish();
    expect(intro()).toMatchObject({ kind: 'rules', gameId: 'catena', number: 1 });
    finish();

    playToPodium();
    act(() => room.next());
    vi.advanceTimersByTime(14_000);
    expect(intro()).toMatchObject({ kind: 'rules', gameId: 'quiz', number: 2 });
    vi.advanceTimersByTime(20_000);
    expect(state().game).toBeNull();
    finish();
    playToPodium();
    act(() => room.next());
    act(() => room.next());
    expect(intro()).toBeNull();
    expect(state().game!.kind).toBe('catena');
  });

  it('skips the rules of the first game with the opening', () => {
    room.startGame();
    finish(true);
    expect(intro()).toBeNull();
    expect(state().game!.kind).toBe('catena');
  });

  it('says nothing again after a restart', () => {
    room.startGame();
    finish(true);
    const restored = new Room(() => {}, JSON.parse(JSON.stringify(room.toSnapshot())));
    restored.setPresenter('tv', true);
    restored.join(restored.code, 'Anna', 'anna2');
    restored.next();
    expect(restored.toState().intro).toBeNull();
    expect(restored.toState().game).not.toBeNull();
  });
});
