import { CURIOSITY, QUIZ_REVEAL_MS, isUntimed, type OwnMove, type Question, type QuizState } from '@telequiz/shared';
import { BaseGame, type GamePlayer } from './base-game';
import bank from './bank/quiz.json';
import { drawFresh, interleave, pickVaried, shuffle } from './draw';
import type { FlaggedItems } from './flagged-items';
import type { PlayedItems } from './played-items';

const QUESTION_MS = 20_000;
// Long enough for Telio to read a curiosity after the answer.
const CURIOSITY_REVEAL_MS = 12_000;
const MAX_CURIOSITIES_IN_A_ROW = 2;
// Longer than Telio needs to read a question, for a voice that never says it is over.
const readingLimit = (text: string) => 6_000 + text.length * 110;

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
  readonly isTimed: boolean;
  private index = -1;
  private isReading = false;
  private readonly questions: BankQuestion[];

  constructor(
    count: number,
    private readonly history: PlayedItems,
    blacklist: FlaggedItems,
    getPlayers: () => GamePlayer[],
    onTimer: () => void,
    isRace: boolean,
    // Asked at every question: Telio can be turned off during a match.
    private readonly isRead: () => boolean,
  ) {
    super(getPlayers, onTimer, isRace);
    this.isTimed = !isUntimed('quiz', count);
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

  toState(): QuizState {
    const base = {
      kind: 'quiz' as const,
      matchId: this.matchId,
      isTimed: this.isTimed,
      isRace: this.isRace,
      index: this.index,
      total: this.questions.length,
      standings: this.standings(),
      teams: this.teamStandings(),
    };
    const { correctIndex, category, text, options } = this.questions[this.index];
    const question = { category, text, options };

    if (this.step === 'round') {
      const timing = this.isTimed && !this.isReading ? this.timing() : { endsAt: null, durationMs: null, serverNow: Date.now() };
      return { ...base, step: 'question', question, isReading: this.isReading, ...timing, answeredIds: [...this.moves.keys()] };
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
    if (this.step !== 'round' || this.isReading || index !== this.index || !isValid) return null;

    const locked = this.moves.get(playerId);
    if (locked) return locked.choice;
    const isRight = choice === correctIndex;
    const prize = this.isTimed ? this.speedPoints() : 1;
    this.moves.set(playerId, { choice, points: isRight ? prize : 0 });
    this.endIfOver(isRight);
    return choice;
  }

  // Everyone can answer from now on, and the time starts.
  endReading(index = this.index): boolean {
    if (this.step !== 'round' || !this.isReading || index !== this.index) return false;
    this.isReading = false;
    if (this.isTimed) this.restartTimer(QUESTION_MS);
    else this.dispose();
    return true;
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
    const { id, text } = this.questions[this.index];
    this.history.mark('quiz', id);
    this.isReading = this.isRead();
    if (this.isReading) this.startRound(readingLimit(text), () => this.endReading());
    else this.startRound(this.isTimed ? QUESTION_MS : null);
  }

  private isLast() {
    return this.index === this.questions.length - 1;
  }
}
