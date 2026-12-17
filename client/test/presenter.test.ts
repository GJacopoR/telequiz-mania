import { describe, expect, it } from 'vitest';
import type { QuizState, Standing } from '@telequiz/shared';
import { presenterLine } from '../src/presenter';

const standings = (...players: [nickname: string, score: number, rank: number][]): Standing[] =>
  players.map(([nickname, score, rank]) => ({ playerId: nickname, nickname, score, rank }));

const question = { category: 'Geografia', text: 'Qual è la capitale dell’Australia?', options: ['Sydney', 'Canberra', 'Perth', 'Melbourne'] };

const questionAt = (index: number): QuizState => ({
  kind: 'quiz', step: 'question', index, total: 10, question, standings: [], endsAt: 0, durationMs: 20_000, serverNow: 0, answeredIds: [],
});

const revealWith = (right: number, players: number): QuizState => ({
  kind: 'quiz', step: 'reveal', index: 0, total: 10, question, standings: [], correctIndex: 1, picks: [0, right, 0, 0],
  results: Array.from({ length: players }, (_, i) => ({ playerId: `${i}`, choice: i < right ? 1 : null, points: 0 })),
});

const ranking = (step: 'leaderboard' | 'finished', list: Standing[]): QuizState => ({ kind: 'quiz', step, index: 0, total: 10, standings: list });

// Lines are picked at random, so collect every variant.
const variants = (quiz: QuizState) => [...new Set(Array.from({ length: 200 }, () => presenterLine(quiz)))];

describe('questions', () => {
  it('always reads the question', () => {
    for (const index of [0, 4, 9]) for (const line of variants(questionAt(index))) expect(line).toContain(question.text);
  });

  it('announces only the first and the last question as such', () => {
    expect(variants(questionAt(0)).every((l) => /prima domanda/i.test(l))).toBe(true);
    expect(variants(questionAt(9)).every((l) => /ultima domanda/i.test(l))).toBe(true);
    expect(variants(questionAt(4)).some((l) => /(prima|ultima) domanda/i.test(l))).toBe(false);
  });

  it('never repeats the same introduction twice in a row', () => {
    let previous = '';
    for (let i = 0; i < 100; i++) {
      const line = presenterLine(questionAt(4));
      expect(line).not.toBe(previous);
      previous = line;
    }
  });
});

describe('reveal', () => {
  it('says the right answer and uses different remarks for all, some and nobody right', () => {
    const [all, some, none] = [revealWith(3, 3), revealWith(1, 3), revealWith(0, 3)].map(variants);
    for (const line of [...all, ...some, ...none]) expect(line).toMatch(/^La risposta giusta è: Canberra\. ./);
    expect(new Set([...all, ...some, ...none]).size).toBe(all.length + some.length + none.length);
  });
});

describe('leaderboard', () => {
  it('reads the top three only', () => {
    const list = standings(['Anna', 3000, 1], ['Bruno', 2000, 2], ['Carla', 1000, 3], ['Dino', 500, 4]);
    expect(presenterLine(ranking('leaderboard', list))).toBe(
      'In testa Anna con 3000 punti. Al secondo posto Bruno con 2000 punti. Al terzo posto Carla con 1000 punti.',
    );
  });

  it('groups ties and shortens long lists of names', () => {
    expect(presenterLine(ranking('leaderboard', standings(['Anna', 1500, 1], ['Bruno', 1500, 1])))).toBe(
      'In testa, a pari merito, Anna e Bruno con 1500 punti.',
    );
    const five = standings(...['A1', 'B1', 'C1', 'D1', 'E1'].map((n) => [n, 900, 1] as [string, number, number]));
    expect(presenterLine(ranking('leaderboard', five))).toContain('5 giocatori');
  });

  it('copes with nobody having scored', () => {
    expect(presenterLine(ranking('leaderboard', standings(['Anna', 0, 1])))).toMatch(/a zero/);
  });
});

describe('podium', () => {
  it('celebrates one winner, several winners, or none', () => {
    expect(presenterLine(ranking('finished', standings(['Anna', 3000, 1], ['Bruno', 10, 2])))).toContain('Vince Anna con 3000 punti');
    expect(presenterLine(ranking('finished', standings(['Anna', 3000, 1], ['Bruno', 3000, 1])))).toContain('Vincono Anna e Bruno');
    expect(presenterLine(ranking('finished', standings(['Anna', 0, 1])))).toContain('Nessun punto');
    expect(presenterLine(ranking('finished', []))).toContain('Partita finita');
  });
});
