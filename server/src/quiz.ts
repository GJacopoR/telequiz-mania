import type { OwnMove, Question, QuizState } from '@telequiz/shared';
import { BaseGame, type GamePlayer } from './base-game';
import bank from './bank/quiz.json';
import { drawFresh, pickVaried, shuffle } from './draw';
import type { Blacklist } from './blacklist';
import type { History } from './history';

const QUESTION_MS = 20_000;
const REVEAL_MS = 6_000;
// The time to read a curiosity, shown at most once every few questions so that the match keeps its pace.
const CURIOSITY_MS = 5_000;
const QUESTIONS_PER_CURIOSITY = 5;

interface BankQuestion extends Question {
  id: string;
  difficulty: number;
  theme?: string;
  subject?: string;
  curiosita?: string;
  correctIndex: number;
}

function shuffleOptions(question: BankQuestion): BankQuestion {
  const options = shuffle(question.options);
  return { ...question, options, correctIndex: options.indexOf(question.options[question.correctIndex]) };
}

export class Quiz extends BaseGame<{ choice: number; points: number }> {
  private index = -1;
  private readonly questions: BankQuestion[];
  private readonly withCuriosity: Set<number>;

  constructor(
    count: number,
    private readonly history: History,
    blacklist: Blacklist,
    getPlayers: () => GamePlayer[],
    onTimer: () => void,
  ) {
    super(getPlayers, onTimer);
    this.questions = drawFresh(
      (bank as BankQuestion[]).filter(({ id }) => !blacklist.has('quiz', id)),
      count,
      history.of('quiz'),
      pickVaried,
    ).map(shuffleOptions);
    const cap = Math.ceil(this.questions.length / QUESTIONS_PER_CURIOSITY);
    const indexes = this.questions.flatMap((q, i) => (q.curiosita ? [i] : []));
    this.withCuriosity = new Set(indexes.slice(0, cap));
    this.startQuestion();
  }

  protected get revealMs() {
    return REVEAL_MS + (this.curiosity() ? CURIOSITY_MS : 0);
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
    return this.withCuriosity.has(this.index) ? this.questions[this.index].curiosita! : null;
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
