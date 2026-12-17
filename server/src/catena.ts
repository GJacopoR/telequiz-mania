import type { CatenaState, OwnMove } from '@telequiz/shared';
import { BaseGame, type GamePlayer } from './base-game';
import bank from './chains.json';
import { drawFresh } from './draw';

const LINK_MS = 25_000;
const HINT_PENALTY = 250;
const GUESS_INTERVAL_MS = 500;
const MIN_HIDDEN_LETTERS = 2;

// Words at odd positions are hidden; links[i] explains words[i] and words[i + 1].
export interface Chain {
  words: string[];
  links: string[];
  accept?: Record<string, string[] | undefined>;
}

export type GuessResult = { word: string | null } | 'TOO_FAST' | 'NOT_ALLOWED';

// Ignores case, accents, spaces and punctuation.
export const normalizeGuess = (text: string) =>
  text
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^a-z]/g, '');

export class Catena extends BaseGame<{ points: number }> {
  protected readonly revealMs = 5_000;
  private readonly chains: Chain[];
  private chain = 0;
  private active = 1;
  private shownLetters = 1;
  private hasHostHint = true;
  private lastGuessAt = new Map<string, number>();

  constructor(count: number, used: Set<Chain>, getPlayers: () => GamePlayer[], onTimer: () => void) {
    super(getPlayers, onTimer);
    this.chains = drawFresh(bank as Chain[], count, used);
    this.startLink(1);
  }

  toState(): CatenaState {
    const { words, links } = this.current;
    const base = { kind: 'catena' as const, chain: this.chain, chains: this.chains.length, standings: this.standings() };
    if (this.step === 'leaderboard' || this.step === 'finished') return { ...base, step: this.step };

    const isReveal = this.step === 'reveal';
    const lastShown = isReveal ? this.active : this.active - 1;
    const board = {
      ...base,
      active: this.active,
      words: words.map((word, i) => (i % 2 === 0 || i <= lastShown ? word : null)),
    };

    if (isReveal) {
      return {
        ...board,
        step: 'reveal',
        links: [links[this.active - 1], links[this.active]],
        results: this.results.map(({ playerId, move }) => ({ playerId, points: move?.points ?? 0 })),
      };
    }
    return {
      ...board,
      step: 'link',
      ...this.timing(),
      mask: [...this.answer].map((letter, i) => (i < this.shownLetters ? letter.toUpperCase() : null)),
      canHint: this.hasHostHint && this.canShowLetter(),
      solvedIds: [...this.moves.keys()],
    };
  }

  ownMove(playerId: string): OwnMove | null {
    return this.step === 'round' && this.moves.has(playerId) ? { kind: 'catena', word: this.answer } : null;
  }

  // `chain` and `active` identify the link, so a late guess cannot count for the next one.
  guess(playerId: string, chain: number, active: number, text: string): GuessResult {
    if (this.step !== 'round' || chain !== this.chain || active !== this.active) return 'NOT_ALLOWED';
    if (this.moves.has(playerId)) return { word: this.answer };

    const now = Date.now();
    if (now - (this.lastGuessAt.get(playerId) ?? 0) < GUESS_INTERVAL_MS) return 'TOO_FAST';
    this.lastGuessAt.set(playerId, now);

    const accepted = [this.answer, ...(this.current.accept?.[this.answer] ?? [])].map(normalizeGuess);
    if (!accepted.includes(normalizeGuess(text))) return { word: null };

    const { answer } = this;
    this.moves.set(playerId, { points: this.speedPoints(HINT_PENALTY * (this.shownLetters - 1)) });
    this.revealIfComplete();
    return { word: answer };
  }

  hint(): boolean {
    if (this.step !== 'round' || !this.hasHostHint || !this.canShowLetter()) return false;
    this.hasHostHint = false;
    this.shownLetters++;
    return true;
  }

  next(): boolean {
    if (this.step !== 'reveal' && this.step !== 'leaderboard') return false;
    const isChainOver = this.active + 2 >= this.current.words.length;

    if (this.step === 'leaderboard') {
      this.chain++;
      this.startLink(1);
    } else if (!isChainOver) {
      this.startLink(this.active + 2);
    } else if (this.chain === this.chains.length - 1) {
      this.finish();
    } else {
      this.dispose();
      this.step = 'leaderboard';
    }
    return true;
  }

  protected afterReveal() {
    this.next();
  }

  private get current() {
    return this.chains[this.chain];
  }

  private get answer() {
    return this.current.words[this.active];
  }

  private canShowLetter() {
    return [...this.answer].length - this.shownLetters > MIN_HIDDEN_LETTERS;
  }

  private startLink(active: number) {
    this.active = active;
    this.shownLetters = 1;
    this.hasHostHint = true;
    this.lastGuessAt.clear();
    this.startRound(LINK_MS);
    this.schedule(LINK_MS / 2, () => {
      if (this.canShowLetter()) this.shownLetters++;
    });
  }
}
