import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONSONANTS,
  DEFAULT_SETTINGS,
  HIDDEN_LETTER,
  LETTERE_CALL_POINTS,
  LETTERE_CALL_SECONDS,
  LETTERE_LAST_SECONDS,
  LETTERE_LETTER_SECONDS,
  LETTERE_MAX_LIGHTING_SECONDS,
  LETTERE_MIN_POINTS,
  LETTERE_REVEAL_SECONDS,
  LETTERE_STOP_SECONDS,
  LETTERE_TOP_PRIZE,
  LETTERE_WAIT_LETTERS,
  type BoardStep,
  type CallStep,
  type LettereState,
  type PhraseRevealStep,
  type TeamId,
} from '@telequiz/shared';
import phrases from '../src/bank/lettere.json';
import { isNearlyEqual } from '../src/normalize';
import { Room } from '../src/room';
import { leaksWord, phraseOf } from './helpers';

const CALL_MS = LETTERE_CALL_SECONDS * 1000;
const LAST_MS = LETTERE_LAST_SECONDS * 1000;
const STOP_MS = LETTERE_STOP_SECONDS * 1000;
let room: Room;

beforeEach(() => {
  vi.useFakeTimers();
  room = new Room(() => {});
  room.selectGame('lettere');
});

afterEach(() => vi.useRealTimers());

function join(...nicknames: string[]) {
  return nicknames.map((nickname) => {
    const joined = room.join(room.code, nickname, nickname);
    if (!joined.ok) throw new Error(joined.error);
    return { ...joined.player };
  });
}

function start(length = 3, isRace = false) {
  room.setSettings({ ...DEFAULT_SETTINGS, isRace });
  room.setMatchLength(length);
  expect(room.startGame()).toBe(true);
}

const state = () => room.toState();
const game = () => state().game as LettereState;
const at = <S extends LettereState['step']>(step: S) => {
  if (game().step !== step) throw new Error(`Expected ${step}, got ${game().step}`);
  return game() as Extract<LettereState, { step: S }>;
};
const board = () => at('board') as BoardStep;
const reveal = () => at('reveal') as PhraseRevealStep;
const phrase = () => phraseOf(room).text;
const letters = () => [...phrase().toUpperCase()].filter((c) => /\p{L}/u.test(c));
const shown = () => [...board().board].filter((c) => /\p{L}/u.test(c)).length;
const call = (nickname: string, letter: string) => room.call(nickname, game().index, letter, game().matchId!);
const stop = (nickname: string) => room.stopBoard(nickname, game().index, game().matchId!);
const guess = (nickname: string, text: string) => room.guess(nickname, game().index, text);
const scoreOf = (nickname: string) => game().standings.find((s) => s.nickname === nickname)!.score;
const ownOf = (playerId: string) => {
  const own = room.ownMove(playerId);
  if (own?.kind !== 'lettere') throw new Error('No move');
  return own;
};
const letterMs = () => Math.min(LETTERE_LETTER_SECONDS, LETTERE_MAX_LIGHTING_SECONDS / (board().lit + board().left)) * 1000;
const count = (letter: string) => letters().filter((l) => l === letter).length;
const consonants = () => [...new Set(letters())].filter((l) => 'BCDFGLMNPRSTV'.includes(l));
// Calling it lights nothing.
const absent = () => CONSONANTS.find((l) => !letters().includes(l))!;
const prizeAt = (lit: number, total: number) => Math.round((LETTERE_TOP_PRIZE - ((LETTERE_TOP_PRIZE - LETTERE_MIN_POINTS) * lit) / total) / 10) * 10;
// Nobody calls: the host opens the board.
const openBoard = () => expect(room.skipTimer()).toBe(true);

