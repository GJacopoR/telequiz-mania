import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, FILO_CLUE_POINTS, UNTIMED_QUIZ_LENGTH, type PlayableGameId, type Settings, type TeamId } from '@telequiz/shared';
import { Room } from '../src/room';
import { correctChoice, hiddenWord, quizAt, threadAt, wordAt, wrongChoice } from './helpers';

let room: Room;
let updates = 0;

beforeEach(() => {
  vi.useFakeTimers();
  updates = 0;
  room = new Room(() => updates++);
});

afterEach(() => vi.useRealTimers());

const TEAMS = { Anna: 'a', Aldo: 'a', Bruno: 'b', Bea: 'b' } as const;
const SOLO = { Anna: null, Bruno: null, Carla: null };

// Each player's socket id is their nickname.
function start(gameId: PlayableGameId, players: Record<string, TeamId | null>, settings: Partial<Settings> = {}, length = 5) {
  room.selectGame(gameId);
  room.setMode(Object.values(players).some(Boolean) ? 'squadre' : 'solo');
  for (const [nickname, teamId] of Object.entries(players)) {
    expect(room.join(room.code, nickname, nickname).ok).toBe(true);
    if (teamId) room.chooseTeam(nickname, teamId);
  }
  expect(room.setMatchLength(length)).toBe(true);
  expect(room.setSettings({ ...DEFAULT_SETTINGS, ...settings })).toBe(true);
  expect(room.startGame()).toBe(true);
}

const state = () => room.toState();
const game = () => state().game!;
const word = () => (game().kind === 'catena' ? hiddenWord(state()) : threadAt(state()).word);
const guess = (nickname: string, text: string) => room.guess(nickname, game().index, text);
const answer = (nickname: string, isRight: boolean) => room.answer(nickname, game().index, (isRight ? correctChoice : wrongChoice)(state()));
const gained = () => (['a', 'b'] as const).map((id) => game().teams!.find((t) => t.teamId === id)!.gained);
const scores = () => Object.fromEntries(game().standings.map((s) => [s.nickname, s.score]));
const own = (nickname: string) => room.ownMove(state().players.find((p) => p.nickname === nickname)!.id);

describe('the settings', () => {
  it('let everyone answer, without waiting for Telio, until the host says otherwise', () => {
    expect(state().settings).toEqual({ isRace: false, waitsForVoice: false });
    expect(room.setSettings({ isRace: true, waitsForVoice: true })).toBe(true);
    expect(state().settings).toEqual({ isRace: true, waitsForVoice: true });
  });

  it.each([null, {}, { isRace: true }, { isRace: 'yes', waitsForVoice: false }])('refuse %j', (settings) => {
    expect(room.setSettings(settings)).toBe(false);
    expect(state().settings).toEqual(DEFAULT_SETTINGS);
  });

  it('never change who scores during a match, and stay for the next one', () => {
    start('quiz', SOLO, { isRace: true });
    expect(room.setSettings(DEFAULT_SETTINGS)).toBe(false);
    expect(room.setSettings({ isRace: false, waitsForVoice: true })).toBe(false);
    expect(state().settings).toEqual({ isRace: true, waitsForVoice: false });
    room.backToLobby();
    expect(state().settings.isRace).toBe(true);
  });

  it('hold for every game of a tournament, also after a restart', () => {
    room.join(room.code, 'Anna', 'Anna');
    room.setFormat('torneo');
    room.setSettings({ isRace: true, waitsForVoice: false });
    room.startGame();
    expect(game().isRace).toBe(true);
    const restored = new Room(() => {}, JSON.parse(JSON.stringify(room.toSnapshot())));
    expect(restored.toState().settings).toEqual({ isRace: true, waitsForVoice: false });
  });
});

