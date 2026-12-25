import {
  FILO_CLUES,
  FILO_CLUE_POINTS,
  FILO_CLUE_SECONDS,
  FILO_LAST_CLUE_SECONDS,
  FILO_LENGTH_AT_CLUE,
  FILO_LETTER_AT_CLUE,
  FILO_MIN_POINTS,
  FILO_REVEAL_SECONDS,
  MAX_WRONG_GUESSES,
  TEAMS,
  wrongGuessPenalty,
  type FiloOwn,
  type FiloState,
  type TeamId,
  type ThreadClue,
} from '@telequiz/shared';
import { Attempts } from './attempts';
import { BaseGame, type GamePlayer } from './base-game';
import bank from './bank/filo.json';
import { drawAvoiding, pickVaried } from './draw';
import type { FlaggedItems } from './flagged-items';
import type { PlayedItems } from './played-items';

const WORDS_PER_LEADERBOARD = 5;
// Out of ten words: three easy, five medium, two hard.
const DIFFICULTY_WEIGHTS: Record<number, number> = { 1: 3, 2: 5, 3: 2 };

export interface Thread {
  id: string;
  word: string;
  // From the hardest to the easiest.
  clues: ThreadClue[];
  accept: string[];
  difficulty: number;
}

export type FiloGuessResult = { outcome: 'right' | 'wrong' | 'repeated'; own: FiloOwn } | 'TOO_FAST' | 'NOT_ALLOWED';

export class Filo extends BaseGame<{ points: number; shown: number }> {
  private readonly threads: Thread[];
  private index = -1;
  private shown = 0;
  private readonly attempts = new Attempts((playerId) => this.sideOf(playerId));

  constructor(
    count: number,
    private readonly history: PlayedItems,
    blacklist: FlaggedItems,
    getPlayers: () => GamePlayer[],
    onTimer: () => void,
    // Hidden words already drawn in the same tournament.
    avoid: ReadonlySet<string> = new Set(),
  ) {
    super(getPlayers, onTimer);
    this.threads = drawAvoiding(
      (bank as Thread[]).filter(({ id }) => !blacklist.has('filo', id)),
      count,
      history.of('filo'),
      avoid,
      (thread) => thread.word,
      (candidates, n) => pickVaried(candidates, n, DIFFICULTY_WEIGHTS),
    );
    this.startWord();
  }

  get hiddenWords() {
    return this.threads.map((thread) => thread.word);
  }

  protected get revealMs() {
    return FILO_REVEAL_SECONDS * 1000;
  }

  toState(): FiloState {
    const { word, clues } = this.current;
    const base = {
      kind: 'filo' as const,
      index: this.index,
      total: this.threads.length,
      standings: this.standings(),
      teams: this.teamStandings(),
    };

    if (this.step === 'round') {
      return {
        ...base,
        step: 'clue',
        ...this.timing(),
        clues: clues.slice(0, this.shown).map((clue) => clue.word),
        length: this.shown >= FILO_LENGTH_AT_CLUE ? [...word].length : null,
        letter: this.shown >= FILO_LETTER_AT_CLUE ? word[0].toUpperCase() : null,
        solvedIds: [...this.moves.keys()],
        wrongGuesses: this.attempts.total,
        teamWrong: this.teams && (Object.fromEntries(TEAMS.map(({ id }) => [id, this.attempts.triedBy(id).size])) as Record<TeamId, number>),
      };
    }
    if (this.step === 'reveal') {
      const results = this.results.map(({ playerId, move }) => ({
        playerId,
        points: move?.points ?? 0,
        wrong: this.attempts.wrongOf(playerId),
        charged: this.attempts.afterFirstOf(playerId),
        shown: move?.shown ?? 0,
      }));
      return { ...base, step: 'reveal', word, clues: clues.map(({ word: clue, type, text }) => ({ word: clue, type, text })), results };
    }
    return { ...base, step: this.step };
  }

  // The thread on screen, or the last one shown.
  itemAt(index: number) {
    return index === this.index ? this.current.id : null;
  }

  ownMove(playerId: string): FiloOwn | null {
    if (this.step !== 'round') return null;
    const wrong = this.attempts.wrongOf(playerId);
    return {
      kind: 'filo',
      wrong,
      charged: this.attempts.afterFirstOf(playerId),
      myWrong: this.attempts.madeBy(playerId),
      tried: [...this.attempts.triedBy(this.sideOf(playerId)).values()],
      isBlocked: wrong >= MAX_WRONG_GUESSES,
      word: this.moves.has(playerId) ? this.current.word : null,
    };
  }

  // `index` identifies the word, so a late guess cannot count for the next one.
  guess(playerId: string, index: number, text: string): FiloGuessResult {
    if (this.step !== 'round' || index !== this.index || this.attempts.isBlocked(playerId)) return 'NOT_ALLOWED';

    const reply = (outcome: 'right' | 'wrong' | 'repeated') => ({ outcome, own: this.ownMove(playerId)! });
    if (this.moves.has(playerId)) return reply('right');

    const { word, accept } = this.current;
    const attempt = this.attempts.check(playerId, text, [word, ...accept]);
    if (attempt === 'TOO_FAST') return attempt;
    if (attempt === 'repeated') return reply(attempt);

    const isRight = attempt === 'right';
    if (isRight) {
      // The first wrong guess of each player on each word is free.
      const points = Math.max(FILO_MIN_POINTS, FILO_CLUE_POINTS[this.shown - 1] - wrongGuessPenalty(this.attempts.afterFirstOf(playerId)));
      this.moves.set(playerId, { points, shown: this.shown });
    }
    const result = reply(attempt);
    if (isRight && this.teams) this.skipTimer();
    else this.revealIfComplete();
    return result;
  }

  // The host shows the next clue at once.
  hint(): boolean {
    if (this.step !== 'round' || this.shown >= FILO_CLUES) return false;
    this.showClue();
    return true;
  }

  next(): boolean {
    if (this.step !== 'reveal' && this.step !== 'leaderboard') return false;
    const played = this.index + 1;

    if (played === this.threads.length) {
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
    return super.isDone(playerId) || this.attempts.isBlocked(playerId);
  }

  // Only the first right guess scores, for the whole team.
  protected teamPoints(members: GamePlayer[]) {
    return members.reduce((sum, { id }) => sum + (this.moves.get(id)?.points ?? 0), 0);
  }

  private get current() {
    return this.threads[this.index];
  }

  private showClue() {
    this.shown++;
    if (this.shown < FILO_CLUES) this.restartTimer(FILO_CLUE_SECONDS * 1000, () => this.showClue());
    else this.restartTimer(FILO_LAST_CLUE_SECONDS * 1000);
  }

  private startWord() {
    this.index++;
    this.history.mark('filo', this.current.id);
    this.attempts.clear();
    this.shown = 0;
    this.startRound(FILO_CLUE_SECONDS * 1000);
    this.showClue();
  }
}