describe('the called letter', () => {
  it('comes first: the phrase is all hidden, with its kind, its spaces and its apostrophes', () => {
    join('Anna');
    start();
    const { board: hidden, category, durationMs } = at('call') as CallStep;
    expect(hidden).toBe(phrase().toUpperCase().replace(/\p{L}/gu, HIDDEN_LETTER));
    expect(category).toBe(phraseOf(room).label);
    expect(durationMs).toBe(CALL_MS);
    expect(guess('Anna', phrase())).toBe('NOT_ALLOWED');
    expect(room.hint()).toBe(false);
  });

  it('opens the board after 10 seconds, or as soon as everyone present has called', () => {
    join('Anna', 'Bruno', 'Carla');
    start();
    vi.advanceTimersByTime(CALL_MS - 1);
    expect(game().step).toBe('call');
    vi.advanceTimersByTime(1);
    expect(board()).toMatchObject({ lit: 0, prize: LETTERE_TOP_PRIZE });
    expect(shown()).toBe(0);

    room.skipTimer();
    room.next();
    call('Anna', absent());
    call('Bruno', absent());
    expect(at('call')).toMatchObject({ calledIds: { length: 2 } });
    room.markOffline('Carla');
    vi.advanceTimersByTime(3_050);
    expect(game().step).toBe('board');
  });

  it('is worth 50 points for each time it is there, and only the first one counts', () => {
    const [anna] = join('Anna', 'Bruno');
    start();
    const [letter, other] = consonants();
    expect(call('Anna', letter)).toMatchObject({ letter, bonus: LETTERE_CALL_POINTS * count(letter) });
    expect(call('Anna', other)).toMatchObject({ letter });
    call('Bruno', absent());
    expect(shown()).toBe(count(letter));
    room.skipTimer();
    const bonus = LETTERE_CALL_POINTS * count(letter);
    expect([scoreOf('Anna'), scoreOf('Bruno')]).toEqual([bonus, 0]);
    expect(reveal().results.find((r) => r.playerId === anna.id)).toEqual({ playerId: anna.id, points: bonus, bonus, letter, wrong: 0, isSolved: false });
  });

  it.each(['A', 'é', 'RS', '', 'r', '1'])('cannot be %j', (letter) => {
    join('Anna');
    start();
    expect(call('Anna', letter)).toBeNull();
    expect(at('call').calledIds).toEqual([]);
  });

  it('is refused for another phrase, another match, from a stranger and once the board is open', () => {
    join('Anna', 'Bruno');
    start();
    expect(room.call('Anna', 1, 'R', game().matchId)).toBeNull();
    expect(room.call('Anna', 0, 'R', game().matchId + 1)).toBeNull();
    expect(room.call('nessuno', 0, 'R', game().matchId)).toBeNull();
    openBoard();
    expect(call('Anna', 'R')).toBeNull();
  });

  it('lights at once the ones called by most players, up to a third of the phrase, and the others come before the rest', () => {
    const names = Array.from({ length: 12 }, (_, i) => `Nome ${i}`);
    join(...names);
    start(8);
    for (let i = 0; i < 8; i++) {
      const called = consonants().slice(0, 6);
      names.forEach((name, n) => call(name, called[Math.max(0, n - 6) % called.length] ?? absent()));
      const seen = new Set([...board().board].filter((c) => /\p{L}/u.test(c)));
      const total = letters().length;
      expect(seen).toContain(called[0]);
      expect(shown()).toBeLessThanOrEqual(Math.max(count(called[0]), total / 3));
      const waiting = called.filter((l) => !seen.has(l)).reduce((sum, l) => sum + count(l), 0);
      while (board().lit < Math.min(waiting, board().lit + board().left)) room.hint();
      const now = [...board().board].filter((c) => /\p{L}/u.test(c));
      expect(now.every((l) => called.includes(l))).toBe(true);
      room.skipTimer();
      while (game().step !== 'call' && game().step !== 'finished') room.next();
    }
  });
});

