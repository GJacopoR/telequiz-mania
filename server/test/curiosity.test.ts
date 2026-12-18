import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CURIOSITY, type QuizState } from '@telequiz/shared';
import { interleave } from '../src/draw';
import { Room } from '../src/room';
import { quizAt } from './helpers';

// Ten Curiosità questions and ten others, two of which also have a curiosity.
vi.mock('../src/bank/quiz.json', () => ({
  default: Array.from({ length: 20 }, (_, i) => ({
    id: `q${i}`, category: i < 10 ? 'Curiosità' : `C${i}`, difficulty: 1 + (i % 2), text: `Domanda ${i}?`,
    options: ['Giusta', 'B', 'C', 'D'], correctIndex: 0, subject: `S${i}`,
    ...((i < 10 || i === 10 || i === 11) && { curiosita: `Curiosità ${i}.` }),
  })),
}));

let room: Room;

beforeEach(() => {
  vi.useFakeTimers();
  room = new Room(() => {});
  room.join(room.code, 'Anna', 'Anna');
});

afterEach(() => vi.useRealTimers());

const state = () => room.toState().game as QuizState;

// Plays a match by skipping every timer, and tells what each reveal showed.
function play(length: number) {
  room.setMatchLength(length);
  room.startGame();
  const reveals: { category: string; curiosita: string | null }[] = [];
  for (let i = 0; i < length; i++) {
    expect(JSON.stringify(room.toState())).not.toContain('Curiosità ');
    room.skipTimer();
    const { question, curiosita } = quizAt(room.toState(), 'reveal');
    reveals.push({ category: question.category, curiosita });
    room.next();
  }
  room.backToLobby();
  return reveals;
}

describe('match mix', () => {
  it.each([[5, 2], [10, 5], [15, 7]])('makes %i questions with %i Curiosità, never three in a row', (length, expected) => {
    for (let match = 0; match < 10; match++) {
      const categories = play(length).map((r) => (r.category === CURIOSITY ? 'C' : 'o')).join('');
      expect(categories.split('C').length - 1).toBe(expected);
      expect(categories).not.toContain('CCC');
    }
  });

  it('shows every curiosity, in Curiosità and in other categories, only at the reveal', () => {
    const reveals = play(15);
    for (const { category, curiosita } of reveals) if (category === CURIOSITY) expect(curiosita).toMatch(/^Curiosità \d+\.$/);
    expect(reveals.filter((r) => r.curiosita).length).toBeGreaterThanOrEqual(7);
  });
});

describe('reveal', () => {
  it('lasts 12 seconds in total with a curiosity, 6 without', () => {
    room.setMatchLength(15);
    room.startGame();
    const lengths = new Set<number>();
    for (let i = 0; i < 15; i++) {
      room.skipTimer();
      const ms = quizAt(room.toState(), 'reveal').curiosita ? 12_000 : 6_000;
      lengths.add(ms);
      vi.advanceTimersByTime(ms - 1);
      expect(state().step).toBe('reveal');
      vi.advanceTimersByTime(1);
      expect(state().step).not.toBe('reveal');
      room.next();
    }
    expect([...lengths].sort()).toEqual([12_000, 6_000]);
  });
});

describe('interleave', () => {
  const count = (list: string[]) => list.join('').split('a').length - 1;

  it('keeps every item and never puts more than two of the first list in a row', () => {
    for (let i = 0; i < 200; i++) {
      const mixed = interleave(['a', 'a', 'a', 'a', 'a'], ['b', 'b', 'b'], 2);
      expect(count(mixed)).toBe(5);
      expect(mixed.join('')).not.toContain('aaa');
    }
  });

  it('puts the rest at the end when the second list runs out', () => {
    expect(interleave(['a', 'a', 'a', 'a'], [], 2)).toEqual(['a', 'a', 'a', 'a']);
    expect(interleave([], ['b', 'b'], 2)).toEqual(['b', 'b']);
  });
});
