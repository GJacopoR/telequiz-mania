import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuizState } from '@telequiz/shared';
import { Room } from '../src/room';
import { quizAt } from './helpers';

// Seven questions: the first three with a curiosity.
vi.mock('../src/bank/quiz.json', () => ({
  default: Array.from({ length: 7 }, (_, i) => ({
    id: `q${i}`, category: `C${i}`, difficulty: 1, text: `Domanda ${i}?`, options: ['Giusta', 'B', 'C', 'D'], correctIndex: 0, subject: `S${i}`,
    ...(i < 3 && { curiosita: `Curiosità ${i}.` }),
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

function play(length: number) {
  room.setMatchLength(length);
  room.startGame();
  const shown: (string | null)[] = [];
  for (let i = 0; i < length; i++) {
    expect(JSON.stringify(room.toState())).not.toContain('Curiosità');
    room.skipTimer();
    shown.push(quizAt(room.toState(), 'reveal').curiosita);
    room.next();
  }
  return shown;
}

describe('curiosity', () => {
  it('is told only at the reveal, never while the question is open', () => {
    expect(play(5).filter(Boolean)).toHaveLength(1);
  });

  it('comes at most once every five questions', () => {
    vi.doMock('../src/bank/quiz.json');
    const shown = play(5);
    expect(shown.filter(Boolean)).toEqual([expect.stringMatching(/^Curiosità \d\.$/)]);
  });

  it('keeps the solution up 5 seconds longer', () => {
    room.setMatchLength(5);
    room.startGame();
    for (let i = 0; i < 5; i++) {
      room.skipTimer();
      const hasCuriosity = state().step === 'reveal' && quizAt(room.toState(), 'reveal').curiosita !== null;
      vi.advanceTimersByTime(hasCuriosity ? 10_999 : 5_999);
      expect(state().step).toBe('reveal');
      vi.advanceTimersByTime(1);
      expect(state().step).not.toBe('reveal');
      room.next();
    }
  });
});