describe('the board', () => {
  it('lights a letter at a time while the prize goes down to 200, and stops at three quarters of the phrase', () => {
    join('Anna');
    start();
    openBoard();
    const total = board().left;
    expect(total).toBe(Math.floor(letters().length * 0.75));
    const ms = letterMs();
    expect(board().durationMs).toBe(total * ms + LAST_MS);
    for (let lit = 1; lit <= total; lit++) {
      vi.advanceTimersByTime(ms);
      expect(board()).toMatchObject({ lit, left: total - lit, prize: prizeAt(lit, total) });
      expect(shown()).toBe(lit);
    }
    expect(board().prize).toBe(LETTERE_MIN_POINTS);
    vi.advanceTimersByTime(LAST_MS - 50);
    expect(game().step).toBe('board');
    vi.advanceTimersByTime(100);
    expect(reveal().phrase).toBe(phrase());
  });

  it('never lasts more than 30 seconds plus the last 13, and the first letters of the words come last', () => {
    join('Anna');
    start(8);
    for (let i = 0; i < 8; i++) {
      openBoard();
      expect(board().durationMs).toBeLessThanOrEqual(LETTERE_MAX_LIGHTING_SECONDS * 1000 + LAST_MS + 1);
      while (room.hint());
      const words = board().board.split(/[^\p{L}_]+/u);
      const inside = words.flatMap((w) => [...w.slice(1)]);
      const hasInitials = words.some((w) => w[0] !== HIDDEN_LETTER);
      if (hasInitials) expect(inside).not.toContain(HIDDEN_LETTER);
      room.skipTimer();
      while (game().step !== 'call' && game().step !== 'finished') room.next();
    }
  });

  it('gives the next letter at once with "Aiuto", and the time shrinks with it', () => {
    join('Anna');
    start();
    openBoard();
    const { endsAt } = board();
    vi.advanceTimersByTime(500);
    expect(room.hint()).toBe(true);
    expect(board().lit).toBe(1);
    expect(board().endsAt).toBeCloseTo(endsAt - letterMs() + 500, -1);
    while (room.hint());
    expect(board().left).toBe(0);
  });
});

describe('guessing when everyone answers', () => {
  it('gives the prize of that moment plus the called letter, minus 100 for each mistake', () => {
    const [anna] = join('Anna', 'Bruno');
    start();
    const [letter] = consonants();
    call('Anna', letter);
    call('Bruno', absent());
    room.hint();
    room.hint();
    const { prize } = board();
    expect(guess('Anna', 'non è questa')).toMatchObject({ outcome: 'wrong', own: { wrong: 1 } });
    vi.advanceTimersByTime(500);
    expect(guess('Anna', phrase())).toMatchObject({ outcome: 'right', own: { word: phrase() } });
    expect(board().solvedIds).toEqual([anna.id]);
    room.skipTimer();
    const bonus = LETTERE_CALL_POINTS * count(letter);
    expect(scoreOf('Anna')).toBe(prize - 100 + bonus);
    expect(reveal().results.find((r) => r.playerId === anna.id)).toMatchObject({ points: prize - 100 + bonus, bonus, wrong: 1, isSolved: true });
  });

  it('never gives less than 200 for the phrase', () => {
    join('Anna', 'Bruno');
    start();
    openBoard();
    while (room.hint());
    for (let i = 0; i < 5; i++) {
      guess('Anna', `sbagliata ${'x'.repeat(i)}`);
      vi.advanceTimersByTime(500);
    }
    guess('Anna', phrase());
    room.skipTimer();
    expect(scoreOf('Anna')).toBe(LETTERE_MIN_POINTS);
  });

  it('ends when everyone present is right', () => {
    join('Anna', 'Bruno');
    start();
    openBoard();
    guess('Anna', phrase());
    expect(game().step).toBe('board');
    guess('Bruno', phrase().toUpperCase().replace(/[’,]/g, ' '));
    expect(game().step).toBe('reveal');
  });

  it('forgives one typing mistake in a phrase of 12 letters or more, and none in a shorter one', () => {
    join('Anna');
    start(8);
    let [long, short] = [0, 0];
    for (let match = 0; match < 40 && (long < 3 || short < 1); match++) {
      while (game().step !== 'finished') {
        openBoard();
        const isLong = letters().length >= 12;
        const typo = phrase().slice(0, -1) + (phrase().endsWith('x') ? 'y' : 'x');
        expect(guess('Anna', typo)).toMatchObject({ outcome: isLong ? 'right' : 'wrong' });
        isLong ? long++ : short++;
        if (game().step === 'board') room.skipTimer();
        while (game().step !== 'call' && game().step !== 'finished') room.next();
      }
      room.playAgain();
    }
    expect([long >= 3, short >= 1]).toEqual([true, true]);
  });

  it('accepts another version of the phrase with words of the same length, and shows the usual one', () => {
    const [anna] = join('Anna', 'Bruno');
    const others = phrases.filter((p) => !('accept' in p)).map((p) => p.id);
    const played = new Set<string>();
    for (const id of others) room['blacklist'].set('lettere', id, true);
    start(8);
    while (game().step !== 'finished') {
      const { text, accept = [] } = phraseOf(room);
      openBoard();
      expect(guess('Anna', accept[0])).toMatchObject({ outcome: 'right', own: { word: text } });
      expect(leaksWord(JSON.stringify(state()), accept[0])).toBe(false);
      played.add(text);
      room.skipTimer();
      expect(reveal().results.find((r) => r.playerId === anna.id)!.isSolved).toBe(true);
      while (game().step !== 'call' && game().step !== 'finished') room.next();
    }
    expect(played.size).toBe(8);
  });

  it('never lets anyone stop the board', () => {
    join('Anna');
    start();
    openBoard();
    expect(stop('Anna')).toBe(false);
  });
});

