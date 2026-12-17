import { describe, expect, it } from 'vitest';
import { LINK_TYPES, MATCH_LENGTHS } from '@telequiz/shared';
import { normalizeGuess, type Chain } from '../src/catena';
import bank from '../src/chains.json';

const chains = bank as Chain[];

describe('chain bank', () => {
  it.each(chains.map((c) => [c.words.join(' – '), c] as const))('%s', (_name, { words, links, accept }) => {
    expect(words).toHaveLength(3);
    expect(links).toHaveLength(2);
    expect([...words, ...links.map((l) => l.text)].every((text) => text.trim() === text && text !== '')).toBe(true);
    expect(new Set(words.map(normalizeGuess)).size, 'repeated word').toBe(3);

    const [before, hidden, after] = words;
    expect(hidden).toMatch(/^\p{L}{4,10}$/u);

    // Every explanation must mention the hidden word and its neighbour.
    links.forEach(({ type, text }, i) => {
      expect(LINK_TYPES).toContain(type);
      for (const word of [hidden, i === 0 ? before : after]) {
        expect(normalizeGuess(text), `"${text}" without "${word}"`).toContain(normalizeGuess(word).slice(0, 3).slice(0, word.length - 1));
      }
    });

    // The first letter is always on screen, so a variant must start with it.
    const taken = words.map(normalizeGuess);
    for (const variant of accept) {
      expect(taken).not.toContain(normalizeGuess(variant));
      expect(normalizeGuess(variant)[0]).toBe(normalizeGuess(hidden)[0]);
    }
    expect(new Set(accept.map(normalizeGuess)).size).toBe(accept.length);
  });

  it('never hides the same word twice', () => {
    const hidden = chains.map((c) => normalizeGuess(c.words[1]));
    expect(hidden.filter((word, i) => hidden.indexOf(word) !== i)).toEqual([]);
  });

  it('never asks for two words between the same neighbours', () => {
    expect(new Set(chains.map((c) => `${c.words[0]}-${c.words[2]}`)).size).toBe(chains.length);
  });

  it.each(LINK_TYPES)('has at least 8 links of type "%s"', (type) => {
    expect(chains.flatMap((c) => c.links).filter((l) => l.type === type).length).toBeGreaterThanOrEqual(8);
  });

  it('lasts three of the longest matches', () => {
    expect(chains.length).toBeGreaterThanOrEqual(3 * Math.max(...MATCH_LENGTHS.catena));
  });
});
