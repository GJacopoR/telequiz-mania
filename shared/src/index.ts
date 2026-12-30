export type GameId = 'quiz' | 'catena' | 'dimmi' | 'lettere' | 'filo';
export type PlayableGameId = 'quiz' | 'catena' | 'filo' | 'lettere';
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
  { id: 'filo', title: 'Il Filo Comune', available: true },
  { id: 'lettere', title: 'Lettera dopo lettera', available: true },
  { id: 'dimmi', title: 'Dimmi la parola', available: false },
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

// Rules chosen in the lobby, for every game.
export interface Settings {
  // Only the first right answer scores, and it ends the round. Otherwise everyone can answer.
  isRace: boolean;
  // In the quiz, nobody can answer until Telio has read the question.
  waitsForVoice: boolean;
}

export const DEFAULT_SETTINGS: Settings = { isRace: false, waitsForVoice: false };

export interface RoomState {
  code: string;
  phase: Phase;
  mode: GameMode;
  format: MatchFormat;
  selectedGame: PlayableGameId;
  matchLength: Record<PlayableGameId, number>;
  lineup: LineupEntry[];
  settings: Settings;
  players: Player[];
  game: GameState | null;
  tournament: TournamentState | null;
  // Moves on from standings and podiums without the host.
  // The question or chain on screen was reported as wrong by the host.
  isFlagged: boolean;
  isAuto: boolean;
  autoNext: Timing | null;
  // Telio speaks before a game starts, and no timer runs meanwhile.
  intro: Intro | null;
}

// The opening comes before every match, and the rules before each game of a tournament. Both are shorter when Telio has already said them.
export interface Intro {
  id: number;
  kind: 'opening' | 'rules';
  gameId: PlayableGameId;
  // Telio has not said who he is yet.
  isFirst: boolean;
  // He has already explained this game.
  isKnown: boolean;
  // The tournament lineup, only for its opening.
  lineup: PlayableGameId[] | null;
  // The game's place in the tournament, for its rules.
  number: number | null;
  // False for the quiz without a time limit.
  isTimed: boolean;
  isRace: boolean;
}

// Lengths of a game, in a single match or in a tournament: questions for the quiz, words for the others.
export const MATCH_LENGTHS: Record<PlayableGameId, readonly number[]> = {
  quiz: [5, 10, 15],
  catena: [5, 10, 15],
  filo: [3, 5, 8],
  lettere: [3, 5, 8],
};

// A quiz of this many questions has no time limit, and a right answer is worth one point. Only for a single match.
export const UNTIMED_QUIZ_LENGTH = 20;

// Choices offered in the lobby for a single match.
export const singleMatchLengths = (gameId: PlayableGameId): readonly number[] =>
  gameId === 'quiz' ? [...MATCH_LENGTHS.quiz, UNTIMED_QUIZ_LENGTH] : MATCH_LENGTHS[gameId];

export const isUntimed = (gameId: PlayableGameId, length: number) => gameId === 'quiz' && length === UNTIMED_QUIZ_LENGTH;

export const MATCH_UNITS: Record<PlayableGameId, string> = { quiz: 'domande', catena: 'parole', filo: 'parole', lettere: 'frasi' };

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

// What the games have in common.
interface GameBase extends Scoreboard {
  // Tells this game from every other one, also in the same tournament: the index starts again in each of them.
  matchId: number;
  isRace: boolean;
}

interface QuizBase extends GameBase {
  kind: 'quiz';
  // Without a time limit, a question ends when everyone present has answered, or when the host closes it.
  isTimed: boolean;
  index: number;
  total: number;
}

