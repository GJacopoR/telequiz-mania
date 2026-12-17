import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuizState, TeamId } from '@telequiz/shared';
import { Room } from '../src/room';
import { correctChoice, wrongChoice } from './helpers';

let room: Room;

beforeEach(() => {
  vi.useFakeTimers();
  room = new Room(() => {});
});

afterEach(() => vi.useRealTimers());

// Each player's socket id is their nickname.
function join(nickname: string, teamId?: TeamId) {
  const joined = room.join(room.code, nickname, nickname);
  if (!joined.ok) throw new Error(joined.error);
  if (teamId) expect(room.chooseTeam(nickname, teamId)).toBe(true);
  return { ...joined.player };
}

const state = () => room.toState();
const teamIdOf = (nickname: string) => state().players.find((p) => p.nickname === nickname)!.teamId;
const sizes = () => (['a', 'b'] as const).map((id) => state().players.filter((p) => p.teamId === id).length);
const team = (id: TeamId) => state().game!.teams!.find((t) => t.teamId === id)!;
const pointsOf = (nickname: string) => state().game!.standings.find((s) => s.nickname === nickname)!.score;

const answer = (nickname: string, choice: number) => room.answer(nickname, (state().game as QuizState).index, choice);
const answerRight = (nickname: string) => answer(nickname, correctChoice(state()));
const answerWrong = (nickname: string) => answer(nickname, wrongChoice(state()));

// Anna and Aldo against Bruno.
function startTeams() {
  room.setMode('squadre');
  join('Anna', 'a');
  join('Aldo', 'a');
  join('Bruno', 'b');
  room.setMatchLength(5);
  expect(room.startGame()).toBe(true);
}

describe('mode', () => {
  it('is solo by default, with nobody in a team', () => {
    join('Anna');
    expect(state().mode).toBe('solo');
    expect(teamIdOf('Anna')).toBeNull();
    expect(room.chooseTeam('Anna', 'a')).toBe(false);
    room.startGame();
    expect(state().game!.teams).toBeNull();
  });

  it.each([2, 3, 5, 8])('splits %i players evenly, and clears the teams on the way back', (count) => {
    for (let i = 0; i < count; i++) join(`P${i}`);
    expect(room.setMode('squadre')).toBe(true);
    expect(Math.abs(sizes()[0] - sizes()[1])).toBeLessThanOrEqual(1);
    expect(sizes()[0] + sizes()[1]).toBe(count);
    room.setMode('solo');
    expect(sizes()).toEqual([0, 0]);
  });

  it('puts online players in both teams even when others are offline', () => {
    for (const name of ['Anna', 'Bruno', 'Carla', 'Dino']) join(name);
    room.markOffline('Anna');
    room.markOffline('Bruno');
    for (let i = 0; i < 20; i++) {
      room.setMode('squadre');
      expect(teamIdOf('Carla')).not.toBe(teamIdOf('Dino'));
      room.setMode('solo');
    }
  });

  it('keeps the teams when the same mode is chosen again', () => {
    room.setMode('squadre');
    for (const name of ['Anna', 'Bruno', 'Carla']) join(name, 'a');
    room.setMode('squadre');
    expect(sizes()).toEqual([3, 0]);
  });

  it('refuses unknown modes', () => {
    expect(room.setMode('altro' as never)).toBe(false);
    expect(state().mode).toBe('solo');
  });

  it('leaves out La Catena di Parole, and drops it if it was selected', () => {
    room.selectGame('catena');
    room.setMode('squadre');
    expect(state().selectedGame).toBe('quiz');
    expect(room.selectGame('catena')).toBe(false);
    room.setMode('solo');
    expect(room.selectGame('catena')).toBe(true);
  });
});

describe('choosing a team', () => {
  it('lets a player switch until the match starts', () => {
    room.setMode('squadre');
    join('Anna', 'a');
    join('Bruno', 'b');
    join('Carla', 'a');
    expect(room.chooseTeam('Carla', 'b')).toBe(true);
    expect(sizes()).toEqual([1, 2]);

    room.startGame();
    expect(room.chooseTeam('Carla', 'a')).toBe(false);
    expect(room.setMode('solo')).toBe(false);
    expect(teamIdOf('Carla')).toBe('b');

    room.backToLobby();
    expect(room.chooseTeam('Carla', 'a')).toBe(true);
  });

  it('refuses unknown teams and strangers', () => {
    room.setMode('squadre');
    join('Anna', 'a');
    expect(room.chooseTeam('Anna', 'c' as never)).toBe(false);
    expect(room.chooseTeam('nobody', 'b')).toBe(false);
    expect(teamIdOf('Anna')).toBe('a');
  });

  it('needs one connected player per team to start', () => {
    room.setMode('squadre');
    join('Anna', 'a');
    expect(room.startGame()).toBe(false);
    join('Bruno', 'b');
    room.markOffline('Bruno');
    expect(room.startGame()).toBe(false);
    join('Carla', 'b');
    expect(room.startGame()).toBe(true);
  });
});

