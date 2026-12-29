import type { ClueStep, QuizState, RoomState, WordStep } from '@telequiz/shared';
import chains from '../src/bank/catena.json';
import threads from '../src/bank/filo.json';
import bank from '../src/bank/quiz.json';
import type { Lettere } from '../src/lettere';
import { normalizeGuess } from '../src/normalize';
import type { Room } from '../src/room';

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

export function clueAt(room: RoomState): ClueStep {
  if (room.game?.kind !== 'filo' || room.game.step !== 'clue') throw new Error(`Expected a clue, got ${room.game?.step}`);
  return room.game;
}

// No two threads open with the same clue.
export const threadAt = (room: RoomState) => threads.find((t) => t.clues[0].word === clueAt(room).clues[0])!;

// Looks for the word inside every text of a JSON payload.
export function leaksWord(payload: string, word: string) {
  const texts = (payload.match(/"(?:[^"\\]|\\.)*"/g) ?? []).map(normalizeGuess);
  return texts.some((text) => text.includes(normalizeGuess(word)));
}

// The board shows only some letters, and two phrases can look the same.
export const phraseOf = (room: Room) => (room['game'] as Lettere)['current'];
