import type { QuizState, RoomState, WordStep } from '@telequiz/shared';
import chains from '../src/bank/catena.json';
import bank from '../src/bank/quiz.json';
import { normalizeGuess } from '../src/normalize';

type Step = QuizState['step'];

export function quizAt<S extends Step>(room: RoomState, step: S) {
  if (room.game?.kind !== 'quiz' || room.game.step !== step) throw new Error(`Expected step ${step}, got ${room.game?.step}`);
  return room.game as Extract<QuizState, { step: S }>;
}

export function correctChoice(room: RoomState): number {
  const { question } = quizAt(room, 'question');
  const source = bank.find((q) => q.text === question.text)!;
  return question.options.indexOf(source.options[source.correctIndex]);
}

export const wrongChoice = (room: RoomState) => (correctChoice(room) + 1) % 4;

export function wordAt(room: RoomState): WordStep {
  if (room.game?.kind !== 'catena' || room.game.step !== 'word') throw new Error(`Expected a word, got ${room.game?.step}`);
  return room.game;
}

export function chainAt(room: RoomState) {
  const { before, after } = wordAt(room);
  return chains.find((c) => c.words[0] === before && c.words[2] === after)!;
}

export const hiddenWord = (room: RoomState) => chainAt(room).words[1];

// Looks for the word inside every text of a JSON payload.
export function leaksWord(payload: string, word: string) {
  const texts = (payload.match(/"(?:[^"\\]|\\.)*"/g) ?? []).map(normalizeGuess);
  return texts.some((text) => text.includes(normalizeGuess(word)));
}
