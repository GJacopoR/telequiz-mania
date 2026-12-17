export const byScore = (a: { score: number }, b: { score: number }) => b.score - a.score;

// Entries that compare as equal share the same rank.
export function ranked<T>(entries: T[], compare: (a: T, b: T) => number) {
  return entries
    .map((entry) => ({ ...entry, rank: 1 + entries.filter((other) => compare(other, entry) < 0).length }))
    .sort((a, b) => a.rank - b.rank);
}
