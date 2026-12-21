import { randomInt } from 'node:crypto';
import { normalizeGuess } from './normalize';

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
  category?: string;
  difficulty: number;
  // Only for generated questions.
  theme?: string;
  subject?: string;
}

// Mixes two lists at random, with never more than `maxInRow` items of the first one in a row, as long as the second one allows it.
export function interleave<T>(first: T[], second: T[], maxInRow: number): T[] {
  const [a, b] = [shuffle(first), shuffle(second)];
  const mixed: T[] = [];
  let inRow = 0;
  while (a.length + b.length > 0) {
    const mustTakeA = b.length === 0 || a.length > maxInRow * b.length;
    const canTakeA = a.length > 0 && (inRow < maxInRow || b.length === 0);
    const takeA = canTakeA && (mustTakeA || randomInt(a.length + b.length) < a.length);
    mixed.push(takeA ? a.shift()! : b.shift()!);
    inRow = takeA ? inRow + 1 : 0;
  }
  return mixed;
}

// Out of five questions: two easy, two medium, one hard.
const QUIZ_WEIGHTS: Record<number, number> = { 1: 2, 2: 2, 3: 1 };

// How many questions of the same theme a match can have.
export const themeCap = (count: number) => (count <= 5 ? 1 : 2);

// Takes each time the category used least so far, then the difficulty furthest below its share.
// A theme stays within its cap, and a subject comes once, as long as other questions are left.
export function pickVaried<T extends Graded>(candidates: T[], count: number, weights = QUIZ_WEIGHTS): T[] {
  let left = [...candidates];
  const picked: T[] = [];
  const cap = themeCap(count);
  while (picked.length < count && left.length > 0) {
    const isAllowed = ({ theme, subject }: T) =>
      (theme === undefined || picked.filter((p) => p.theme === theme).length < cap) &&
      (subject === undefined || !picked.some((p) => p.subject === subject));
    const allowed = left.filter(isAllowed);
    if (allowed.length > 0 && allowed.length < left.length) left = [...allowed, ...left.filter((q) => !isAllowed(q))];
    const pool = allowed.length > 0 ? allowed : left;
    const cost = ({ category, difficulty }: T) => [
      picked.filter((p) => p.category === category).length,
      (picked.filter((p) => p.difficulty === difficulty).length + 1) / weights[difficulty],
    ];
    const costs = pool.map(cost);
    let best = 0;
    costs.forEach(([category, difficulty], i) => {
      const [bestCategory, bestDifficulty] = costs[best];
      if (category < bestCategory || (category === bestCategory && difficulty < bestDifficulty)) best = i;
    });
    picked.push(pool[best]);
    left = left.filter((q) => q !== pool[best]);
  }
  return picked;
}

// Like drawFresh, but items whose word is in `avoid` come only when nothing else is left: a repeat is better than no match.
export function drawAvoiding<T extends { id: string }>(
  bank: readonly T[],
  count: number,
  played: readonly string[],
  avoid: ReadonlySet<string>,
  wordOf: (item: T) => string,
  pick?: (candidates: T[], count: number) => T[],
): T[] {
  const isUsed = (item: T) => avoid.has(normalizeGuess(wordOf(item)));
  const picked = drawFresh(bank.filter((item) => !isUsed(item)), count, played, pick);
  return shuffle([...picked, ...drawFresh(bank.filter(isUsed), count - picked.length, played, pick)]);
}
