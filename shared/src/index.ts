export type GameId = 'quiz' | 'scossa' | 'ghigliottina' | 'catena';
export type Phase = 'lobby' | 'playing';

export interface Game {
  id: GameId;
  title: string;
  available: boolean;
}

export const GAMES: Game[] = [
  { id: 'quiz', title: 'Quiz a risposta multipla', available: true },
  { id: 'scossa', title: 'La Scossa', available: false },
  { id: 'ghigliottina', title: 'La Ghigliottina', available: false },
  { id: 'catena', title: 'Reazione a Catena', available: false },
];

export interface Player {
  id: string;
  nickname: string;
  connected: boolean;
}

export interface RoomState {
  code: string;
  phase: Phase;
  selectedGame: GameId;
  questionCount: QuestionCount;
  players: Player[];
  quiz: QuizState | null;
}

export const QUESTION_COUNTS = [5, 10, 15] as const;
export type QuestionCount = (typeof QUESTION_COUNTS)[number];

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

interface QuizBase {
  index: number;
  total: number;
  standings: Standing[];
}

export interface QuestionStep extends QuizBase {
  step: 'question';
  question: Question;
  endsAt: number;
  durationMs: number;
  serverNow: number;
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

export type ErrorCode = 'ROOM_NOT_FOUND' | 'INVALID_NICKNAME' | 'NICKNAME_TAKEN' | 'INVALID_TOKEN' | 'NOT_ALLOWED';
export type Result<T = unknown> = ({ ok: true } & T) | { ok: false; error: ErrorCode };
export type HostJoinResult = Result<{ room: RoomState; joinUrl: string | null }>;
export type PlayerJoinResult = Result<{ playerToken: string; playerId: string; choice: number | null; room: RoomState }>;
export type PlayerResumeResult = Result<{ playerId: string; choice: number | null; room: RoomState }>;
export type PlayerAnswerResult = Result<{ choice: number }>;
type Ack<R = Result> = (result: R) => void;

export interface ClientToServerEvents {
  'host:join': (ack: Ack<HostJoinResult>) => void;
  'host:selectGame': (payload: { gameId: GameId }, ack: Ack) => void;
  'host:setQuestionCount': (payload: { count: QuestionCount }, ack: Ack) => void;
  'host:startGame': (ack: Ack) => void;
  'host:skipTimer': (ack: Ack) => void;
  'host:next': (ack: Ack) => void;
  'host:playAgain': (ack: Ack) => void;
  'host:backToLobby': (ack: Ack) => void;
  'host:removePlayer': (payload: { playerId: string }, ack: Ack) => void;
  'player:join': (payload: { code: string; nickname: string }, ack: Ack<PlayerJoinResult>) => void;
  'player:resume': (payload: { playerToken: string }, ack: Ack<PlayerResumeResult>) => void;
  'player:answer': (payload: { index: number; choice: number }, ack: Ack<PlayerAnswerResult>) => void;
  'player:leave': (ack: Ack) => void;
}

export interface ServerToClientEvents {
  'room:state': (room: RoomState) => void;
  'player:removed': () => void;
}

export const ROOM_CODE_LENGTH = 4;
export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 14;

export const normalizeNickname = (value: string) => value.replace(/\p{Cc}/gu, '').replace(/\s+/g, ' ').trim();

export function isValidNickname(nickname: string) {
  const { length } = [...nickname];
  return length >= NICKNAME_MIN && length <= NICKNAME_MAX;
}