export interface QuestionStep extends QuizBase, Omit<Timing, 'endsAt' | 'durationMs'> {
  step: 'question';
  // Telio is still reading: the question is on screen, but nobody can answer yet.
  isReading: boolean;
  // Null without a time limit, or while Telio reads.
  endsAt: number | null;
  durationMs: number | null;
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

interface CatenaBase extends GameBase {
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
  // Only in a race between teams, which share their wrong guesses.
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

// Il Filo Comune: a new clue every FILO_CLUE_SECONDS, then FILO_LAST_CLUE_SECONDS after the fifth.
export const FILO_CLUES = 5;
export const FILO_CLUE_SECONDS = 10;
export const FILO_LAST_CLUE_SECONDS = 20;
// The reveal shows five whole phrases.
export const FILO_REVEAL_SECONDS = 10;
// Points by how many clues were on screen when the word was guessed.
export const FILO_CLUE_POINTS = [1000, 850, 700, 550, 400];
export const FILO_MIN_POINTS = 200;
// The clue that brings the length of the word, and the one that brings its first letter.
export const FILO_LENGTH_AT_CLUE = 3;
export const FILO_LETTER_AT_CLUE = 5;

export interface ThreadClue {
  word: string;
  type: (typeof LINK_TYPES)[number];
  text: string;
}

interface FiloBase extends GameBase {
  kind: 'filo';
  index: number;
  total: number;
}

// The timing counts down to the next clue, or to the end of the word after the last one.
export interface ClueStep extends FiloBase, Timing {
  step: 'clue';
  // Only the clues already shown.
  clues: string[];
  length: number | null;
  letter: string | null;
  solvedIds: string[];
  wrongGuesses: number;
  // Only in a race between teams, which share their wrong guesses.
  teamWrong: Record<TeamId, number> | null;
}

export interface ThreadRevealStep extends FiloBase {
  step: 'reveal';
  word: string;
  clues: ThreadClue[];
  // `charged`: the wrong guesses that cost points. `shown`: the clues on screen when the player solved it, 0 if they did not.
  results: { playerId: string; points: number; wrong: number; charged: number; shown: number }[];
}

export interface FiloStandingsStep extends FiloBase {
  step: 'leaderboard' | 'finished';
}

export type FiloState = ClueStep | ThreadRevealStep | FiloStandingsStep;

// Lettera dopo lettera: a hidden phrase lights up on a board, one letter at a time, while its prize goes down.
export const CONSONANTS = [...'BCDFGHLMNPQRSTVZ'];
// Everyone calls a consonant before the board starts.
export const LETTERE_CALL_SECONDS = 10;
// For each time the called letter is in the phrase.
export const LETTERE_CALL_POINTS = 50;
// A letter every two seconds, or sooner in a long phrase, so that they all come within LETTERE_MAX_LIGHTING_SECONDS.
export const LETTERE_LETTER_SECONDS = 2;
export const LETTERE_MAX_LIGHTING_SECONDS = 30;
// How much of the phrase is on the board at the end.
export const LETTERE_SHOWN_SHARE = 3 / 4;
// After the last letter: enough for those who type slowly.
export const LETTERE_LAST_SECONDS = 13;
export const LETTERE_TOP_PRIZE = 1000;
export const LETTERE_MIN_POINTS = 200;
export const LETTERE_REVEAL_SECONDS = 7;
// In a race: the time to write after "Fermo!", and the letters to wait for after a mistake.
export const LETTERE_STOP_SECONDS = 10;
export const LETTERE_WAIT_LETTERS = 2;
// In the board, a letter still hidden.
export const HIDDEN_LETTER = '_';

interface LettereBase extends GameBase {
  kind: 'lettere';
  index: number;
  total: number;
}

interface BoardBase extends LettereBase, Timing {
  category: string;
  // The phrase in capitals, with spaces and apostrophes, and HIDDEN_LETTER for what is still hidden.
  board: string;
}

export interface CallStep extends BoardBase {
  step: 'call';
  calledIds: string[];
}

// The timing counts down to the end of the phrase, or to the end of the time to write while the board is stopped.
export interface BoardStep extends BoardBase {
  step: 'board';
  prize: number;
  // Letters that have come by themselves, and those still to come.
  lit: number;
  left: number;
  solvedIds: string[];
  wrongGuesses: number;
  // Only in a race. Who stopped the board, and is writing.
  stoppedBy: string | null;
  // Only in a race: the mistakes of each side, a team or a player, and how many letters must have come before it can stop the board again.
  mistakes: { sideId: string; wrong: number; from: number }[];
}

export interface PhraseRevealStep extends LettereBase {
  step: 'reveal';
  category: string;
  phrase: string;
  // `points` include `bonus`, those of the called letter.
  results: { playerId: string; points: number; bonus: number; letter: string | null; wrong: number; isSolved: boolean }[];
}

export interface LettereStandingsStep extends LettereBase {
  step: 'leaderboard' | 'finished';
}

export type LettereState = CallStep | BoardStep | PhraseRevealStep | LettereStandingsStep;

export type GameState = QuizState | CatenaState | FiloState | LettereState;

// What a player already did in the open round, or their team in a race. Sent only to them.
export interface CatenaOwn {
  kind: 'catena';
  prefix: string;
  wrong: number;
  tried: string[];
  isBlocked: boolean;
  // The answer, once guessed.
  word: string | null;
}
// What a player already did on the word on screen, or their team in a race. Sent only to them.
export interface FiloOwn {
  kind: 'filo';
  wrong: number;
  // Those that cost points: all but the first one of each player, also in a team that shares them.
  charged: number;
  // Those of this player alone.
  myWrong: number;
  tried: string[];
  isBlocked: boolean;
  // The answer, once guessed.
  word: string | null;
}
export interface LettereOwn {
  kind: 'lettere';
  // The called letter, and what it is worth.
  letter: string | null;
  bonus: number;
  wrong: number;
  tried: string[];
  isBlocked: boolean;
  // The phrase, once guessed.
  word: string | null;
}
export type GuessOwn = CatenaOwn | FiloOwn | LettereOwn;
export type OwnMove = { kind: 'quiz'; choice: number } | GuessOwn;

export type ErrorCode = 'ROOM_NOT_FOUND' | 'INVALID_NICKNAME' | 'NICKNAME_TAKEN' | 'INVALID_TOKEN' | 'TOO_FAST' | 'NOT_ALLOWED';
export type Result<T = unknown> = ({ ok: true } & T) | { ok: false; error: ErrorCode };
export type HostJoinResult = Result<{ room: RoomState; joinUrl: string | null }>;
export type PlayerJoinResult = Result<{ playerToken: string; playerId: string; own: OwnMove | null; room: RoomState }>;
export type PlayerResumeResult = Result<{ playerId: string; own: OwnMove | null; room: RoomState }>;
export type PlayerAnswerResult = Result<{ choice: number }>;
export type PlayerGuessResult = Result<{ outcome: 'right' | 'wrong' | 'repeated'; own: GuessOwn }>;
export type PlayerCallResult = Result<{ own: LettereOwn }>;
type Ack<R = Result> = (result: R) => void;

export interface ClientToServerEvents {
  'host:join': (ack: Ack<HostJoinResult>) => void;
  'host:selectGame': (payload: { gameId: GameId }, ack: Ack) => void;
  'host:setMode': (payload: { mode: GameMode }, ack: Ack) => void;
  'host:setFormat': (payload: { format: MatchFormat }, ack: Ack) => void;
  'host:setLineup': (payload: { lineup: LineupEntry[] }, ack: Ack) => void;
  'host:setAuto': (payload: { isAuto: boolean }, ack: Ack) => void;
  'host:flag': (payload: { index: number; isWrong: boolean }, ack: Ack) => void;
  'host:setSettings': (payload: Settings, ack: Ack) => void;
  'host:setMatchLength': (payload: { length: number }, ack: Ack) => void;
  'host:startGame': (ack: Ack) => void;
  'host:skipTimer': (ack: Ack) => void;
  'host:hint': (ack: Ack) => void;
  'host:next': (ack: Ack) => void;
  'host:playAgain': (ack: Ack) => void;
  'host:backToLobby': (ack: Ack) => void;
  'host:removePlayer': (payload: { playerId: string }, ack: Ack) => void;
  'host:setPresenter': (payload: { isOn: boolean }, ack: Ack) => void;
  'host:extendAuto': (ack: Ack) => void;
  // Telio finished speaking, or the host skipped him.
  'host:endIntro': (payload: { id: number; isSkipped: boolean }, ack: Ack) => void;
  // Telio finished reading the question, or the host skipped him.
  'host:endReading': (payload: { index: number }, ack: Ack) => void;
  'player:join': (payload: { code: string; nickname: string }, ack: Ack<PlayerJoinResult>) => void;
  'player:resume': (payload: { playerToken: string }, ack: Ack<PlayerResumeResult>) => void;
  'player:chooseTeam': (payload: { teamId: TeamId }, ack: Ack) => void;
  // A page loaded before `matchId` existed does not send it.
  'player:answer': (payload: { matchId?: number; index: number; choice: number }, ack: Ack<PlayerAnswerResult>) => void;
  'player:guess': (payload: { matchId?: number; index: number; text: string }, ack: Ack<PlayerGuessResult>) => void;
  'player:call': (payload: { matchId: number; index: number; letter: string }, ack: Ack<PlayerCallResult>) => void;
  // In a race at Lettera dopo lettera: stops the board to write the phrase.
  'player:stop': (payload: { matchId: number; index: number }, ack: Ack) => void;
  'player:leave': (ack: Ack) => void;
}

export interface ServerToClientEvents {
  'room:state': (room: RoomState) => void;
  'player:own': (own: OwnMove) => void;
  'player:removed': () => void;
  // The build of the app this server serves, null in development.
  'server:version': (build: string | null) => void;
}

export const ROOM_CODE_LENGTH = 4;
export const GUESS_MAX = 30;

// How long the screens stay, which also limits what Telio can say on them.
export const QUIZ_REVEAL_MS = 6_000;
export const AUTO_LEADERBOARD_MS = 9_000;
export const AUTO_PODIUM_MS = 12_000;
export const AUTO_STANDINGS_MS = 14_000;
// In automatic mode, a screen with a joke stays this much longer.
export const JOKE_EXTRA_MS = 2_000;

export const MAX_WRONG_GUESSES = 12;
export const wrongGuessPenalty = (wrong: number) => Math.min(800, 100 * wrong);

export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 14;

export const normalizeNickname = (value: string) => value.replace(/\p{Cc}/gu, '').replace(/\s+/g, ' ').trim();

export function isValidNickname(nickname: string) {
  const { length } = [...nickname];
  return length >= NICKNAME_MIN && length <= NICKNAME_MAX;
}