describe('near misses', () => {
  it.each([
    ['cane', 'cane', true],
    ['cane', 'cone', true],
    ['cane', 'can', true],
    ['cane', 'canne', true],
    ['cane', 'cnae', true],
    ['cane', 'cose', false],
    ['cane', 'ca', false],
    ['cane', 'nace', false],
  ])('%s and %s: %s', (a, b, expected) => {
    expect(isNearlyEqual(a, b)).toBe(expected);
    expect(isNearlyEqual(b, a)).toBe(expected);
  });
});

describe('a race', () => {
  it('needs the board stopped to answer: it stands still, with 10 seconds to write', () => {
    const [anna] = join('Anna', 'Bruno');
    start(3, true);
    openBoard();
    room.hint();
    const { prize } = board();
    expect(guess('Anna', phrase())).toBe('NOT_ALLOWED');
    expect(stop('Anna')).toBe(true);
    expect(stop('Bruno')).toBe(false);
    expect(room.hint()).toBe(false);
    expect(board()).toMatchObject({ stoppedBy: anna.id, durationMs: STOP_MS, lit: 1 });
    vi.advanceTimersByTime(STOP_MS - 1);
    expect(board()).toMatchObject({ stoppedBy: anna.id, lit: 1 });
    expect(guess('Bruno', phrase())).toBe('NOT_ALLOWED');
    guess('Anna', phrase());
    expect(reveal().results.find((r) => r.playerId === anna.id)).toMatchObject({ points: prize, isSolved: true });
  });

  it('starts again after a mistake, or after nothing is written: 100 points less, and two letters to wait for', () => {
    const [anna] = join('Anna', 'Bruno');
    start(3, true);
    openBoard();
    stop('Anna');
    expect(guess('Anna', 'non è questa')).toMatchObject({ outcome: 'wrong' });
    expect(board()).toMatchObject({ stoppedBy: null, lit: 0, wrongGuesses: 1, mistakes: [{ sideId: anna.id, wrong: 1, from: LETTERE_WAIT_LETTERS }] });
    expect(stop('Anna')).toBe(false);
    vi.advanceTimersByTime(letterMs());
    expect(stop('Anna')).toBe(false);
    vi.advanceTimersByTime(letterMs());
    expect(stop('Anna')).toBe(true);
    vi.advanceTimersByTime(STOP_MS);
    expect(board()).toMatchObject({ stoppedBy: null, lit: 2, wrongGuesses: 2, mistakes: [{ sideId: anna.id, wrong: 2, from: 4 }] });
    expect(ownOf(anna.id).wrong).toBe(2);
    room.hint();
    room.hint();
    const { prize } = board();
    stop('Anna');
    vi.advanceTimersByTime(500);
    guess('Anna', phrase());
    expect(scoreOf('Anna')).toBe(Math.max(LETTERE_MIN_POINTS, prize - 200));
  });

  it('keeps the board stopped after an empty or repeated guess, which cost nothing', () => {
    const [anna] = join('Anna', 'Bruno');
    start(3, true);
    openBoard();
    stop('Anna');
    guess('Anna', 'non è questa');
    room.hint();
    room.hint();
    stop('Anna');
    expect(guess('Anna', ' ?! ')).toMatchObject({ outcome: 'repeated' });
    expect(guess('Anna', 'NON E QUESTA')).toMatchObject({ outcome: 'repeated' });
    expect(board()).toMatchObject({ stoppedBy: anna.id, wrongGuesses: 1 });
  });

  it('ends the phrase when nobody can stop the board any more', () => {
    join('Anna', 'Bruno');
    start(3, true);
    openBoard();
    while (room.hint());
    for (const name of ['Anna', 'Bruno']) {
      expect(game().step).toBe('board');
      expect(stop(name)).toBe(true);
      guess(name, 'non è questa');
    }
    expect(reveal().results.every((r) => r.points === 0)).toBe(true);
  });

  it('goes on from where it was after the last letter, with at least the time of one', () => {
    join('Anna', 'Bruno');
    start(3, true);
    openBoard();
    while (room.hint());
    vi.advanceTimersByTime(3_000);
    stop('Anna');
    guess('Anna', 'non è questa');
    expect(board().endsAt - board().serverNow).toBe(LAST_MS - 3_000);
    vi.advanceTimersByTime(LAST_MS - 3_500);
    expect(stop('Bruno')).toBe(true);
    vi.advanceTimersByTime(STOP_MS);
    // Bruno was the last one who could answer.
    expect(game().step).toBe('reveal');
  });

  it('gives the points of the called letter only to the winner', () => {
    join('Anna', 'Bruno');
    start(3, true);
    const [letter] = consonants();
    call('Anna', letter);
    call('Bruno', letter);
    stop('Anna');
    const { prize } = board();
    guess('Anna', phrase());
    expect([scoreOf('Anna'), scoreOf('Bruno')]).toEqual([prize + LETTERE_CALL_POINTS * count(letter), 0]);
    expect(reveal().results.filter((r) => r.points > 0)).toHaveLength(1);
  });

  it('shares mistakes and waits in a team, and the other team can stop the board at once', () => {
    room.setMode('squadre');
    const teams: Record<string, TeamId> = { Anna: 'a', Aldo: 'a', Bruno: 'b' };
    for (const [name, teamId] of Object.entries(teams)) {
      join(name);
      room.chooseTeam(name, teamId);
    }
    start(3, true);
    openBoard();
    stop('Anna');
    guess('Anna', 'non è questa');
    expect(board().mistakes).toEqual([{ sideId: 'a', wrong: 1, from: LETTERE_WAIT_LETTERS }]);
    expect(stop('Aldo')).toBe(false);
    expect(stop('Bruno')).toBe(true);
    const { prize } = board();
    guess('Bruno', phrase());
    expect(game().teams!.find((t) => t.teamId === 'b')).toMatchObject({ gained: prize });
    expect(game().teams!.find((t) => t.teamId === 'a')).toMatchObject({ gained: 0 });
  });

  it('goes on when the host skips, or whoever stopped the board leaves', () => {
    const [anna] = join('Anna', 'Bruno');
    start(3, true);
    openBoard();
    stop('Anna');
    room.remove(anna.id);
    vi.advanceTimersByTime(STOP_MS);
    expect(board().stoppedBy).toBeNull();
    stop('Bruno');
    expect(room.skipTimer()).toBe(true);
    expect(game().step).toBe('reveal');
    vi.advanceTimersByTime(LETTERE_REVEAL_SECONDS * 1000);
    expect(at('call').index).toBe(1);
  });
});

