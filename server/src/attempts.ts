import { MAX_WRONG_GUESSES } from '@telequiz/shared';
import { isNearlyEqual, normalizeGuess } from './normalize';

const GUESS_INTERVAL_MS = 500;

export type Attempt = 'right' | 'wrong' | 'repeated' | 'TOO_FAST';

// The wrong guesses for the word on screen, kept by side: a team, or a player in solo mode.
export class Attempts {
  // By side: what they typed, under its normalized form.
  private wrong = new Map<string, Map<string, string>>();
  private byPlayer = new Map<string, number>();
  private lastAt = new Map<string, number>();

  constructor(private readonly sideOf: (playerId: string) => string) {}

  triedBy(side: string): ReadonlyMap<string, string> {
    return this.wrong.get(side) ?? new Map();
  }

  wrongOf(playerId: string) {
    return this.triedBy(this.sideOf(playerId)).size;
  }

  // Made by this player, whatever the side.
  madeBy(playerId: string) {
    return this.byPlayer.get(playerId) ?? 0;
  }

  // Those of the side, without the first one of each player.
  afterFirstOf(playerId: string) {
    const side = this.sideOf(playerId);
    return [...this.byPlayer].reduce((sum, [id, made]) => sum + (this.sideOf(id) === side ? made - 1 : 0), 0);
  }

  isBlocked(playerId: string) {
    return this.wrongOf(playerId) >= MAX_WRONG_GUESSES;
  }

  get total() {
    return [...this.wrong.values()].reduce((sum, guesses) => sum + guesses.size, 0);
  }

  clear() {
    this.wrong.clear();
    this.byPlayer.clear();
    this.lastAt.clear();
  }

  // Keeps the guess if it is wrong. A long phrase can have a typing mistake.
  check(playerId: string, text: string, answers: readonly string[], allowsTypo = false): Attempt {
    const guess = normalizeGuess(text);
    const side = this.sideOf(playerId);
    const tried = this.triedBy(side);
    if (guess === '' || tried.has(guess)) return 'repeated';

    const now = Date.now();
    if (now - (this.lastAt.get(playerId) ?? 0) < GUESS_INTERVAL_MS) return 'TOO_FAST';
    this.lastAt.set(playerId, now);

    const isSame = (answer: string) => answer === guess || (allowsTypo && isNearlyEqual(answer, guess));
    if (answers.some((answer) => isSame(normalizeGuess(answer)))) return 'right';
    this.wrong.set(side, new Map(tried).set(guess, text.trim()));
    this.byPlayer.set(playerId, this.madeBy(playerId) + 1);
    return 'wrong';
  }
}