describe('joining and coming back', () => {
  it('sends new and late players to the smaller team', () => {
    room.setMode('squadre');
    join('Anna', 'a');
    join('Bruno');
    expect(teamIdOf('Bruno')).toBe('b');
    join('Carla', 'b');
    room.startGame();
    join('Dino');
    expect(teamIdOf('Dino')).toBe('a');
  });

  it('counts only connected players when looking for the smaller team', () => {
    startTeams();
    room.markOffline('Anna');
    room.markOffline('Aldo');
    join('Carla');
    expect(teamIdOf('Carla')).toBe('a');
  });

  it('keeps the team after standby and when a nickname moves to a new phone', () => {
    room.setMode('squadre');
    const anna = join('Anna', 'a');
    join('Bruno', 'a');
    room.markOffline('Anna');
    room.resume(anna.token, 'Anna-2');
    expect(teamIdOf('Anna')).toBe('a');
    room.markOffline('Anna-2');
    expect(room.join(room.code, 'anna', 'new-phone').ok).toBe(true);
    expect(state().players[0].teamId).toBe('a');
  });
});

describe('quiz scoring', () => {
  it('gives each team the average of its members, and keeps personal points', () => {
    startTeams();
    answerRight('Anna');
    answerWrong('Aldo');
    answerRight('Bruno');
    expect(state().game!.step).toBe('reveal');
    expect(team('a')).toMatchObject({ gained: 750, score: 750, rank: 2 });
    expect(team('b')).toMatchObject({ gained: 1500, score: 1500, rank: 1 });
    expect([pointsOf('Anna'), pointsOf('Aldo'), pointsOf('Bruno')]).toEqual([1500, 0, 1500]);
  });

  it('counts 0 for a connected member who did not answer', () => {
    startTeams();
    answerRight('Anna');
    room.skipTimer();
    expect(team('a').gained).toBe(750);
    expect(team('b').gained).toBe(0);
  });

  it('leaves out a member who is offline without an answer', () => {
    startTeams();
    room.markOffline('Aldo');
    vi.advanceTimersByTime(4_000);
    answerRight('Anna');
    room.skipTimer();
    expect(team('a').gained).toBe(pointsOf('Anna'));
  });

  it('counts the answer of a member who then went offline', () => {
    startTeams();
    answerWrong('Aldo');
    room.markOffline('Aldo');
    vi.advanceTimersByTime(4_000);
    answerRight('Anna');
    room.skipTimer();
    expect(team('a').gained).toBe(Math.round(pointsOf('Anna') / 2));
  });

  it('counts a player who came in mid-question only if they answered', () => {
    startTeams();
    join('Carla');
    answerRight('Bruno');
    room.skipTimer();
    expect(team('b').gained).toBe(1500);

    room.next();
    answerRight('Bruno');
    room.skipTimer();
    expect(team('b').gained).toBe(750);
  });

  it('rounds the average to a whole number', () => {
    startTeams();
    answerRight('Anna');
    vi.advanceTimersByTime(40);
    answerRight('Aldo');
    room.skipTimer();
    expect(Number.isInteger(team('a').gained)).toBe(true);
    expect(team('a').gained).toBe(Math.round((pointsOf('Anna') + pointsOf('Aldo')) / 2));
  });

  it('keeps the points of a team whose members leave', () => {
    startTeams();
    answerRight('Bruno');
    room.skipTimer();
    room.removeBySocket('Bruno');
    expect(team('b').score).toBe(1500);
    room.next();
    room.skipTimer();
    expect(team('b')).toMatchObject({ score: 1500, gained: 0 });
  });

  it('shows no gains while a question is open', () => {
    startTeams();
    const before = JSON.stringify(state().game!.teams);
    answerRight('Anna');
    expect(JSON.stringify(state().game!.teams)).toBe(before);
    room.skipTimer();
    room.next();
    expect(team('a')).toMatchObject({ gained: 0, score: 750 });
  });

  it('shares the first place when the teams are level', () => {
    startTeams();
    room.skipTimer();
    expect(state().game!.teams!.map((t) => t.rank)).toEqual([1, 1]);
  });

  it('adds up every question, and starts again from zero with the same teams', () => {
    startTeams();
    for (let i = 0; i < 5; i++) {
      answerRight('Anna');
      answerRight('Aldo');
      answerWrong('Bruno');
      room.next();
    }
    expect(state().game!.step).toBe('finished');
    expect(team('a').score).toBe(7500);
    expect(team('b').score).toBe(0);
    room.playAgain();
    expect(team('a').score).toBe(0);
    expect(teamIdOf('Anna')).toBe('a');
  });

  it('goes back to the lobby instead of replaying with an empty team', () => {
    startTeams();
    for (let i = 0; i < 5; i++) {
      room.skipTimer();
      room.next();
    }
    room.removeBySocket('Bruno');
    expect(room.playAgain()).toBe(false);
    expect(state()).toMatchObject({ phase: 'lobby', mode: 'squadre' });
  });
});