describe('teams where everyone answers', () => {
  it('score the average of their members, called letters included', () => {
    room.setMode('squadre');
    const teams: Record<string, TeamId> = { Anna: 'a', Aldo: 'a', Bruno: 'b' };
    for (const [name, teamId] of Object.entries(teams)) {
      join(name);
      room.chooseTeam(name, teamId);
    }
    start();
    const [letter] = consonants();
    const bonus = LETTERE_CALL_POINTS * count(letter);
    for (const name of Object.keys(teams)) call(name, letter);
    guess('Anna', phrase());
    room.skipTimer();
    const gained = (id: TeamId) => game().teams!.find((t) => t.teamId === id)!.gained;
    expect([gained('a'), gained('b')]).toEqual([Math.round((LETTERE_TOP_PRIZE + 2 * bonus) / 2), bonus]);
  });
});

describe('anti-cheat', () => {
  it('sends only the letters on the board, never the phrase, in every phrase', () => {
    const [anna, bruno] = join('Anna', 'Bruno');
    const seen = new Set<string>();
    for (let match = 0; match < Math.ceil(phrases.length / 8) + 2 && seen.size < phrases.length; match++) {
      start(8);
      while (game().step !== 'finished') {
        if (game().step === 'call') {
          const text = phrase();
          seen.add(text);
          const isSafe = () => expect(leaksWord(JSON.stringify([state(), room.ownMove(anna.id)]), text)).toBe(false);
          expect(Object.keys(game()).sort()).toEqual(['board', 'calledIds', 'category', 'durationMs', 'endsAt', 'index', 'isRace', 'kind', 'matchId', 'serverNow', 'standings', 'step', 'teams', 'total']);
          isSafe();
          call('Anna', consonants()[0] ?? absent());
          isSafe();
          openBoard();
          expect(Object.keys(game()).sort()).toEqual(
            ['board', 'category', 'durationMs', 'endsAt', 'index', 'isRace', 'kind', 'left', 'lit', 'matchId', 'mistakes', 'prize', 'serverNow', 'solvedIds', 'standings', 'step', 'stoppedBy', 'teams', 'total', 'wrongGuesses'],
          );
          do {
            // What is on the board is right, and what is not is marked.
            const pairs = [...board().board].map((char, i) => [char, [...text.toUpperCase()][i]]);
            expect(pairs.every(([char, real]) => char === real || char === HIDDEN_LETTER)).toBe(true);
            isSafe();
          } while (room.hint());
          expect(board().board).toContain(HIDDEN_LETTER);
          guess('Bruno', text);
          expect(ownOf(bruno.id).word).toBe(text);
          expect(ownOf(anna.id).word).toBeNull();
        }
        room.skipTimer();
        room.next();
      }
      room.backToLobby();
    }
    expect(seen.size).toBe(phrases.length);
  });

  it('brings a player who reconnects the letter called, the board and the time left', () => {
    const [anna] = join('Anna', 'Bruno');
    start();
    const [letter] = consonants();
    call('Anna', letter);
    openBoard();
    room.hint();
    room.markOffline('Anna');
    vi.advanceTimersByTime(1_000);
    room.resume(anna.token, 'new-phone');
    expect(ownOf(anna.id)).toMatchObject({ letter, bonus: LETTERE_CALL_POINTS * count(letter), word: null });
    expect(room.guess('new-phone', 0, phrase())).toMatchObject({ outcome: 'right' });
  });
});

