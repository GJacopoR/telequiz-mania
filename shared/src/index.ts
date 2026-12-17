export type GameId = 'quiz' | 'catena' | 'intesa' | 'scossa' | 'ghigliottina';
export type PlayableGameId = 'quiz' | 'catena';
export type Phase = 'lobby' | 'playing';

export interface Game {
  id: GameId;
  title: string;
  available: boolean;
}

export const GAMES: Game[] = [
  { id: 'quiz', title: 'Quiz a risposta multipla', available: true },
  { id: 'catena', title: 'La Catena di Parole', available: true },
  { id: 'intesa', title: 'L’Intesa Vincente', available: false },
  { id: 'scossa', title: 'La Scossa', available: false },
  { id: 'ghigliottina', title: 'La Ghigliottina', available: false },
];

export interface Player {
  id: string;
  nickname: string;
  connected: boolean;
}

export interface RoomState {
  code: string;
  phase: Phase;
  selectedGame: PlayableGameId;
  matchLength: Record<PlayableGameId, number>;
  players: Player[];
  game: GameState | null;
}

// Choices offered in the lobby: questions for the quiz, chains for the catena.
export const MATCH_LENGTHS: Record<PlayableGameId, readonly number[]> = {
  quiz: [5, 10, 15],
  catena: [2, 3, 5],
};

export const MATCH_UNITS: Record<PlayableGameId, string> = { quiz: 'domande', catena: 'catene' };

export interface Question {
  category: string;
  text: string;
  options: string[];
}

export interface Standing {
  playerId: string;
  nickname: string;
  score: number;
  rank: number;
}

export interface RoundResult {
  playerId: string;
  choice: number | null;
  points: number;
}

// `serverNow` lets phones correct their own clock.
interface TimedStep {
  endsAt: number;
  durationMs: number;
  serverNow: number;
}

interface QuizBase {
  kind: 'quiz';
  index: number;
  total: number;
  standings: Standing[];
}

export interface QuestionStep extends QuizBase, TimedStep {
  step: 'question';
  question: Question;
  answeredIds: string[];
}

export interface RevealStep extends QuizBase {
  step: 'reveal';
  question: Question;
  correctIndex: number;
  picks: number[];
  results: RoundResult[];
}

export interface StandingsStep extends QuizBase {
  step: 'leaderboard' | 'finished';
}

export type QuizState = QuestionStep | RevealStep | StandingsStep;

interface CatenaBase {
  kind: 'catena';
  chain: number;
  chains: number;
  standings: Standing[];
}

interface CatenaBoard extends CatenaBase {
  // Null for words still hidden; `active` is the position being guessed.
  words: (string | null)[];
  active: number;
}

export interface LinkStep extends CatenaBoard, TimedStep {
  step: 'link';
  mask: (string | null)[];
  canHint: boolean;
  solvedIds: string[];
}

export interface LinkRevealStep extends CatenaBoard {
  step: 'reveal';
  links: [before: string, after: string];
  results: { playerId: string; points: number }[];
}

export interface CatenaStandingsStep extends CatenaBase {
  step: 'leaderboard' | 'finished';
}

export type CatenaState = LinkStep | LinkRevealStep | CatenaStandingsStep;

export type GameState = QuizState | CatenaState;

// What a player already did in the open round, sent only to that player.
export type OwnMove = { kind: 'quiz'; choice: number } | { kind: 'catena'; word: string };

export type ErrorCode = 'ROOM_NOT_FOUND' | 'INVALID_NICKNAME' | 'NICKNAME_TAKEN' | 'INVALID_TOKEN' | 'TOO_FAST' | 'NOT_ALLOWED';
export type Result<T = unknown> = ({ ok: true } & T) | { ok: false; error: ErrorCode };
export type HostJoinResult = Result<{ room: RoomState; joinUrl: string | null }>;
export type PlayerJoinResult = Result<{ playerToken: string; playerId: string; own: OwnMove | null; room: RoomState }>;
export type PlayerResumeResult = Result<{ playerId: string; own: OwnMove | null; room: RoomState }>;
export type PlayerAnswerResult = Result<{ choice: number }>;
// `word` is the answer after a right guess, null after a wrong one.
export type PlayerGuessResult = Result<{ word: string | null }>;
type Ack<R = Result> = (result: R) => void;

export interface ClientToServerEvents {
  'host:join': (ack: Ack<HostJoinResult>) => void;
  'host:selectGame': (payload: { gameId: GameId }, ack: Ack) => void;
  'host:setMatchLength': (payload: { length: number }, ack: Ack) => void;
  'host:startGame': (ack: Ack) => void;
  'host:skipTimer': (ack: Ack) => void;
  'host:hint': (ack: Ack) => void;
  'host:next': (ack: Ack) => void;
  'host:playAgain': (ack: Ack) => void;
  'host:backToLobby': (ack: Ack) => void;
  'host:removePlayer': (payload: { playerId: string }, ack: Ack) => void;
  'player:join': (payload: { code: string; nickname: string }, ack: Ack<PlayerJoinResult>) => void;
  'player:resume': (payload: { playerToken: string }, ack: Ack<PlayerResumeResult>) => void;
  'player:answer': (payload: { index: number; choice: number }, ack: Ack<PlayerAnswerResult>) => void;
  'player:guess': (payload: { chain: number; active: number; text: string }, ack: Ack<PlayerGuessResult>) => void;
  'player:leave': (ack: Ack) => void;
}

export interface ServerToClientEvents {
  'room:state': (room: RoomState) => void;
  'player:removed': () => void;
}

export const ROOM_CODE_LENGTH = 4;
export const GUESS_MAX = 30;
export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 14;

export const normalizeNickname = (value: string) => value.replace(/\p{Cc}/gu, '').replace(/\s+/g, ' ').trim();

export function isValidNickname(nickname: string) {
  const { length } = [...nickname];
  return length >= NICKNAME_MIN && length <= NICKNAME_MAX;
}
