import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LineupEntry, QuizState, Standing, TeamId, TeamStanding } from '@telequiz/shared';
import { Room } from '../src/room';
import { Tournament } from '../src/tournament';
import { correctChoice, hiddenWord, wrongChoice } from './helpers';

const QUIZ: LineupEntry = { gameId: 'quiz', length: 5 };
const CATENA: LineupEntry = { gameId: 'catena', length: 5 };

describe('points', () => {
  const rankOf = (scores: number[], score: number) => 1 + scores.filter((s) => s > score).length;
  const players = (names: string, teamId: TeamId | null = null) =>
    [...names].map((id) => ({ id, nickname: id, connected: true, teamId }));
  const solo = (scores: Record<string, number>) => ({
    standings: Object.entries(scores).map(
      ([id, score]): Standing => ({ playerId: id, nickname: id, score, rank: rankOf(Object.values(scores), score) }),
    ),
    teams: null,
  });
  const versus = (a: number, b: number) => ({
    ...solo({}),
    teams: [
      { teamId: 'a', score: a, rank: a >= b ? 1 : 2, gained: 0 },
      { teamId: 'b', score: b, rank: b >= a ? 1 : 2, gained: 0 },
    ] as TeamStanding[],
  });
  const table = (tournament: Tournament, names: string) =>
    Object.fromEntries(tournament.toState(players(names), false).standings.map((s) => [s.playerId, [s.score, s.rank]]));
  const teamTable = (tournament: Tournament) =>
    Object.fromEntries(tournament.toState(players('X', 'a'), false).teams!.map((t) => [t.teamId, [t.score, t.rank]]));

  it('gives 10, 7, 5, 3, 2, then 1 each', () => {
    const tournament = new Tournament([QUIZ, QUIZ]);
    tournament.record(solo({ A: 700, B: 600, C: 500, D: 400, E: 300, F: 200, G: 100 }));
    expect(Object.values(table(tournament, 'ABCDEFG')).map(([score]) => score)).toEqual([10, 7, 5, 3, 2, 1, 1]);
  });

  it('gives tied players the same points, and nothing for a score of 0', () => {
    const tournament = new Tournament([QUIZ, QUIZ]);
    tournament.record(solo({ A: 900, B: 900, C: 500, D: 0, E: 0 }));
    expect(table(tournament, 'ABCDE')).toEqual({ A: [10, 1], B: [10, 1], C: [5, 3], D: [0, 4], E: [0, 4] });
  });

  it('weighs games alike, whatever their scores', () => {
    const tournament = new Tournament([QUIZ, CATENA]);
    tournament.record(solo({ A: 15_000, B: 10 }));
    tournament.record(solo({ A: 10, B: 20 }));
    expect(table(tournament, 'AB')).toMatchObject({ A: [17, 1], B: [17, 2] });
  });

  it('breaks ties by how close each side came to the winner, or shares the place', () => {
    const close = new Tournament([QUIZ, QUIZ]);
    close.record(solo({ A: 1000, B: 900 }));
    close.record(solo({ A: 100, B: 1000 }));
    expect(table(close, 'AB')).toEqual({ B: [17, 1], A: [17, 2] });

    const even = new Tournament([QUIZ, QUIZ]);
    even.record(solo({ A: 1000, B: 700 }));
    even.record(solo({ A: 70, B: 100 }));
    expect(table(even, 'AB')).toEqual({ A: [17, 1], B: [17, 1] });
  });

  it('still sees a tie when the shares add up in a different order', () => {
    const tournament = new Tournament([QUIZ, QUIZ, QUIZ]);
    tournament.record(solo({ W: 1000, A: 700, B: 100 }));
    tournament.record(solo({ W: 1000, A: 200, B: 200 }));
    tournament.record(solo({ W: 1000, A: 100, B: 700 }));
    expect(table(tournament, 'WAB')).toMatchObject({ A: [19, 2], B: [19, 2] });
  });

  it('gives teams 3 for a win, 1 for a draw, 0 for a loss or a game without points', () => {
    const tournament = new Tournament([QUIZ, QUIZ, QUIZ]);
    tournament.record(versus(1500, 900));
    expect(teamTable(tournament)).toEqual({ a: [3, 1], b: [0, 2] });
    tournament.record(versus(800, 800));
    expect(teamTable(tournament)).toEqual({ a: [4, 1], b: [1, 2] });
    tournament.record(versus(0, 0));
    expect(teamTable(tournament)).toEqual({ a: [4, 1], b: [1, 2] });
  });

  it('shows what the last game gave, and forgets it after the next one', () => {
    const tournament = new Tournament([QUIZ, QUIZ, QUIZ]);
    const gained = () => Object.fromEntries(tournament.toState(players('AB'), false).standings.map((s) => [s.playerId, s.gained]));
    tournament.record(solo({ A: 500, B: 400 }));
    expect(gained()).toEqual({ A: 10, B: 7 });
    tournament.record(solo({ A: 0, B: 400 }));
    expect(gained()).toEqual({ A: 0, B: 10 });
  });
});

