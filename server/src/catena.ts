import { MAX_WRONG_GUESSES, wrongGuessPenalty, type CatenaOwn, type CatenaState, type ChainLink } from '@telequiz/shared';
import { BaseGame, type GamePlayer } from './base-game';
import bank from './chains.json';
import { drawFresh } from './draw';

const WORD_SECONDS = 30;
const MIN_POINTS = 200;
const GUESS_INTERVAL_MS = 500;
const WORDS_PER_LEADERBOARD = 5;

export interface Chain {
  // The middle word is hidden.
  words: [before: string, hidden: string, after: string];
  links: [before: ChainLink, after: ChainLink];
  accept: string[];
}

export type GuessResult = { outcome: 'right' | 'wrong' | 'repeated'; own: CatenaOwn } | 'TOO_FAST' | 'NOT_ALLOWED';

// Ignores case, accents, spaces and punctuation.
export const normalizeGuess = (text: string) =>
  text
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^a-z]/g, '');

// Counts the first letter too.
export const maxShownLetters = (length: number) => Math.min(Math.floor(length * 0.75), length - 1);

export class Catena extends BaseGame<{ points: number }> {
  protected readonly revealMs = 6_000;
  private readonly chains: Chain[];
  private index = -1;
  private hints = 0;
  private wrongGuesses = new Map<string, Set<string>>();
  private lastGuessAt = new Map<string, number>();

  constructor(count: number, used: Set<Chain>, getPlayers: () => GamePlayer[], onTimer: () => void) {
    super(getPlayers, onTimer);
    this.chains = drawFresh(bank as Chain[], count, used);
    this.startWord();
  }

  toState(): CatenaState {
    const { words, links } = this.current;
    const base = {
      kind: 'catena' as const,
      index: this.index,
      total: this.chains.length,
      standings: this.standings(),
      teams: this.teamStandings(),
    };

    if (this.step === 'round') {
      const wrongGuesses = [...this.wrongGuesses.values()].reduce((sum, guesses) => sum + guesses.size, 0);
      return {
        ...base,
        step: 'word',
        ...this.timing(),
        before: words[0],
        after: words[2],
        prefix: this.prefix(this.hints),
        solvedIds: [...this.moves.keys()],
        wrongGuesses,
      };
    }
    if (this.step === 'reveal') {
      const results = this.results.map(({ playerId, move }) => ({
        playerId,
        points: move?.points ?? 0,
        wrong: this.wrongOf(playerId),
      }));
      return { ...base, step: 'reveal', words, links, results };
    }
    return { ...base, step: this.step };
  }

  ownMove(playerId: string): CatenaOwn | null {
    if (this.step !== 'round') return null;
    const wrong = this.wrongOf(playerId);
    return {
      kind: 'catena',
      prefix: this.prefix(this.hints + wrong),
      wrong,
      isBlocked: wrong >= MAX_WRONG_GUESSES,
      word: this.moves.has(playerId) ? this.current.words[1] : null,
    };
  }

  // `index` identifies the word, so a late guess cannot count for the next one.
  guess(playerId: string, index: number, text: string): GuessResult {
    const isBlocked = this.wrongOf(playerId) >= MAX_WRONG_GUESSES;
    if (this.step !== 'round' || index !== this.index || isBlocked) return 'NOT_ALLOWED';

    const reply = (outcome: 'right' | 'wrong' | 'repeated') => ({ outcome, own: this.ownMove(playerId)! });
    if (this.moves.has(playerId)) return reply('right');

    const guess = normalizeGuess(text);
    const tried = this.wrongGuesses.get(playerId) ?? new Set<string>();
    if (guess === '' || tried.has(guess)) return reply('repeated');

    const now = Date.now();
    if (now - (this.lastGuessAt.get(playerId) ?? 0) < GUESS_INTERVAL_MS) return 'TOO_FAST';
    this.lastGuessAt.set(playerId, now);

    const { words, accept } = this.current;
    const isRight = [words[1], ...accept].some((word) => normalizeGuess(word) === guess);
    if (isRight) {
      const points = Math.max(MIN_POINTS, this.speedPoints(wrongGuessPenalty(tried.size)));
      this.moves.set(playerId, { points });
    } else {
      this.wrongGuesses.set(playerId, tried.add(guess));
    }
    const result = reply(isRight ? 'right' : 'wrong');
    this.revealIfComplete();
    return result;
  }

  hint(): boolean {
    if (this.step !== 'round' || 1 + this.hints >= maxShownLetters(this.letters.length)) return false;
    this.hints++;
    return true;
  }

  next(): boolean {
    if (this.step !== 'reveal' && this.step !== 'leaderboard') return false;
    const played = this.index + 1;

    if (played === this.chains.length) {
      this.finish();
    } else if (this.step === 'reveal' && played % WORDS_PER_LEADERBOARD === 0) {
      this.dispose();
      this.step = 'leaderboard';
    } else {
      this.startWord();
    }
    return true;
  }

  protected afterReveal() {
    this.next();
  }

  // A player out of guesses has nothing left to do, so nobody waits for them.
  protected isDone(playerId: string) {
    return super.isDone(playerId) || this.wrongOf(playerId) >= MAX_WRONG_GUESSES;
  }

  private get current() {
    return this.chains[this.index];
  }

  private get letters() {
    return [...this.current.words[1].toUpperCase()];
  }

  private prefix(extraLetters: number) {
    return this.letters.slice(0, Math.min(1 + extraLetters, maxShownLetters(this.letters.length))).join('');
  }

  private wrongOf(playerId: string) {
    return this.wrongGuesses.get(playerId)?.size ?? 0;
  }

  private startWord() {
    this.index++;
    this.hints = 0;
    this.wrongGuesses.clear();
    this.lastGuessAt.clear();
    this.startRound(WORD_SECONDS * 1000);
  }
}
