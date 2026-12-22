import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Room } from '../src/room';

// These tests count on the usual reveal, which a curiosity makes longer.
vi.mock('../src/bank/quiz.json', async (load) => {
  const { default: bank } = await load<{ default: { curiosita?: string }[] }>();
  return { default: bank.map(({ curiosita: _, ...question }) => question) };
});

let room: Room;

// As in the socket server, every change is followed by a refresh.
const act = <T>(action: () => T) => {
  const result = action();
  room.refreshAuto();
  return result;
};
const build = (saved?: ConstructorParameters<typeof Room>[1]) => (room = new Room(() => room.refreshAuto(), saved));

beforeEach(() => {
  vi.useFakeTimers();
  build();
});

afterEach(() => vi.useRealTimers());

const state = () => room.toState();
const step = () => state().game?.step;
const wait = (ms: number) => vi.advanceTimersByTime(ms);

function join(nickname: string) {
  const joined = act(() => room.join(room.code, nickname, nickname));
  if (!joined.ok) throw new Error(joined.error);
  return { ...joined.player };
}

function start(isAuto = true) {
  join('Anna');
  act(() => room.setMatchLength(5));
  act(() => room.setAuto(isAuto));
  expect(act(() => room.startGame())).toBe(true);
}

// Gets to the first leaderboard of a quiz.
function toLeaderboard() {
  wait(20_000);
  wait(6_000);
  expect(step()).toBe('leaderboard');
}

describe('auto mode', () => {
  it('is off by default, so the host decides when to go on', () => {
    start(false);
    expect(state()).toMatchObject({ isAuto: false, autoNext: null });
    toLeaderboard();
    wait(3_600_000);
    expect(step()).toBe('leaderboard');
  });

  it('leaves a leaderboard after 9 seconds', () => {
    start();
    expect(state().autoNext).toBeNull();
    toLeaderboard();
    expect(state().autoNext).toMatchObject({ durationMs: 9_000, endsAt: Date.now() + 9_000, serverNow: Date.now() });
    wait(8_999);
    expect(step()).toBe('leaderboard');
    wait(1);
    expect(state()).toMatchObject({ game: { step: 'question', index: 1 }, autoNext: null });
  });

  it('stays 2 seconds longer, once, when Telio adds a joke', () => {
    start();
    toLeaderboard();
    expect(act(() => room.extendAuto())).toBe(true);
    expect(act(() => room.extendAuto())).toBe(false);
    expect(state().autoNext).toMatchObject({ durationMs: 11_000, endsAt: Date.now() + 11_000 });
    wait(10_999);
    expect(step()).toBe('leaderboard');
    wait(1);
    expect(step()).toBe('question');
    expect(act(() => room.extendAuto())).toBe(false);
  });

  it.each(['quiz', 'catena'] as const)('plays a whole match of %s by itself, and stays on the final podium', (gameId) => {
    act(() => room.selectGame(gameId));
    start();
    wait(400_000);
    expect(step()).toBe('finished');
    expect(state().autoNext).toBeNull();
    wait(3_600_000);
    expect(step()).toBe('finished');
  });

  it('plays a whole tournament by itself', () => {
    act(() => room.setFormat('torneo'));
    start();
    const screens: string[] = [];
    for (let i = 0; i < 1_200; i++) {
      const { tournament, game, autoNext } = state();
      const screen = `${tournament!.step} ${game?.step === 'finished' ? 'podium' : ''}`.trim();
      if (autoNext && game?.step !== 'leaderboard' && screens.at(-1) !== `${screen} ${autoNext.durationMs}`) screens.push(`${screen} ${autoNext.durationMs}`);
      wait(1_000);
    }
    expect(screens).toEqual([
      'match podium 12000', 'standings 14000', 'match podium 12000', 'standings 14000', 'match podium 12000',
    ]);
    expect(state()).toMatchObject({ game: null, autoNext: null, tournament: { step: 'finished', played: 3 } });
  });

  it('can be switched at any time', () => {
    start(false);
    toLeaderboard();
    wait(60_000);
    act(() => room.setAuto(true));
    wait(5_000);
    act(() => room.setAuto(false));
    expect(state().autoNext).toBeNull();
    wait(60_000);
    expect(state().game).toMatchObject({ step: 'leaderboard', index: 0 });
    act(() => room.setAuto(true));
    wait(9_000);
    expect(step()).toBe('question');
  });

  it('does not skip a screen when the host goes on by hand', () => {
    start();
    toLeaderboard();
    wait(8_000);
    act(() => room.next());
    wait(5_000);
    expect(state().game).toMatchObject({ step: 'question', index: 1 });
  });

  it('does not start again because someone joins or leaves', () => {
    start();
    toLeaderboard();
    const { endsAt } = state().autoNext!;
    wait(4_000);
    join('Bruno');
    act(() => room.removeBySocket('Bruno'));
    expect(state().autoNext!.endsAt).toBe(endsAt);
  });

  it('waits while nobody is connected', () => {
    join('Bruno');
    start();
    const { token } = { ...join('Carla') };
    toLeaderboard();
    for (const name of ['Anna', 'Bruno', 'Carla']) act(() => room.markOffline(name));
    expect(state().autoNext).toBeNull();
    wait(600_000);
    expect(step()).toBe('leaderboard');
    act(() => room.resume(token, 'Carla'));
    wait(9_000);
    expect(step()).toBe('question');
  });

  it('waits for both teams before the next game', () => {
    join('Bruno');
    act(() => room.setMode('squadre'));
    act(() => room.setFormat('torneo'));
    start();
    const { token } = room.toSnapshot()!.players.find((p) => p.nickname === 'Bruno')!;
    while (state().game) {
      room.skipTimer();
      act(() => room.next());
    }
    expect(state()).toMatchObject({ tournament: { step: 'standings' }, autoNext: { durationMs: 14_000 } });
    act(() => room.markOffline('Bruno'));
    expect(state().autoNext).toBeNull();
    wait(600_000);
    act(() => room.resume(token, 'Bruno'));
    wait(14_000);
    expect(step()).toBe('word');
  });

  it('stops when the host ends the match', () => {
    start();
    toLeaderboard();
    act(() => room.backToLobby());
    expect(state()).toMatchObject({ phase: 'lobby', autoNext: null, isAuto: true });
    wait(60_000);
    expect(state().phase).toBe('lobby');
  });

  it('is still on after a restart, and goes on once a player is back', () => {
    act(() => room.setFormat('torneo'));
    start();
    const { token } = room.toSnapshot()!.players[0];
    build(JSON.parse(JSON.stringify(room.toSnapshot())));
    room.refreshAuto();
    expect(state()).toMatchObject({ isAuto: true, autoNext: null });
    act(() => room.resume(token, 'Anna'));
    wait(14_000);
    expect(step()).toBe('question');
  });

  it('refuses anything but true or false', () => {
    expect(room.setAuto('yes' as never)).toBe(false);
    expect(state().isAuto).toBe(false);
  });
});
