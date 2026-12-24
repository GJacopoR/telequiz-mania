import {
  AUTO_LEADERBOARD_MS,
  AUTO_PODIUM_MS,
  AUTO_STANDINGS_MS,
  GAMES,
  JOKE_EXTRA_MS,
  MATCH_LENGTHS,
  ROOM_CODE_LENGTH,
  TEAMS,
  canStart,
  isValidNickname,
  normalizeNickname,
  type GameId,
  type GameMode,
  type Intro,
  type LineupEntry,
  type MatchFormat,
  type OwnMove,
  type PlayableGameId,
  type Player,
  type Result,
  type RoomState,
  type TeamId,
} from '@telequiz/shared';
import { Catena, type GuessResult } from './catena';
import { Filo, type FiloGuessResult } from './filo';
import { shuffle } from './draw';
import { FlaggedItems } from './flagged-items';
import { PlayedItems } from './played-items';
import { Quiz, type QuizSnapshot } from './quiz';
import { randomInt } from './random';
import type { MatchSnapshot, RoomSnapshot } from './room-store';
import { Tournament, isLineup } from './tournament';

interface RoomPlayer {
  id: string;
  nickname: string;
  token: string;
  socketId: string | null;
  droppedAt: number;
  teamId: TeamId | null;
  // Left during a match: keeps the place in the standings, and gets it back by joining with the same name.
  hasLeft: boolean;
}

// A page reload must not count as leaving the current question.
const DROP_GRACE_MS = 3_000;

// Longer than the longest opening, so that a voice that never ends cannot hold the game.
const INTRO_MAX_MS = 40_000;

// No vowels, so a code can never spell a word.
const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXYZ';

