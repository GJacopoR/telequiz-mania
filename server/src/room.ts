import { randomInt, randomUUID } from 'node:crypto';
import {
  GAMES,
  MATCH_LENGTHS,
  ROOM_CODE_LENGTH,
  TEAMS,
  canStart,
  isValidNickname,
  normalizeNickname,
  type GameId,
  type GameMode,
  type OwnMove,
  type PlayableGameId,
  type Player,
  type Result,
  type RoomState,
  type TeamId,
} from '@telequiz/shared';
import { Catena, type Chain, type GuessResult } from './catena';
import { shuffle } from './draw';
import { Quiz, type BankQuestion } from './quiz';

interface RoomPlayer {
  id: string;
  nickname: string;
  token: string;
  socketId: string | null;
  droppedAt: number;
  teamId: TeamId | null;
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
  private mode: GameMode = 'solo';
  private selectedGame: PlayableGameId = 'quiz';
  private readonly matchLength: Record<PlayableGameId, number> = { quiz: 10, catena: 10 };
  private players: RoomPlayer[] = [];
  private game: Quiz | Catena | null = null;
  private readonly usedQuestions = new Set<BankQuestion>();
  private readonly usedChains = new Set<Chain>();

  constructor(private readonly onTimer: () => void) {}

  toState(): RoomState {
    return {
      code: this.code,
      phase: this.game ? 'playing' : 'lobby',
      mode: this.mode,
      selectedGame: this.selectedGame,
      matchLength: this.matchLength,
      players: this.publicPlayers(),
      game: this.game?.toState() ?? null,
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

    const teamId = this.mode === 'squadre' ? this.smallerTeam() : null;
    const player: RoomPlayer = { id: randomUUID(), nickname, token: randomUUID(), socketId, droppedAt: 0, teamId };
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
      this.game?.revealIfComplete();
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
    this.game?.revealIfComplete();
    return player;
  }

  selectGame(gameId: GameId): boolean {
    const isAvailable = GAMES.some((g) => g.id === gameId && g.available);
    if (!isAvailable || this.game) return false;
    this.selectedGame = gameId as PlayableGameId;
    return true;
  }

  // Splits the players evenly at random, or clears their teams.
  setMode(mode: GameMode): boolean {
    if ((mode !== 'solo' && mode !== 'squadre') || this.game) return false;
    if (mode === this.mode) return true;
    this.mode = mode;
    const online = shuffle(this.players.filter((p) => p.socketId));
    const offline = this.players.filter((p) => !p.socketId);
    [...online, ...offline].forEach((p, i) => (p.teamId = mode === 'squadre' ? TEAMS[i % TEAMS.length].id : null));
    return true;
  }

  chooseTeam(socketId: string, teamId: TeamId): boolean {
    const player = this.players.find((p) => p.socketId === socketId);
    if (!player || this.mode !== 'squadre' || this.game || !TEAMS.some((t) => t.id === teamId)) return false;
    player.teamId = teamId;
    return true;
  }

  setMatchLength(length: number): boolean {
    if (!MATCH_LENGTHS[this.selectedGame].includes(length) || this.game) return false;
    this.matchLength[this.selectedGame] = length;
    return true;
  }

  startGame(): boolean {
    if (this.game || !canStart(this.mode, this.publicPlayers())) return false;
    const { quiz, catena } = this.matchLength;
    const getPlayers = () => this.gamePlayers();
    this.game =
      this.selectedGame === 'quiz'
        ? new Quiz(quiz, this.usedQuestions, getPlayers, this.onTimer)
        : new Catena(catena, this.usedChains, getPlayers, this.onTimer);
    return true;
  }

  playAgain(): boolean {
    if (!this.game?.isFinished()) return false;
    this.game = null;
    return this.startGame();
  }

  backToLobby() {
    this.game?.dispose();
    this.game = null;
  }

  skipTimer = () => this.game?.skipTimer() ?? false;
  next = () => this.game?.next() ?? false;
  ownMove = (playerId: string): OwnMove | null => this.game?.ownMove(playerId) ?? null;

  answer(socketId: string, index: number, choice: number): number | null {
    const player = this.players.find((p) => p.socketId === socketId);
    if (!player || !(this.game instanceof Quiz)) return null;
    return this.game.answer(player.id, index, choice);
  }

  guess(socketId: string, index: number, text: string): GuessResult {
    const player = this.players.find((p) => p.socketId === socketId);
    if (!player || !(this.game instanceof Catena)) return 'NOT_ALLOWED';
    return this.game.guess(player.id, index, text);
  }

  // Private moves of the connected players.
  ownMoves(): { socketId: string; own: OwnMove }[] {
    return this.players.flatMap(({ id, socketId }) => {
      const own = this.ownMove(id);
      return socketId && own ? [{ socketId, own }] : [];
    });
  }

  // The same, for the team of a player. Empty in solo mode.
  teamMoves(socketId: string) {
    const teamId = this.players.find((p) => p.socketId === socketId)?.teamId;
    const members = new Set(this.players.filter((p) => teamId && p.teamId === teamId).map((p) => p.socketId));
    return this.ownMoves().filter((m) => members.has(m.socketId));
  }

  hint(): boolean {
    return this.game instanceof Catena && this.game.hint();
  }

  private publicPlayers(): Player[] {
    return this.players.map(({ id, nickname, socketId, teamId }) => ({ id, nickname, connected: socketId !== null, teamId }));
  }

  // By players online, then by all players.
  private smallerTeam(): TeamId {
    const sizes = TEAMS.map(({ id }) => {
      const members = this.players.filter((p) => p.teamId === id);
      return { id, online: members.filter((p) => p.socketId).length, total: members.length };
    });
    return sizes.sort((a, b) => a.online - b.online || a.total - b.total)[0].id;
  }

  private gamePlayers() {
    const now = Date.now();
    return this.players.map(({ id, nickname, socketId, droppedAt, teamId }) => ({
      id,
      nickname,
      teamId,
      present: socketId !== null || now - droppedAt < DROP_GRACE_MS,
    }));
  }
}
