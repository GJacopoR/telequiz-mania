import { randomInt } from 'node:crypto';
import type { Question, QuestionCount, QuizState, RoundResult, Standing } from '@telequiz/shared';
import bank from './questions.json';

const QUESTION_MS = 20_000;
const REVEAL_MS = 6_000;
const BASE_POINTS = 1000;
const SPEED_BONUS = 500;

export interface BankQuestion extends Question {
  correctIndex: number;
}

export interface QuizPlayer {
  id: string;
  nickname: string;
  present: boolean;
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Questions not asked yet come first; `usedQuestions` carries over between matches.
function drawQuestions(count: QuestionCount, usedQuestions: Set<BankQuestion>): BankQuestion[] {
  const fresh = shuffle(bank.filter((q) => !usedQuestions.has(q)));
  const used = shuffle([...usedQuestions]);
  const picked = [...fresh, ...used].slice(0, count);
  if (fresh.length < count) usedQuestions.clear();
  picked.forEach((q) => usedQuestions.add(q));

  return shuffle(picked).map((q) => {
    const options = shuffle(q.options);
    return { ...q, options, correctIndex: options.indexOf(q.options[q.correctIndex]) };
  });
}

export class Quiz {
  private step: QuizState['step'] = 'question';
  private index = -1;
  private endsAt = 0;
  private timer?: NodeJS.Timeout;
  private answers = new Map<string, { choice: number; points: number }>();
  private results: RoundResult[] = [];
  private scores = new Map<string, number>();
  private readonly questions: BankQuestion[];

  constructor(
    count: QuestionCount,
    usedQuestions: Set<BankQuestion>,
    private readonly getPlayers: () => QuizPlayer[],
    private readonly onTimer: () => void,
  ) {
    this.questions = drawQuestions(count, usedQuestions);
    this.startQuestion();
  }

  toState(): QuizState {
    const base = { index: this.index, total: this.questions.length, standings: this.getStandings() };
    const { correctIndex, category, text, options } = this.questions[this.index];
    const question = { category, text, options };

    if (this.step === 'question') {
      return {
        ...base,
        step: 'question',
        question,
        endsAt: this.endsAt,
        durationMs: QUESTION_MS,
        serverNow: Date.now(),
        answeredIds: [...this.answers.keys()],
      };
    }
    if (this.step === 'reveal') {
      const picks = options.map((_, i) => this.results.filter((r) => r.choice === i).length);
      return { ...base, step: 'reveal', question, correctIndex, picks, results: this.results };
    }
    return { ...base, step: this.step };
  }

  choiceOf(playerId: string): number | null {
    return this.step === 'question' ? (this.answers.get(playerId)?.choice ?? null) : null;
  }

  // Returns the locked choice, which is the first one received.
  answer(playerId: string, index: number, choice: number): number | null {
    const { options, correctIndex } = this.questions[this.index];
    const isValid = Number.isInteger(choice) && choice >= 0 && choice < options.length;
    if (this.step !== 'question' || index !== this.index || !isValid) return null;

    if (!this.answers.has(playerId)) {
      const timeLeft = Math.max(0, this.endsAt - Date.now()) / QUESTION_MS;
      const points = choice === correctIndex ? BASE_POINTS + Math.round(SPEED_BONUS * timeLeft) : 0;
      this.answers.set(playerId, { choice, points });
      this.revealIfComplete();
    }
    return this.answers.get(playerId)!.choice;
  }

  revealIfComplete() {
    const present = this.getPlayers().filter((p) => p.present);
    if (present.length > 0 && present.every((p) => this.answers.has(p.id))) this.skipTimer();
  }

  skipTimer(): boolean {
    if (this.step !== 'question') return false;
    this.step = 'reveal';
    this.results = this.getPlayers().map(({ id }) => {
      const answer = this.answers.get(id);
      return { playerId: id, choice: answer?.choice ?? null, points: answer?.points ?? 0 };
    });
    for (const { playerId, points } of this.results) this.scores.set(playerId, this.scoreOf(playerId) + points);
    this.schedule(REVEAL_MS, () => {
      this.step = this.isLast() ? 'finished' : 'leaderboard';
    });
    return true;
  }

  next(): boolean {
    if (this.step !== 'reveal' && this.step !== 'leaderboard') return false;
    if (this.isLast()) {
      this.dispose();
      this.step = 'finished';
    } else {
      this.startQuestion();
    }
    return true;
  }

  isFinished() {
    return this.step === 'finished';
  }

  dispose() {
    clearTimeout(this.timer);
  }

  private startQuestion() {
    this.index++;
    this.step = 'question';
    this.answers.clear();
    this.endsAt = Date.now() + QUESTION_MS;
    this.schedule(QUESTION_MS, () => this.skipTimer());
  }

  private schedule(ms: number, action: () => void) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      action();
      this.onTimer();
    }, ms);
  }

  private isLast() {
    return this.index === this.questions.length - 1;
  }

  private scoreOf(playerId: string) {
    return this.scores.get(playerId) ?? 0;
  }

  private getStandings(): Standing[] {
    const players = this.getPlayers().map(({ id, nickname }) => ({ playerId: id, nickname, score: this.scoreOf(id) }));
    return players
      .map((p) => ({ ...p, rank: 1 + players.filter((other) => other.score > p.score).length }))
      .sort((a, b) => a.rank - b.rank);
  }
}
