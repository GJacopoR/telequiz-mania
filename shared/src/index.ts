export type GameId = 'quiz' | 'catena' | 'dimmi' | 'lettere' | 'filo';
export type PlayableGameId = 'quiz' | 'catena';
export type Phase = 'lobby' | 'playing';
export type GameMode = 'solo' | 'squadre';
export type TeamId = 'a' | 'b';
export const MATCH_FORMATS = ['partita', 'torneo'] as const;
export type MatchFormat = (typeof MATCH_FORMATS)[number];

export interface Game {
  id: GameId;
  title: string;
  available: boolean;
}

export const GAMES: Game[] = [
  { id: 'quiz', title: 'Quiz a risposta multipla', available: true },
  { id: 'catena', title: 'La Catena di Parole', available: true },
  { id: 'dimmi', title: 'Dimmi la parola', available: false },
  { id: 'lettere', title: 'Lettera dopo lettera', available: false },
  { id: 'filo', title: 'Il Filo Comune', available: false },
];

export const TEAMS: { id: TeamId; name: string; shortName: string }[] = [
  { id: 'a', name: 'Squadra Fucsia', shortName: 'Fucsia' },
  { id: 'b', name: 'Squadra Turchese', shortName: 'Turchese' },
];

export interface Player {
  id: string;
  nickname: string;
  connected: boolean;
  // Null in solo mode.
  teamId: TeamId | null;
}

export const canStart = (mode: GameMode, players: Player[]) =>
  mode === 'solo' ? players.length > 0 : TEAMS.every(({ id }) => players.some((p) => p.connected && p.teamId === id));

export interface RoomState {
  code: string;
  phase: Phase;
  mode: GameMode;
  format: MatchFormat;
  selectedGame: PlayableGameId;
  matchLength: Record<PlayableGameId, number>;
  lineup: LineupEntry[];
  players: Player[];
  game: GameState | null;
  tournament: TournamentState | null;
  // Moves on from standings and podiums without the host.
  // The question or chain on screen was reported as wrong by the host.
  isFlagged: boolean;
  isAuto: boolean;
  autoNext: Timing | null;
}

// Choices offered in the lobby: questions for the quiz, words for the catena.
export const MATCH_LENGTHS: Record<PlayableGameId, readonly number[]> = {
  quiz: [5, 10, 15],
  catena: [5, 10, 15],
};

export const MATCH_UNITS: Record<PlayableGameId, string> = { quiz: 'domande', catena: 'parole' };

export interface LineupEntry {
  gameId: PlayableGameId;
  length: number;
}

export const LINEUP_MIN = 2;

// The category that makes up half of every quiz match.
export const CURIOSITY = 'Curiosità';
export const LINEUP_MAX = 5;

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

export interface TeamStanding {
  teamId: TeamId;
  score: number;
  rank: number;
  // Points from the last round of a game, 0 while a round is open, or from the last game of a tournament.
  gained: number;
}

// What games and tournaments have in common.
export interface Scoreboard {
  standings: Standing[];
  // Null in solo mode.
  teams: TeamStanding[] | null;
}

export interface TournamentState extends Scoreboard {
  lineup: LineupEntry[];
  // Finished games, including one whose podium is still on screen.
  played: number;
  step: 'match' | 'standings' | 'finished';
  standings: (Standing & { gained: number })[];
}

export interface RoundResult {
  playerId: string;
  choice: number | null;
  points: number;
}

// `serverNow` lets phones correct their own clock.
export interface Timing {
  endsAt: number;
  durationMs: number;
  serverNow: number;
}

interface QuizBase extends Scoreboard {
  kind: 'quiz';
  index: number;
  total: number;
}

export interface QuestionStep extends QuizBase, Timing {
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
  // A fact about the answer, in some reveals only.
  curiosita: string | null;
}

export interface StandingsStep extends QuizBase {
  step: 'leaderboard' | 'finished';
}

export type QuizState = QuestionStep | RevealStep | StandingsStep;

export const LINK_TYPES = ['parola composta', 'modo di dire', 'frase'] as const;