const generateCode = () =>
  Array.from({ length: ROOM_CODE_LENGTH }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');

const sameName = (a: string, b: string) => a.toLocaleLowerCase('it') === b.toLocaleLowerCase('it');

export class Room {
  readonly code: string;
  private mode: GameMode = 'solo';
  private format: MatchFormat = 'partita';
  private selectedGame: PlayableGameId = 'quiz';
  private readonly matchLength: Record<PlayableGameId, number> = { quiz: 10, catena: 10, filo: 5 };
  private lineup: LineupEntry[] = [
    { gameId: 'quiz', length: 5 },
    { gameId: 'catena', length: 5 },
    { gameId: 'quiz', length: 5 },
  ];
  private players: RoomPlayer[] = [];
  private game: Quiz | Catena | Filo | null = null;
  private tournament: Tournament | null = null;
  private isAuto = false;
  private autoNext: { screen: string; endsAt: number; durationMs: number; timer: ReturnType<typeof setTimeout>; isExtended?: boolean } | null = null;
  // Host screens with Telio on and able to speak.
  private readonly presenterHosts = new Set<string>();
  private hasOpened = false;
  private readonly explained = new Set<PlayableGameId>();
  private intro: { state: Intro; entry: LineupEntry; timer: ReturnType<typeof setTimeout> } | null = null;
  private introCount = 0;

  constructor(
    private readonly onTimer: () => void,
    saved: RoomSnapshot | null = null,
    private readonly history = new PlayedItems(),
    private readonly blacklist = new FlaggedItems(),
    match: { saved: MatchSnapshot; stoppedAt: number } | null = null,
  ) {
    this.code = match?.saved.code ?? saved?.code ?? generateCode();
    if (match) this.resumeMatch(match.saved, Date.now() - match.stoppedAt);
    if (match || !saved) return;
    this.mode = saved.mode;
    this.format = 'torneo';
    this.lineup = saved.tournament.lineup;
    this.players = saved.players.map((p) => ({ ...p, socketId: null, droppedAt: 0 }));
    this.tournament = new Tournament(this.lineup, saved.tournament);
    this.isAuto = saved.isAuto;
    this.hasOpened = true;
    for (const { gameId } of this.lineup) this.explained.add(gameId);
  }

  // Null outside a tournament. The game in progress is not saved: after a restart it begins again.
  toSnapshot(): RoomSnapshot | null {
    if (!this.tournament) return null;
    const players = this.players.map(({ id, nickname, token, teamId, hasLeft }) => ({ id, nickname, token, teamId, hasLeft }));
    return { code: this.code, mode: this.mode, isAuto: this.isAuto, players, tournament: this.tournament.toRecord() };
  }

  toMatchSnapshot(): MatchSnapshot {
    const { code, mode, format, selectedGame, matchLength, lineup, isAuto, hasOpened, introCount } = this;
    return {
      version: 1,
      savedAt: Date.now(),
      code,
      mode,
      format,
      selectedGame,
      matchLength,
      lineup,
      isAuto,
      hasOpened,
      introCount,
      explained: [...this.explained],
      players: this.players.map(({ id, nickname, token, teamId, hasLeft }) => ({ id, nickname, token, teamId, hasLeft })),
      tournament: this.tournament?.toRecord() ?? null,
      quiz: this.game instanceof Quiz ? this.game.toSnapshot() : null,
      upNext: this.intro?.entry ?? null,
    };
  }

  private resumeMatch(saved: MatchSnapshot, shiftMs: number) {
    this.mode = saved.mode;
    this.format = saved.format;
    this.selectedGame = saved.selectedGame;
    Object.assign(this.matchLength, saved.matchLength);
    this.lineup = saved.lineup;
    this.isAuto = saved.isAuto;
    this.hasOpened = saved.hasOpened;
    this.introCount = saved.introCount;
    for (const gameId of saved.explained) this.explained.add(gameId);
    // As if they had all just dropped: they have a moment to come back before the question goes on without them.
    this.players = saved.players.map((p) => ({ ...p, socketId: null, droppedAt: Date.now() }));
    if (saved.tournament) this.tournament = new Tournament(this.lineup, saved.tournament);
    if (saved.quiz) this.play({ gameId: 'quiz', length: saved.quiz.questions.length }, { saved: saved.quiz, shiftMs });
    else if (saved.upNext) this.play(saved.upNext);
    // A match of another game that cannot resume ends here, outside a tournament.
    else if (!saved.tournament) this.players = this.players.filter((p) => !p.hasLeft);
  }

  toState(): RoomState {
    return {
      code: this.code,
      phase: this.isPlaying ? 'playing' : 'lobby',
      mode: this.mode,
      format: this.format,
      selectedGame: this.selectedGame,
      matchLength: this.matchLength,
      lineup: this.lineup,
      players: this.publicPlayers(),
      game: this.game?.toState() ?? null,
      tournament: this.tournament?.toState(this.publicPlayers(), this.game !== null) ?? null,
      isFlagged: this.isFlagged(),
      isAuto: this.isAuto,
      autoNext: this.autoNext && { endsAt: this.autoNext.endsAt, durationMs: this.autoNext.durationMs, serverNow: Date.now() },
      intro: this.intro?.state ?? null,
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
      Object.assign(existing, { nickname, socketId, token: crypto.randomUUID(), hasLeft: false });
      return { ok: true, player: existing };
    }

    const teamId = this.mode === 'squadre' ? this.smallerTeam() : null;
    const player: RoomPlayer = { id: crypto.randomUUID(), nickname, token: crypto.randomUUID(), socketId, droppedAt: 0, teamId, hasLeft: false };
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

  // Returns the player as they were.
  remove(playerId: string): RoomPlayer | undefined {
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return undefined;
    const before = { ...player };
    if (this.isPlaying) Object.assign(player, { hasLeft: true, socketId: null, droppedAt: 0, token: crypto.randomUUID() });
    else this.players = this.players.filter((p) => p !== player);
    this.game?.revealIfComplete();
    return before;
  }

  selectGame(gameId: GameId): boolean {
    const isAvailable = GAMES.some((g) => g.id === gameId && g.available);
    if (!isAvailable || this.isPlaying) return false;
    this.selectedGame = gameId as PlayableGameId;
    return true;
  }

  // Splits the players evenly at random, or clears their teams.
  setMode(mode: GameMode): boolean {
    if ((mode !== 'solo' && mode !== 'squadre') || this.isPlaying) return false;
    if (mode === this.mode) return true;
    this.mode = mode;
    const online = shuffle(this.players.filter((p) => p.socketId));
    const offline = this.players.filter((p) => !p.socketId);
    [...online, ...offline].forEach((p, i) => (p.teamId = mode === 'squadre' ? TEAMS[i % TEAMS.length].id : null));
    return true;
  }

  chooseTeam(socketId: string, teamId: TeamId): boolean {
    const player = this.players.find((p) => p.socketId === socketId);
    if (!player || this.mode !== 'squadre' || this.isPlaying || !TEAMS.some((t) => t.id === teamId)) return false;
    player.teamId = teamId;
    return true;
  }

  setMatchLength(length: number): boolean {
    if (!MATCH_LENGTHS[this.selectedGame].includes(length) || this.isPlaying) return false;
    this.matchLength[this.selectedGame] = length;
    return true;
  }

  // Reports, or stops reporting, the question or chain on screen as wrong. `index` makes sure it is still the same one.
  flag(index: number, isWrong: boolean): boolean {
    const item = this.flaggedItem(index);
    if (!item || typeof isWrong !== 'boolean') return false;
    this.blacklist.set(item.game, item.id, isWrong);
    return true;
  }

  setAuto(isAuto: boolean): boolean {
    if (typeof isAuto !== 'boolean') return false;
    this.isAuto = isAuto;
    return true;
  }

  // Call after every change. Starts, keeps or stops the countdown to the next screen.
  refreshAuto() {
    const waiting = this.isAuto && this.players.some((p) => p.socketId) ? this.waitingScreen() : null;
    if (waiting?.screen === this.autoNext?.screen) return;
    clearTimeout(this.autoNext?.timer);
    this.autoNext = waiting && {
      ...waiting,
      endsAt: Date.now() + waiting.durationMs,
      timer: setTimeout(() => {
        this.next();
        this.onTimer();
      }, waiting.durationMs),
    };
  }

  // Telio added a joke to this screen. Only once, so that the host cannot hold a screen forever.
  extendAuto(): boolean {
    const auto = this.autoNext;
    if (!auto || auto.isExtended) return false;
    clearTimeout(auto.timer);
    Object.assign(auto, {
      isExtended: true,
      endsAt: auto.endsAt + JOKE_EXTRA_MS,
      durationMs: auto.durationMs + JOKE_EXTRA_MS,
      timer: setTimeout(() => {
        this.next();
        this.onTimer();
      }, auto.endsAt + JOKE_EXTRA_MS - Date.now()),
    });
    return true;
  }

  setFormat(format: MatchFormat): boolean {
    if ((format !== 'partita' && format !== 'torneo') || this.isPlaying) return false;
    this.format = format;
    return true;
  }

  setLineup(lineup: unknown): boolean {
    if (!isLineup(lineup) || this.isPlaying) return false;
    this.lineup = lineup.map(({ gameId, length }) => ({ gameId, length }));
    return true;
  }

  startGame(): boolean {
    if (this.isPlaying || !this.canStart()) return false;
    if (this.format === 'torneo') {
      this.tournament = new Tournament(this.lineup);
      this.begin(this.lineup[0]);
    } else {
      this.begin({ gameId: this.selectedGame, length: this.matchLength[this.selectedGame] });
    }
    return true;
  }

  setPresenter(socketId: string, isOn: boolean): boolean {
    if (typeof isOn !== 'boolean') return false;
    if (isOn) this.presenterHosts.add(socketId);
    else this.presenterHosts.delete(socketId);
    if (this.intro && this.presenterHosts.size === 0) this.finishIntro(false);
    return true;
  }

  endIntro(id: number, isSkipped: boolean): boolean {
    if (this.intro?.state.id !== id || typeof isSkipped !== 'boolean') return false;
    this.finishIntro(isSkipped);
    return true;
  }

  playAgain(): boolean {
    const isOver = this.tournament ? !this.game && this.tournament.isFinished() : this.game?.isFinished();
    if (!isOver) return false;
    this.backToLobby();
    return this.startGame();
  }

  backToLobby() {
    clearTimeout(this.intro?.timer);
    this.intro = null;
    this.game?.dispose();
    this.game = null;
    this.tournament = null;
    this.players = this.players.filter((p) => !p.hasLeft);
  }

  next(): boolean {
    if (this.intro) return false;
    if (this.game && !this.game.isFinished()) {
      const hasMoved = this.game.next();
      this.recordGame();
      return hasMoved;
    }
    if (!this.tournament) return false;
    if (this.game) {
      this.game = null;
      return true;
    }
    const { nextGame } = this.tournament;
    if (!nextGame || !this.canStart()) return false;
    this.begin(nextGame);
    return true;
  }

  skipTimer = () => this.game?.skipTimer() ?? false;
  ownMove = (playerId: string): OwnMove | null => this.game?.ownMove(playerId) ?? null;

  answer(socketId: string, index: number, choice: number): number | null {
    const player = this.players.find((p) => p.socketId === socketId);
    if (!player || !(this.game instanceof Quiz)) return null;
    return this.game.answer(player.id, index, choice);
  }

  guess(socketId: string, index: number, text: string): GuessResult | FiloGuessResult {
    const player = this.players.find((p) => p.socketId === socketId);
    if (!player || !(this.game instanceof Catena || this.game instanceof Filo)) return 'NOT_ALLOWED';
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
    return (this.game instanceof Catena || this.game instanceof Filo) && this.game.hint();
  }

  private get isPlaying() {
    return this.game !== null || this.tournament !== null || this.intro !== null;
  }

  private canStart() {
    return canStart(this.mode, this.publicPlayers());
  }

  // The screen that only the host can leave. The final podium stays.
  private isFlagged() {
    const item = this.flaggedItem();
    return item !== null && this.blacklist.has(item.game, item.id);
  }

  private flaggedItem(index = this.game?.toState().index ?? -1) {
    const id = this.game?.itemAt(index);
    return this.game && id ? { game: this.gameId(this.game), id } : null;
  }

  private gameId(game: Quiz | Catena | Filo): PlayableGameId {
    return game instanceof Quiz ? 'quiz' : game instanceof Catena ? 'catena' : 'filo';
  }

  private waitingScreen() {
    if (this.intro) return null;
    if (this.game?.isOnLeaderboard()) return { screen: `leaderboard-${this.game.toState().index}`, durationMs: AUTO_LEADERBOARD_MS };
    if (!this.tournament) return null;
    const { played } = this.tournament.toRecord();
    if (this.game?.isFinished()) return { screen: `podium-${played}`, durationMs: AUTO_PODIUM_MS };
    if (this.game || this.tournament.isFinished() || !this.canStart()) return null;
    return { screen: `standings-${played}`, durationMs: AUTO_STANDINGS_MS };
  }

  // Telio speaks first, if he is on: the opening once per session, then the rules of a game not played yet.
  private begin(entry: LineupEntry) {
    const intro = this.presenterHosts.size === 0 ? null : !this.hasOpened ? this.opening(entry) : this.rules(entry);
    if (!intro) return this.play(entry);
    const timer = setTimeout(() => {
      this.finishIntro(false);
      this.onTimer();
    }, INTRO_MAX_MS);
    this.intro = { state: { ...intro, id: ++this.introCount }, entry, timer };
  }

  private opening({ gameId }: LineupEntry): Omit<Intro, 'id'> {
    this.hasOpened = true;
    // In a tournament each game explains itself when it starts.
    if (!this.tournament) this.explained.add(gameId);
    const lineup = this.tournament ? this.lineup.map((e) => e.gameId) : null;
    return { kind: 'opening', gameId, lineup, number: null };
  }

  private rules({ gameId }: LineupEntry): Omit<Intro, 'id'> | null {
    if (this.explained.has(gameId)) return null;
    this.explained.add(gameId);
    const number = this.tournament ? this.tournament.toRecord().played + 1 : null;
    return { kind: 'rules', gameId, lineup: null, number };
  }

  // A skip also skips the rules of the game that follows.
  private finishIntro(isSkipped: boolean) {
    const { entry, timer } = this.intro!;
    clearTimeout(timer);
    this.intro = null;
    if (isSkipped) {
      this.explained.add(entry.gameId);
      this.play(entry);
    } else this.begin(entry);
  }

  private play({ gameId, length }: LineupEntry, resumed?: { saved: QuizSnapshot; shiftMs: number }) {
    const getPlayers = () => this.gamePlayers();
    const onTimer = () => {
      this.recordGame();
      this.onTimer();
    };
    const avoid = this.tournament?.drawnWords;
    if (gameId === 'quiz') this.game = new Quiz(length, this.history, this.blacklist, getPlayers, onTimer, resumed);
    else {
      const game = new (gameId === 'catena' ? Catena : Filo)(length, this.history, this.blacklist, getPlayers, onTimer, avoid);
      this.tournament?.addWords(game.hiddenWords);
      this.game = game;
    }
  }

  // As soon as a game ends, so that a restart cannot lose it.
  private recordGame() {
    if (!this.tournament || !this.game?.isFinished()) return;
    this.tournament.record(this.game.toState());
  }

  private publicPlayers(): Player[] {
    return this.players.map(({ id, nickname, socketId, teamId }) => ({ id, nickname, connected: socketId !== null, teamId }));
  }

  // By players online, then by all players.
  private smallerTeam(): TeamId {
    const sizes = TEAMS.map(({ id }) => {
      const members = this.players.filter((p) => p.teamId === id && !p.hasLeft);
      return { id, online: members.filter((p) => p.socketId).length, total: members.length };
    });
    return sizes.sort((a, b) => a.online - b.online || a.total - b.total)[0].id;
  }

  private gamePlayers() {
    const now = Date.now();
    return this.players.map(({ id, nickname, socketId, droppedAt, teamId, hasLeft }) => ({
      id,
      nickname,
      teamId,
      hasLeft,
      present: socketId !== null || now - droppedAt < DROP_GRACE_MS,
    }));
  }
}
