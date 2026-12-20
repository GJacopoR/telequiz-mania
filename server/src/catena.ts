import { MAX_WRONG_GUESSES, TEAMS, wrongGuessPenalty, type CatenaOwn, type CatenaState, type ChainLink, type TeamId } from '@telequiz/shared';
import { BaseGame, type GamePlayer } from './base-game';
import bank from './bank/catena.json';
import { drawFresh } from './draw';
import type { Blacklist } from './blacklist';
import type { History } from './history';
import { normalizeGuess } from './normalize';

const WORD_SECONDS = 30;
const MIN_POINTS = 200;
const GUESS_INTERVAL_MS = 500;
const WORDS_PER_LEADERBOARD = 5;

export interface Chain {
  id: string;
  // The middle word is hidden.
  words: [before: string, hidden: string, after: string];
  links: [before: ChainLink, after: ChainLink];
  accept: string[];
}

export type GuessResult = { outcome: 'right' | 'wrong' | 'repeated'; own: CatenaOwn } | 'TOO_FAST' | 'NOT_ALLOWED';

// Counts the first letter too.
export const maxShownLetters = (length: number) => Math.min(Math.floor(length * 0.75), length - 1);

export class Catena extends BaseGame<{ points: number }> {
  private readonly chains: Chain[];
  private index = -1;
  private hints = 0;
  // By side: what they typed, under its normalized form.
  private wrongGuesses = new Map<string, Map<string, string>>();
  private lastGuessAt = new Map<string, number>();

  constructor(
    count: number,
    private readonly history: History,
    blacklist: Blacklist,
    getPlayers: () => GamePlayer[],
    onTimer: () => void,
  ) {
    super(getPlayers, onTimer);
    this.chains = drawFresh(
      (bank as Chain[]).filter(({ id }) => !blacklist.has('catena', id)),
      count,
      history.of('catena'),
    );
    this.startWord();
  }

  // Teams race for each word, so the solution stays up for less.
  protected get revealMs() {
    return this.teams ? 4_000 : 6_000;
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
        teamWrong: this.teams && (Object.fromEntries(TEAMS.map(({ id }) => [id, this.triedBy(id).size])) as Record<TeamId, number>),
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

  // The chain on screen, or the last one shown.
  itemAt(index: number) {
    return index === this.index ? this.current.id : null;
  }

  ownMove(playerId: string): CatenaOwn | null {
    if (this.step !== 'round') return null;
    const wrong = this.wrongOf(playerId);
    return {
      kind: 'catena',
      prefix: this.prefix(this.hints + wrong),
      wrong,
      tried: [...this.triedBy(this.sideOf(playerId)).values()],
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
    const side = this.sideOf(playerId);
    const tried = this.triedBy(side);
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
      this.wrongGuesses.set(side, new Map(tried).set(guess, text.trim()));
    }
    const result = reply(isRight ? 'right' : 'wrong');
    if (isRight && this.teams) this.skipTimer();
    else this.revealIfComplete();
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

  // Only the first right guess scores, for the whole team.
  protected teamPoints(members: GamePlayer[]) {
    return members.reduce((sum, { id }) => sum + (this.moves.get(id)?.points ?? 0), 0);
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
    return this.triedBy(this.sideOf(playerId)).size;
  }

  private triedBy(side: string): ReadonlyMap<string, string> {
    return this.wrongGuesses.get(side) ?? new Map();
  }

  private startWord() {
    this.index++;
    this.history.mark('catena', this.current.id);
    this.hints = 0;
    this.wrongGuesses.clear();
    this.lastGuessAt.clear();
    this.startRound(WORD_SECONDS * 1000);
  }
}