export interface ChainLink {
  type: (typeof LINK_TYPES)[number];
  text: string;
}

interface CatenaBase extends Scoreboard {
  kind: 'catena';
  index: number;
  total: number;
}

export interface WordStep extends CatenaBase, Timing {
  step: 'word';
  before: string;
  after: string;
  // Letters shown to everyone. Nothing may hint at how many are missing.
  prefix: string;
  solvedIds: string[];
  wrongGuesses: number;
  // Null in solo mode.
  teamWrong: Record<TeamId, number> | null;
}

export interface WordRevealStep extends CatenaBase {
  step: 'reveal';
  words: [before: string, hidden: string, after: string];
  links: [before: ChainLink, after: ChainLink];
  results: { playerId: string; points: number; wrong: number }[];
}

export interface CatenaStandingsStep extends CatenaBase {
  step: 'leaderboard' | 'finished';
}

export type CatenaState = WordStep | WordRevealStep | CatenaStandingsStep;

export type GameState = QuizState | CatenaState;

// What a player, or their team, already did in the open round. Sent only to them.
export interface CatenaOwn {
  kind: 'catena';
  prefix: string;
  wrong: number;
  tried: string[];
  isBlocked: boolean;
  // The answer, once guessed.
  word: string | null;
}
export type OwnMove = { kind: 'quiz'; choice: number } | CatenaOwn;

export type ErrorCode = 'ROOM_NOT_FOUND' | 'INVALID_NICKNAME' | 'NICKNAME_TAKEN' | 'INVALID_TOKEN' | 'TOO_FAST' | 'NOT_ALLOWED';
export type Result<T = unknown> = ({ ok: true } & T) | { ok: false; error: ErrorCode };
export type HostJoinResult = Result<{ room: RoomState; joinUrl: string | null }>;
export type PlayerJoinResult = Result<{ playerToken: string; playerId: string; own: OwnMove | null; room: RoomState }>;
export type PlayerResumeResult = Result<{ playerId: string; own: OwnMove | null; room: RoomState }>;
export type PlayerAnswerResult = Result<{ choice: number }>;
export type PlayerGuessResult = Result<{ outcome: 'right' | 'wrong' | 'repeated'; own: CatenaOwn }>;
type Ack<R = Result> = (result: R) => void;

export interface ClientToServerEvents {
  'host:join': (ack: Ack<HostJoinResult>) => void;
  'host:selectGame': (payload: { gameId: GameId }, ack: Ack) => void;
  'host:setMode': (payload: { mode: GameMode }, ack: Ack) => void;
  'host:setFormat': (payload: { format: MatchFormat }, ack: Ack) => void;
  'host:setLineup': (payload: { lineup: LineupEntry[] }, ack: Ack) => void;
  'host:setAuto': (payload: { isAuto: boolean }, ack: Ack) => void;
  'host:flag': (payload: { index: number; isWrong: boolean }, ack: Ack) => void;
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
  'player:chooseTeam': (payload: { teamId: TeamId }, ack: Ack) => void;
  'player:answer': (payload: { index: number; choice: number }, ack: Ack<PlayerAnswerResult>) => void;
  'player:guess': (payload: { index: number; text: string }, ack: Ack<PlayerGuessResult>) => void;
  'player:leave': (ack: Ack) => void;
}

export interface ServerToClientEvents {
  'room:state': (room: RoomState) => void;
  'player:own': (own: OwnMove) => void;
  'player:removed': () => void;
}

export const ROOM_CODE_LENGTH = 4;
export const GUESS_MAX = 30;

export const MAX_WRONG_GUESSES = 12;
export const wrongGuessPenalty = (wrong: number) => Math.min(800, 100 * wrong);

export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 14;

export const normalizeNickname = (value: string) => value.replace(/\p{Cc}/gu, '').replace(/\s+/g, ' ').trim();

export function isValidNickname(nickname: string) {
  const { length } = [...nickname];
  return length >= NICKNAME_MIN && length <= NICKNAME_MAX;
}