describe('in a room', () => {
  let room: Room;

  beforeEach(() => {
    vi.useFakeTimers();
    room = new Room(() => {});
    room.setFormat('torneo');
  });

  afterEach(() => vi.useRealTimers());

  function join(nickname: string, teamId?: TeamId) {
    const joined = room.join(room.code, nickname, nickname);
    if (!joined.ok) throw new Error(joined.error);
    if (teamId) room.chooseTeam(nickname, teamId);
    return { ...joined.player };
  }

  const state = () => room.toState();
  const tournament = () => state().tournament!;
  const score = (nickname: string) => tournament().standings.find((s) => s.nickname === nickname)!.score;
  const index = () => state().game!.index;

  // Plays the current game to its podium. Only the given player scores.
  function playGame(winner: string, loser?: string) {
    while (state().game!.step !== 'finished') {
      const { step } = state().game!;
      if (step === 'question') {
        room.answer(winner, index(), correctChoice(state()));
        if (loser) room.answer(loser, index(), wrongChoice(state()));
      } else if (step === 'word') {
        room.guess(winner, index(), hiddenWord(state()));
      }
      room.skipTimer();
      room.next();
    }
  }

  it('starts with three games of 5', () => {
    expect(state()).toMatchObject({ format: 'torneo', tournament: null, lineup: [QUIZ, CATENA, QUIZ] });
  });

  it('is off by default', () => {
    room = new Room(() => {});
    join('Anna');
    expect(state().format).toBe('partita');
    room.startGame();
    expect(state().tournament).toBeNull();
    expect(room.toSnapshot()).toBeNull();
  });

  it.each([
    ['nothing', undefined],
    ['one game', [QUIZ]],
    ['six games', Array(6).fill(QUIZ)],
    ['a game not available yet', [QUIZ, { gameId: 'lettere', length: 5 }]],
    ['an unknown length', [QUIZ, { gameId: 'quiz', length: 6 }]],
    ['an empty entry', [QUIZ, null]],
    ['an inherited property name', [QUIZ, { gameId: 'toString', length: 5 }]],
  ])('refuses a lineup with %s', (_name, lineup) => {
    expect(room.setLineup(lineup)).toBe(false);
    expect(state().lineup).toHaveLength(3);
  });

  it('keeps only the known fields of a lineup', () => {
    expect(room.setLineup([{ ...QUIZ, extra: 'x' }, CATENA])).toBe(true);
    expect(state().lineup).toEqual([QUIZ, CATENA]);
  });

  it('plays the whole lineup, then the podium, then a new tournament', () => {
    room.setLineup([QUIZ, CATENA]);
    join('Anna');
    join('Bruno');
    room.startGame();
    expect(tournament()).toMatchObject({ step: 'match', played: 0 });
    expect(state().game!.kind).toBe('quiz');

    playGame('Anna', 'Bruno');
    expect(tournament()).toMatchObject({ step: 'match', played: 1 });
    expect(room.playAgain()).toBe(false);
    room.next();
    expect(state()).toMatchObject({ phase: 'playing', game: null, tournament: { step: 'standings', played: 1 } });
    expect([score('Anna'), score('Bruno')]).toEqual([10, 0]);
    expect(room.playAgain()).toBe(false);

    room.next();
    expect(state().game!.kind).toBe('catena');
    playGame('Bruno');
    expect(room.playAgain()).toBe(false);
    room.next();
    expect(tournament()).toMatchObject({ step: 'finished', played: 2 });
    expect([score('Anna'), score('Bruno')]).toEqual([10, 10]);
    expect(room.next()).toBe(false);

    expect(room.playAgain()).toBe(true);
    expect(tournament()).toMatchObject({ step: 'match', played: 0 });
    expect(score('Anna')).toBe(0);
  });

  it('counts a game once, even if it ends by itself', () => {
    const anna = join('Anna');
    room.startGame();
    for (let i = 0; i < 4; i++) {
      room.skipTimer();
      room.next();
    }
    room.answer('Anna', 4, correctChoice(state()));
    expect(tournament().played).toBe(0);
    vi.advanceTimersByTime(12_000);
    expect(state().game!.step).toBe('finished');
    expect(tournament().played).toBe(1);
    vi.advanceTimersByTime(60_000);
    room.markOffline('Anna');
    vi.advanceTimersByTime(60_000);
    expect(tournament().played).toBe(1);
    expect(tournament().standings).toMatchObject([{ playerId: anna.id, score: 10 }]);
  });

  it('locks settings and teams until it ends, also between games', () => {
    room.setMode('squadre');
    join('Anna', 'a');
    join('Bruno', 'b');
    room.startGame();
    playGame('Anna', 'Bruno');
    room.next();
    expect(state().game).toBeNull();
    const actions = [
      room.setMode('solo'), room.setFormat('partita'), room.setLineup([QUIZ, QUIZ]), room.selectGame('quiz'),
      room.setMatchLength(5), room.chooseTeam('Anna', 'b'), room.startGame(),
    ];
    expect(actions).toEqual(Array(7).fill(false));
    room.backToLobby();
    expect(state()).toMatchObject({ phase: 'lobby', tournament: null });
    expect(room.chooseTeam('Anna', 'b')).toBe(true);
  });

  it('keeps team and personal totals in squadre', () => {
    room.setMode('squadre');
    join('Anna', 'a');
    join('Aldo', 'a');
    join('Bruno', 'b');
    room.startGame();
    playGame('Anna', 'Bruno');
    room.next();
    expect(tournament().teams).toMatchObject([{ teamId: 'a', score: 3, rank: 1, gained: 3 }, { teamId: 'b', score: 0, rank: 2 }]);
    expect([score('Anna'), score('Aldo')]).toEqual([10, 0]);
  });

  it('waits for both teams before the next game', () => {
    room.setMode('squadre');
    join('Anna', 'a');
    const bruno = join('Bruno', 'b');
    room.startGame();
    playGame('Anna', 'Bruno');
    room.next();
    room.markOffline('Bruno');
    expect(room.next()).toBe(false);
    room.resume(bruno.token, 'Bruno');
    expect(room.next()).toBe(true);
  });

  it('lets a late player in from the next game', () => {
    join('Anna');
    room.startGame();
    playGame('Anna');
    room.next();
    join('Dino');
    expect(tournament().standings).toHaveLength(1);
    room.next();
    playGame('Dino');
    room.next();
    expect([score('Anna'), score('Dino')]).toEqual([10, 10]);
  });

  it('keeps the standings when players leave, and gives them their points back', () => {
    const anna = join('Anna');
    join('Bruno');
    room.startGame();
    playGame('Anna', 'Bruno');
    room.next();
    const before = tournament().standings;
    room.removeBySocket('Anna');
    expect(tournament().standings).toEqual(before);
    expect(room.resume(anna.token, 'old-phone')).toBeNull();

    const saved = JSON.parse(JSON.stringify(room.toSnapshot()));
    expect(new Room(() => {}, saved).toState().tournament!.standings).toEqual(before);

    expect(join('anna').id).toBe(anna.id);
    expect(tournament().standings).toEqual(before);
    room.next();
    playGame('Bruno');
    room.next();
    expect([score('anna'), score('Bruno')]).toEqual([10, 10]);
  });

  it('forgets who left once back in the lobby', () => {
    join('Anna');
    join('Bruno');
    room.startGame();
    room.removeBySocket('Bruno');
    expect(state().players).toHaveLength(2);
    room.backToLobby();
    expect(state().players).toMatchObject([{ nickname: 'Anna' }]);
  });

  it('keeps in the lobby who left and came back', () => {
    join('Anna');
    room.startGame();
    room.removeBySocket('Anna');
    join('Anna');
    room.backToLobby();
    expect(state().players).toMatchObject([{ nickname: 'Anna', connected: true }]);
  });

  it('goes on from a snapshot, starting the interrupted game again', () => {
    room.setMode('squadre');
    const anna = join('Anna', 'a');
    join('Bruno', 'b');
    room.startGame();
    playGame('Anna', 'Bruno');
    room.next();
    room.next();
    const before = tournament();
    const restored = new Room(() => {}, JSON.parse(JSON.stringify(room.toSnapshot())));

    expect(restored.code).toBe(room.code);
    expect(restored.toState()).toMatchObject({
      phase: 'playing', mode: 'squadre', format: 'torneo', game: null,
      tournament: { ...before, step: 'standings' },
    });
    expect(restored.toState().players.every((p) => !p.connected)).toBe(true);
    expect(restored.resume(anna.token, 'Anna')?.player).toMatchObject({ id: anna.id, teamId: 'a' });
    expect(restored.join(restored.code, 'Bruno', 'new-phone').ok).toBe(true);
    expect(restored.next()).toBe(true);
    expect(restored.toState().game!.kind).toBe('catena');
  });

  it('saves a game as soon as it ends, before the host moves on', () => {
    join('Anna');
    room.startGame();
    playGame('Anna');
    expect((state().game as QuizState).step).toBe('finished');
    expect(room.toSnapshot()!.tournament.played).toBe(1);
  });
});