describe('teams where everyone answers', () => {
  it('go on after the first right word, and score the average by the time each one took', () => {
    start('catena', TEAMS);
    vi.advanceTimersByTime(3_000);
    guess('Bruno', word());
    vi.advanceTimersByTime(2_000);
    guess('Anna', word());
    vi.advanceTimersByTime(15_000);
    expect(game().step).toBe('word');
    guess('Aldo', word());
    expect(wordAt(state()).solvedIds).toHaveLength(3);
    // Bea never finds it.
    vi.advanceTimersByTime(10_000);
    expect(game().step).toBe('reveal');
    expect(scores()).toEqual({ Bruno: 1450, Anna: 1417, Aldo: 1167, Bea: 0 });
    expect(gained()).toEqual([1292, 725]);
  });

  it('end the word when everyone present has found it, and explain it for as long as in solo', () => {
    start('catena', TEAMS);
    room.markOffline('Bea');
    vi.advanceTimersByTime(4_000);
    for (const name of ['Anna', 'Aldo', 'Bruno']) guess(name, word());
    expect(game().step).toBe('reveal');
    vi.advanceTimersByTime(5_999);
    expect(game().step).toBe('reveal');
    vi.advanceTimersByTime(1);
    expect(game().step).toBe('word');
  });

  it.each(['catena', 'filo'] as const)('keep errors and tried words to each player, in %s', (gameId) => {
    start(gameId, TEAMS);
    for (let i = 0; i < 12; i++) {
      expect(guess('Anna', `sbagliata${'x'.repeat(i)}`)).toMatchObject({ outcome: 'wrong' });
      vi.advanceTimersByTime(500);
    }
    expect(own('Anna')).toMatchObject({ isBlocked: true, wrong: 12 });
    expect(own('Aldo')).toMatchObject({ isBlocked: false, wrong: 0, tried: [] });
    expect(game()).toMatchObject({ teamWrong: null, wrongGuesses: 12 });
    expect(guess('Aldo', 'sbagliata')).toMatchObject({ outcome: 'wrong', own: { wrong: 1 } });
  });

  it('score il Filo by the clues each one needed', () => {
    start('filo', TEAMS);
    guess('Anna', word());
    guess('Bruno', word());
    room.hint();
    guess('Aldo', word());
    room.skipTimer();
    expect(gained()).toEqual([(FILO_CLUE_POINTS[0] + FILO_CLUE_POINTS[1]) / 2, FILO_CLUE_POINTS[0] / 2]);
  });
});

describe('a race', () => {
  it.each(['catena', 'filo'] as const)('ends the word at the first right guess also in solo, in %s', (gameId) => {
    start(gameId, SOLO, { isRace: true });
    guess('Carla', 'sbagliata');
    expect(own('Anna')).toMatchObject({ wrong: 0, tried: [] });
    const { index } = game();
    const found = word();
    guess('Bruno', found);
    expect(game().step).toBe('reveal');
    expect(room.guess('Anna', index, found)).toBe('NOT_ALLOWED');
    expect(scores()).toEqual({ Bruno: gameId === 'catena' ? 1500 : FILO_CLUE_POINTS[0], Anna: 0, Carla: 0 });
  });

  it('ends a question at the first right answer, and leaves out only whoever was wrong', () => {
    start('quiz', SOLO, { isRace: true });
    const right = correctChoice(state());
    answer('Anna', false);
    expect(game().step).toBe('question');
    // The first answer is the one that counts.
    expect(room.answer('Anna', 0, right)).not.toBe(right);
    vi.advanceTimersByTime(10_000);
    answer('Bruno', true);
    expect(quizAt(state(), 'reveal').results.map((r) => r.points)).toEqual([0, 1250, 0]);
    expect(room.answer('Carla', 0, right)).toBeNull();
  });

  it('ends a question when everyone was wrong, or when the time is over', () => {
    start('quiz', SOLO, { isRace: true });
    for (const name of Object.keys(SOLO)) answer(name, false);
    expect(quizAt(state(), 'reveal').results.every((r) => r.points === 0)).toBe(true);
    room.next();
    room.next();
    answer('Anna', false);
    vi.advanceTimersByTime(20_000);
    expect(game().step).toBe('reveal');
  });

  it('lets a team go on after a wrong answer, and gives it all the points of the first right one', () => {
    start('quiz', TEAMS, { isRace: true });
    answer('Anna', false);
    answer('Bruno', false);
    expect(game().step).toBe('question');
    answer('Aldo', true);
    expect(gained()).toEqual([1500, 0]);
    expect(scores()).toMatchObject({ Aldo: 1500, Anna: 0 });
  });

  it('gives one point to the first in the quiz without a time limit', () => {
    start('quiz', TEAMS, { isRace: true }, UNTIMED_QUIZ_LENGTH);
    answer('Bea', true);
    expect(gained()).toEqual([0, 1]);
  });
});

