import { randomInt } from 'node:crypto';

export function shuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Items not played yet come first; `used` carries over between matches.
export function drawFresh<T>(bank: readonly T[], count: number, used: Set<T>): T[] {
  const fresh = shuffle(bank.filter((item) => !used.has(item)));
  const picked = [...fresh, ...shuffle([...used])].slice(0, count);
  if (fresh.length < count) used.clear();
  picked.forEach((item) => used.add(item));
  return shuffle(picked);
}
