import { randomInt, randomUUID } from 'node:crypto';
import {
  GAMES,
  QUESTION_COUNTS,
  ROOM_CODE_LENGTH,
  isValidNickname,
  normalizeNickname,
  type GameId,
  type QuestionCount,
  type Result,
  type RoomState,
} from '@telequiz/shared';
import { Quiz, type BankQuestion } from './quiz';

interface RoomPlayer {
  id: string;
  nickname: string;
  token: string;
  socketId: string | null;
  droppedAt: number;
}

// A page reload must not count as leaving the current question.
const DROP_GRACE_MS = 3_000;

// No vowels, so a code can never spell a word.
const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXYZ';

const generateCode = () =>
  Array.from({ length: ROOM_CODE_LENGTH }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');

const sameName = (a: string, b: string) => a.toLocaleLowerCase('it') === b.toLocaleLowerCase('it');

export class Room {
  readonly code = generateCode();
  private selectedGame: GameId = 'quiz';
  private questionCount: QuestionCount = 10;
  private players: RoomPlayer[] = [];
  private quiz: Quiz | null = null;
  private readonly usedQuestions = new Set<BankQuestion>();

  constructor(private readonly onTimer: () => void) {}

  toState(): RoomState {
    return {
      code: this.code,
      phase: this.quiz ? 'playing' : 'lobby',
      selectedGame: this.selectedGame,
      questionCount: this.questionCount,
      players: this.players.map(({ id, nickname, socketId }) => ({ id, nickname, connected: socketId !== null })),
      quiz: this.quiz?.toState() ?? null,
    };
  }

  join(code: string, rawNickname: string, socketId: string): Result<{ player: RoomPlayer }> {
    if (code.trim().toUpperCase() !== this.code) return { ok: false, error: 'ROOM_NOT_FOUND' };
    if (this.players.some((p) => p.socketId === socketId)) return { ok: false, error: 'NOT_ALLOWED' };

    const nickname = normalizeNickname(rawNickname);
    if (!isValidNickname(nickname)) return { ok: false, error: 'INVALID_NICKNAME' };

    const existing = this.players.find((p) => sameName(p.nickname, nickname));
    if (existing?.socketId) return { ok: false, error: 'NICKNAME_TAKEN' };

    if (existing) {
      // The new token locks out the device that held this nickname before.
      Object.assign(existing, { nickname, socketId, token: randomUUID() });
      return { ok: true, player: existing };
    }

    const player: RoomPlayer = { id: randomUUID(), nickname, token: randomUUID(), socketId, droppedAt: 0 };
    this.players.push(player);
    return { ok: true, player };
  }

  resume(token: string, socketId: string): { player: RoomPlayer; previousSocketId: string | null } | null {
    const player = this.players.find((p) => p.token === token);
    if (!player) return null;
    const previousSocketId = player.socketId;
    player.socketId = socketId;
    return { player, previousSocketId };
  }

  markOffline(socketId: string): boolean {
    const player = this.players.find((p) => p.socketId === socketId);
    if (!player) return false;
    player.socketId = null;
    player.droppedAt = Date.now();
    setTimeout(() => {
      this.quiz?.revealIfComplete();
      this.onTimer();
    }, DROP_GRACE_MS + 50);
    return true;
  }

  removeBySocket(socketId: string) {
    const player = this.players.find((p) => p.socketId === socketId);
    if (player) this.remove(player.id);
  }

  remove(playerId: string): RoomPlayer | undefined {
    const player = this.players.find((p) => p.id === playerId);
    this.players = this.players.filter((p) => p !== player);
    this.quiz?.revealIfComplete();
    return player;
  }

  selectGame(gameId: GameId): boolean {
    const isAvailable = GAMES.some((g) => g.id === gameId && g.available);
    if (!isAvailable || this.quiz) return false;
    this.selectedGame = gameId;
    return true;
  }

  setQuestionCount(count: QuestionCount): boolean {
    if (!QUESTION_COUNTS.includes(count) || this.quiz) return false;
    this.questionCount = count;
    return true;
  }

  startGame(): boolean {
    if (this.quiz || this.players.length === 0) return false;
    this.quiz = new Quiz(this.questionCount, this.usedQuestions, () => this.quizPlayers(), this.onTimer);
    return true;
  }

  playAgain(): boolean {
    if (!this.quiz?.isFinished()) return false;
    this.quiz = null;
    return this.startGame();
  }

  backToLobby() {
    this.quiz?.dispose();
    this.quiz = null;
  }

  skipTimer = () => this.quiz?.skipTimer() ?? false;
  next = () => this.quiz?.next() ?? false;
  choiceOf = (playerId: string) => this.quiz?.choiceOf(playerId) ?? null;

  answer(socketId: string, index: number, choice: number): number | null {
    const player = this.players.find((p) => p.socketId === socketId);
    return (player && this.quiz?.answer(player.id, index, choice)) ?? null;
  }

  private quizPlayers() {
    const now = Date.now();
    return this.players.map(({ id, nickname, socketId, droppedAt }) => ({
      id,
      nickname,
      present: socketId !== null || now - droppedAt < DROP_GRACE_MS,
    }));
  }
}