describe('waiting for Telio', () => {
  const reading = () => quizAt(state(), 'question').isReading;

  function startReading(length = 5) {
    room.setPresenter('tv', true);
    start('quiz', SOLO, { waitsForVoice: true }, length);
    room.endIntro(state().intro!.id, true);
  }

  it('refuses answers while he reads, then gives everyone the whole time', () => {
    startReading();
    expect(quizAt(state(), 'question')).toMatchObject({ isReading: true, endsAt: null, durationMs: null, isTimed: true });
    expect(answer('Anna', true)).toBeNull();
    vi.advanceTimersByTime(5_000);
    expect(room.endReading(0)).toBe(true);
    expect(reading()).toBe(false);
    expect(quizAt(state(), 'question').endsAt! - Date.now()).toBe(20_000);
    answer('Anna', true);
    expect(quizAt(state(), 'question').answeredIds).toHaveLength(1);
    vi.advanceTimersByTime(20_000);
    expect(quizAt(state(), 'reveal').results[0].points).toBe(1500);
  });

  it('waits at every question, and ignores the end of an earlier one', () => {
    startReading();
    room.endReading(0);
    expect(room.endReading(0)).toBe(false);
    room.skipTimer();
    room.next();
    room.next();
    expect(reading()).toBe(true);
    expect(room.endReading(0)).toBe(false);
    expect(room.endReading('1' as never)).toBe(false);
    expect(reading()).toBe(true);
    expect(room.endReading(1)).toBe(true);
  });

  it('never waits for long, even if the voice never says it is over', () => {
    startReading();
    updates = 0;
    // The longest question has 100 characters.
    vi.advanceTimersByTime(17_000);
    expect(reading()).toBe(false);
    expect(updates).toBe(1);
  });

  it('stops waiting as soon as Telio is turned off, and does not wait at the next question', () => {
    startReading();
    room.setPresenter('tv', false);
    expect(reading()).toBe(false);
    room.skipTimer();
    room.next();
    room.next();
    expect(reading()).toBe(false);
  });

  it('can be turned on during a match, from the next question, and off at once', () => {
    room.setPresenter('tv', true);
    start('quiz', SOLO);
    room.endIntro(state().intro!.id, true);
    expect(room.setSettings({ isRace: false, waitsForVoice: true })).toBe(true);
    expect(reading()).toBe(false);
    room.skipTimer();
    room.next();
    room.next();
    expect(reading()).toBe(true);
    expect(answer('Anna', true)).toBeNull();
    expect(room.setSettings(DEFAULT_SETTINGS)).toBe(true);
    expect(quizAt(state(), 'question')).toMatchObject({ isReading: false, durationMs: 20_000 });
    expect(answer('Anna', true)).not.toBeNull();
  });

  it('leaves the quiz without a time limit open once he has finished', () => {
    startReading(UNTIMED_QUIZ_LENGTH);
    expect(answer('Anna', true)).toBeNull();
    room.endReading(0);
    vi.advanceTimersByTime(3_600_000);
    expect(quizAt(state(), 'question')).toMatchObject({ isReading: false, endsAt: null });
    expect(answer('Anna', true)).not.toBeNull();
  });

  it('does nothing with Telio off, or when nobody asked for it', () => {
    start('quiz', SOLO, { waitsForVoice: true });
    expect(reading()).toBe(false);
    room.backToLobby();
    room.setSettings(DEFAULT_SETTINGS);
    room.setPresenter('tv', true);
    room.startGame();
    room.endIntro(state().intro!.id, true);
    expect(reading()).toBe(false);
  });

  it('goes with a race: the first right answer after the reading wins', () => {
    room.setPresenter('tv', true);
    start('quiz', SOLO, { isRace: true, waitsForVoice: true });
    room.endIntro(state().intro!.id, true);
    expect(answer('Bruno', true)).toBeNull();
    room.endReading(0);
    answer('Anna', true);
    expect(game().step).toBe('reveal');
    expect(scores()).toEqual({ Anna: 1500, Bruno: 0, Carla: 0 });
  });
});