describe('match flow', () => {
  it('shows the phrase for 7 seconds, the standings every five phrases, and can be played again', () => {
    join('Anna');
    start(8);
    const steps: string[] = [];
    while (game().step !== 'finished') {
      if (game().step === 'call') {
        openBoard();
        guess('Anna', phrase());
      }
      steps.push(game().step);
      if (game().step === 'reveal') vi.advanceTimersByTime(LETTERE_REVEAL_SECONDS * 1000);
      else room.next();
    }
    expect(steps.filter((s) => s === 'leaderboard')).toHaveLength(1);
    expect(scoreOf('Anna')).toBe(8 * LETTERE_TOP_PRIZE);
    expect(room.playAgain()).toBe(true);
    expect(at('call').index).toBe(0);
  });

  it('never repeats a phrase before all have been played, and leaves out the reported ones', () => {
    join('Anna');
    const seen: string[] = [];
    const reported = new Set<string>();
    for (let match = 0; match < 5; match++) {
      start(8);
      while (game().step !== 'finished') {
        if (game().step === 'call') {
          seen.push(phrase());
          if (game().index === 0) {
            reported.add(phrase());
            expect(room.flag(0, true)).toBe(true);
          }
          room.skipTimer();
        }
        room.skipTimer();
        room.next();
      }
      room.backToLobby();
    }
    expect(new Set(seen).size).toBe(40);
    expect(reported.size).toBe(5);
  });
});
