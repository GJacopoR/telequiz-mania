import { randomInt } from 'node:crypto';

export function shuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Items never played come first, then the ones played longest ago. Among equals, `pick` chooses.
export function drawFresh<T extends { id: string }>(
  bank: readonly T[],
  count: number,
  played: readonly string[],
  pick: (candidates: T[], count: number) => T[] = (candidates, count) => candidates.slice(0, count),
): T[] {
  const lastPlayed = new Map(played.map((id, i) => [id, i]));
  const fresh = shuffle(bank.filter(({ id }) => !lastPlayed.has(id)));
  if (fresh.length >= count) return shuffle(pick(fresh, count));
  const old = bank.filter(({ id }) => lastPlayed.has(id)).sort((a, b) => lastPlayed.get(a.id)! - lastPlayed.get(b.id)!);
  return shuffle([...fresh, ...old.slice(0, count - fresh.length)]);
}

interface Graded {
  category: string;
  difficulty: number;
}

// Out of five questions: two easy, two medium, one hard.
const DIFFICULTY_WEIGHTS: Record<number, number> = { 1: 2, 2: 2, 3: 1 };

// Takes each time the category used least so far, then the difficulty furthest below its share.
export function pickVaried<T extends Graded>(candidates: T[], count: number): T[] {
  const left = [...candidates];
  const picked: T[] = [];
  while (picked.length < count && left.length > 0) {
    const cost = ({ category, difficulty }: T) => [
      picked.filter((p) => p.category === category).length,
      (picked.filter((p) => p.difficulty === difficulty).length + 1) / DIFFICULTY_WEIGHTS[difficulty],
    ];
    const costs = left.map(cost);
    let best = 0;
    costs.forEach(([category, difficulty], i) => {
      const [bestCategory, bestDifficulty] = costs[best];
      if (category < bestCategory || (category === bestCategory && difficulty < bestDifficulty)) best = i;
    });
    picked.push(...left.splice(best, 1));
  }
  return picked;
}
