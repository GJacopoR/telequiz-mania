import type { QuizState, RoomState } from '@telequiz/shared';
import bank from '../src/questions.json';

type Step = QuizState['step'];

export function quizAt<S extends Step>(room: RoomState, step: S) {
  if (room.game?.step !== step) throw new Error(`Expected step ${step}, got ${room.game?.step}`);
  return room.game as Extract<QuizState, { step: S }>;
}

export function correctChoice(room: RoomState): number {
  const { question } = quizAt(room, 'question');
  const source = bank.find((q) => q.text === question.text)!;
  return question.options.indexOf(source.options[source.correctIndex]);
}

export const wrongChoice = (room: RoomState) => (correctChoice(room) + 1) % 4;
