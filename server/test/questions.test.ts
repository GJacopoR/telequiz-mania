import { describe, expect, it } from 'vitest';
import { MATCH_LENGTHS } from '@telequiz/shared';
import bank from '../src/questions.json';

describe('question bank', () => {
  it.each(bank.map((q) => [q.text, q] as const))('%s', (_text, q) => {
    expect(q.category.trim()).not.toBe('');
    expect(q.text.trim()).toMatch(/\?$/);
    expect(q.options).toHaveLength(4);
    expect(q.options.every((o) => o.trim() !== '')).toBe(true);
    expect(new Set(q.options.map((o) => o.trim().toLowerCase())).size).toBe(4);
    expect([0, 1, 2, 3]).toContain(q.correctIndex);
  });

  it('has no duplicate questions', () => {
    expect(new Set(bank.map((q) => q.text.trim().toLowerCase())).size).toBe(bank.length);
  });

  it('is large enough for the longest match', () => {
    expect(bank.length).toBeGreaterThanOrEqual(Math.max(...MATCH_LENGTHS.quiz));
  });
});
