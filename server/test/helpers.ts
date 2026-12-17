import type { LinkStep, QuizState, RoomState } from '@telequiz/shared';
import { normalizeGuess } from '../src/catena';
import chains from '../src/chains.json';
import bank from '../src/questions.json';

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

export function linkAt(room: RoomState): LinkStep {
  if (room.game?.kind !== 'catena' || room.game.step !== 'link') throw new Error(`Expected a link, got ${room.game?.step}`);
  return room.game;
}

export function hiddenWord(room: RoomState): string {
  const { words, active } = linkAt(room);
  return chains.find((c) => c.words[0] === words[0] && c.words[2] === words[2])!.words[active];
}

// Every hidden word of the chain that clients must not know yet.
export function secretWords(room: RoomState): string[] {
  const { words } = linkAt(room);
  const chain = chains.find((c) => c.words[0] === words[0] && c.words[2] === words[2])!;
  return chain.words.filter((_, i) => words[i] === null);
}

// Looks inside every text of a JSON payload.
export const leaks = (payload: string, secrets: string[]) => {
  const texts = (payload.match(/"(?:[^"\\]|\\.)*"/g) ?? []).map(normalizeGuess);
  return secrets.filter((word) => texts.some((text) => text.includes(normalizeGuess(word))));
};
