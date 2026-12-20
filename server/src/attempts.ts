import { MAX_WRONG_GUESSES } from '@telequiz/shared';
import { normalizeGuess } from './normalize';

const GUESS_INTERVAL_MS = 500;

export type Attempt = 'right' | 'wrong' | 'repeated' | 'TOO_FAST';

// The wrong guesses for the word on screen, kept by side: a team, or a player in solo mode.
export class Attempts {
  // By side: what they typed, under its normalized form.
  private wrong = new Map<string, Map<string, string>>();
  private lastAt = new Map<string, number>();

  constructor(private readonly sideOf: (playerId: string) => string) {}

  triedBy(side: string): ReadonlyMap<string, string> {
    return this.wrong.get(side) ?? new Map();
  }

  wrongOf(playerId: string) {
    return this.triedBy(this.sideOf(playerId)).size;
  }

  isBlocked(playerId: string) {
    return this.wrongOf(playerId) >= MAX_WRONG_GUESSES;
  }

  get total() {
    return [...this.wrong.values()].reduce((sum, guesses) => sum + guesses.size, 0);
  }

  clear() {
    this.wrong.clear();
    this.lastAt.clear();
  }

  // Keeps the guess if it is wrong.
  check(playerId: string, text: string, answers: readonly string[]): Attempt {
    const guess = normalizeGuess(text);
    const side = this.sideOf(playerId);
    const tried = this.triedBy(side);
    if (guess === '' || tried.has(guess)) return 'repeated';

    const now = Date.now();
    if (now - (this.lastAt.get(playerId) ?? 0) < GUESS_INTERVAL_MS) return 'TOO_FAST';
    this.lastAt.set(playerId, now);

    if (answers.some((answer) => normalizeGuess(answer) === guess)) return 'right';
    this.wrong.set(side, new Map(tried).set(guess, text.trim()));
    return 'wrong';
  }
}
