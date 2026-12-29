import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuizState } from '@telequiz/shared';
import catena from '../src/bank/catena.json';
import quiz from '../src/bank/quiz.json';
import { Blacklist } from '../src/blacklist';
import { History } from '../src/history';
import { Room } from '../src/room';
import threads from '../src/bank/filo.json';
import { chainAt, quizAt, threadAt } from './helpers';

let dir: string;
let path: string;

beforeEach(() => {
  vi.useFakeTimers();
  dir = mkdtempSync(join(tmpdir(), 'telequiz-'));
  path = join(dir, 'blacklist.json');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

const openRoom = () => {
  const room = new Room(() => {}, null, new History(), new Blacklist(path));
  room.join(room.code, 'Anna', 'Anna');
  room.setMatchLength(5);
  return room;
};
const idOf = (room: Room) => quiz.find((q) => q.text === quizAt(room.toState(), 'question').question.text)!.id;
const saved = () => JSON.parse(readFileSync(path, 'utf8'));

describe('flagging a wrong question', () => {
  it('saves its id, and takes it back when pressed again', () => {
    const room = openRoom();
    room.startGame();
    const id = idOf(room);
    expect(room.toState().isFlagged).toBe(false);
    expect(room.flag(0, true)).toBe(true);
    expect(room.toState().isFlagged).toBe(true);
    expect(saved()).toEqual({ quiz: [id], catena: [], filo: [], lettere: [] });
    room.flag(0, false);
    expect(saved()).toEqual({ quiz: [], catena: [], filo: [], lettere: [] });
  });

  it('works on the reveal and the leaderboard too, but not on another question', () => {
    const room = openRoom();
    room.startGame();
    const id = idOf(room);
    room.skipTimer();
    vi.advanceTimersByTime(12_000);
    expect(room.toState().game!.step).toBe('leaderboard');
    expect(room.flag(1, true)).toBe(false);
    expect(room.flag(0, true)).toBe(true);
    room.next();
    expect(room.toState().isFlagged).toBe(false);
    expect(room.flag(0, false)).toBe(false);
    expect(saved().quiz).toEqual([id]);
  });

  it('never draws a flagged question again', () => {
    const flagged = quiz.slice(0, 10).map((q) => q.id);
    const blacklist = new Blacklist(path);
    for (const id of flagged) blacklist.set('quiz', id, true);
    for (let match = 0; match < 10; match++) {
      const room = openRoom();
      room.startGame();
      for (let i = 0; i < 5; i++) {
        expect(flagged).not.toContain(idOf(room));
        room.skipTimer();
        room.next();
      }
    }
  });

  it('never draws a flagged chain again', () => {
    const blacklist = new Blacklist(path);
    for (const chain of catena.slice(0, 35)) blacklist.set('catena', chain.id, true);
    for (let match = 0; match < 5; match++) {
      const room = openRoom();
      room.selectGame('catena');
      room.startGame();
      expect(catena.slice(35).map((c) => c.id)).toContain(chainAt(room.toState()).id);
    }
  });

  it('flags chains as well', () => {
    const room = openRoom();
    room.selectGame('catena');
    room.startGame();
    room.flag(0, true);
    expect(saved()).toEqual({ quiz: [], catena: [chainAt(room.toState()).id], filo: [], lettere: [] });
  });

  it('flags threads of Il Filo Comune, which are never drawn again', () => {
    const room = openRoom();
    room.selectGame('filo');
    room.startGame();
    const flagged = threadAt(room.toState()).id;
    room.flag(0, true);
    expect(saved()).toEqual({ quiz: [], catena: [], filo: [flagged], lettere: [] });
    for (let match = 0; match < threads.length / 5; match++) {
      room.backToLobby();
      room.startGame();
      expect(threadAt(room.toState()).id).not.toBe(flagged);
    }
  });

  it('refuses anything but true or false, and works without a match only in a match', () => {
    const room = openRoom();
    expect(room.flag(0, true)).toBe(false);
    room.startGame();
    expect(room.flag(0, 'yes' as never)).toBe(false);
    expect((room.toState().game as QuizState).index).toBe(0);
  });

  it('starts with an empty list when the file is broken, and keeps the game going', () => {
    const blacklist = new Blacklist(join(dir, 'missing', 'x.json'));
    expect(blacklist.has('quiz', 'a')).toBe(false);
    rmSync(dir, { recursive: true });
    expect(() => new Blacklist(path).set('quiz', 'a', true)).not.toThrow();
  });
});
