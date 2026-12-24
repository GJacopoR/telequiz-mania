import { CURIOSITY, QUIZ_REVEAL_MS, type OwnMove, type Question, type QuizState } from '@telequiz/shared';
import { BaseGame, type GamePlayer, type GameSnapshot } from './base-game';
import bank from './bank/quiz.json';
import { drawFresh, interleave, pickVaried, shuffle } from './draw';
import type { FlaggedItems } from './flagged-items';
import type { PlayedItems } from './played-items';

const QUESTION_MS = 20_000;
// Long enough for Telio to read a curiosity after the answer.
const CURIOSITY_REVEAL_MS = 12_000;
const MAX_CURIOSITIES_IN_A_ROW = 2;

interface BankQuestion extends Question {
  id: string;
  difficulty: number;
  theme?: string;
  subject?: string;
  curiosita?: string;
  correctIndex: number;
}

type QuizMove = { choice: number; points: number };

export interface QuizSnapshot extends GameSnapshot<QuizMove> {
  index: number;
  questions: BankQuestion[];
}

function shuffleOptions(question: BankQuestion): BankQuestion {
  const options = shuffle(question.options);
  return { ...question, options, correctIndex: options.indexOf(question.options[question.correctIndex]) };
}

export class Quiz extends BaseGame<QuizMove> {
  private index = -1;
  private readonly questions: BankQuestion[];

  constructor(
    count: number,
    private readonly history: PlayedItems,
    blacklist: FlaggedItems,
    getPlayers: () => GamePlayer[],
    onTimer: () => void,
    resumed?: { saved: QuizSnapshot; shiftMs: number },
  ) {
    super(getPlayers, onTimer);
    if (resumed) {
      this.index = resumed.saved.index;
      this.questions = resumed.saved.questions;
      this.resumeFrom(resumed.saved, resumed.shiftMs);
      return;
    }
    const available = (bank as BankQuestion[]).filter(({ id }) => !blacklist.has('quiz', id));
    const played = history.of('quiz');
    // Half of the match is Curiosità, as long as there are enough of them.
    const curiosities = drawFresh(available.filter((q) => q.category === CURIOSITY), Math.floor(count / 2), played, pickVaried);
    const others = drawFresh(available.filter((q) => q.category !== CURIOSITY), count - curiosities.length, played, pickVaried);
    const extra = drawFresh(
      available.filter((q) => q.category === CURIOSITY && !curiosities.includes(q)),
      count - curiosities.length - others.length,
      played,
      pickVaried,
    );
    this.questions = interleave([...curiosities, ...extra], others, MAX_CURIOSITIES_IN_A_ROW).map(shuffleOptions);
    this.startQuestion();
  }

  protected get revealMs() {
    return this.curiosity() ? CURIOSITY_REVEAL_MS : QUIZ_REVEAL_MS;
  }

  toSnapshot(): QuizSnapshot {
    return { ...this.baseSnapshot(), index: this.index, questions: this.questions };
  }

  toState(): QuizState {
    const base = {
      kind: 'quiz' as const,
      index: this.index,
      total: this.questions.length,
      standings: this.standings(),
      teams: this.teamStandings(),
    };
    const { correctIndex, category, text, options } = this.questions[this.index];
    const question = { category, text, options };

    if (this.step === 'round') {
      return { ...base, step: 'question', question, ...this.timing(), answeredIds: [...this.moves.keys()] };
    }
    if (this.step === 'reveal') {
      const results = this.results.map(({ playerId, move }) => ({
        playerId,
        choice: move?.choice ?? null,
        points: move?.points ?? 0,
      }));
      const picks = options.map((_, i) => results.filter((r) => r.choice === i).length);
      return { ...base, step: 'reveal', question, correctIndex, picks, results, curiosita: this.curiosity() };
    }
    return { ...base, step: this.step };
  }

  // The question on screen, or the last one shown.
  itemAt(index: number) {
    return index === this.index ? this.questions[index].id : null;
  }

  ownMove(playerId: string): OwnMove | null {
    const move = this.moves.get(playerId);
    return this.step === 'round' && move ? { kind: 'quiz', choice: move.choice } : null;
  }

  // Returns the locked choice, which is the first one received.
  answer(playerId: string, index: number, choice: number): number | null {
    const { options, correctIndex } = this.questions[this.index];
    const isValid = Number.isInteger(choice) && choice >= 0 && choice < options.length;
    if (this.step !== 'round' || index !== this.index || !isValid) return null;

    const locked = this.moves.get(playerId);
    if (locked) return locked.choice;
    this.moves.set(playerId, { choice, points: choice === correctIndex ? this.speedPoints() : 0 });
    this.revealIfComplete();
    return choice;
  }

  next(): boolean {
    if (this.step !== 'reveal' && this.step !== 'leaderboard') return false;
    if (this.isLast()) this.finish();
    else this.startQuestion();
    return true;
  }

  protected afterReveal() {
    this.step = this.isLast() ? 'finished' : 'leaderboard';
  }

  // Only told once the answer is out, since it could give it away.
  private curiosity() {
    return this.questions[this.index].curiosita ?? null;
  }

  private startQuestion() {
    this.index++;
    this.history.mark('quiz', this.questions[this.index].id);
    this.startRound(QUESTION_MS);
  }

  private isLast() {
    return this.index === this.questions.length - 1;
  }
}
