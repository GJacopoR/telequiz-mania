import { describe, expect, it } from 'vitest';
import { MATCH_LENGTHS } from '@telequiz/shared';
import { normalizeGuess, type Chain } from '../src/catena';
import bank from '../src/chains.json';

const chains = bank as Chain[];
const hiddenOf = ({ words }: Chain) => words.filter((_, i) => i % 2 === 1);
const visibleOf = ({ words }: Chain) => words.filter((_, i) => i % 2 === 0);

describe('chain bank', () => {
  it.each(chains.map((c) => [c.words.join(' – '), c] as const))('%s', (_name, chain) => {
    const { words, links, accept = {} } = chain;
    expect([5, 7]).toContain(words.length);
    expect(links).toHaveLength(words.length - 1);
    expect([...words, ...links].every((text) => text.trim() === text && text !== '')).toBe(true);
    expect(new Set(words.map(normalizeGuess)).size, 'repeated word').toBe(words.length);

    for (const word of hiddenOf(chain)) expect(word).toMatch(/^\p{L}{3,10}$/u);

    // Every explanation must mention at least one of its two words.
    links.forEach((link, i) => {
      const stems = [words[i], words[i + 1]].map((w) => normalizeGuess(w).slice(0, 4));
      expect(stems.some((stem) => normalizeGuess(link).includes(stem)), link).toBe(true);
    });

    const visible = visibleOf(chain).map(normalizeGuess);
    for (const [word, variants = []] of Object.entries(accept)) {
      expect(hiddenOf(chain)).toContain(word);
      expect(variants.length).toBeGreaterThan(0);
      for (const variant of variants) {
        expect(normalizeGuess(variant)).not.toBe('');
        expect(visible).not.toContain(normalizeGuess(variant));
      }
    }
  });

  it('never hides the same word twice', () => {
    const hidden = chains.flatMap(hiddenOf).map(normalizeGuess);
    expect(hidden.filter((word, i) => hidden.indexOf(word) !== i)).toEqual([]);
  });

  it('is large enough for the longest match', () => {
    expect(chains.length).toBeGreaterThanOrEqual(Math.max(...MATCH_LENGTHS.catena));
  });
});
