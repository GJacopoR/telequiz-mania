import {
  AUTO_LEADERBOARD_MS,
  AUTO_PODIUM_MS,
  AUTO_STANDINGS_MS,
  DEFAULT_SETTINGS,
  GAMES,
  JOKE_EXTRA_MS,
  ROOM_CODE_LENGTH,
  TEAMS,
  canStart,
  isUntimed,
  isValidNickname,
  normalizeNickname,
  singleMatchLengths,
  type GameId,
  type GameMode,
  type Intro,
  type LettereOwn,
  type LineupEntry,
  type MatchFormat,
  type OwnMove,
  type PlayableGameId,
  type Player,
  type Result,
  type RoomState,
  type Settings,
  type TeamId,
} from '@telequiz/shared';
import { Catena, type GuessResult } from './catena';
import { Filo, type FiloGuessResult } from './filo';
import { Lettere, type LettereGuessResult } from './lettere';
import { shuffle } from './draw';
import { FlaggedItems } from './flagged-items';
import { PlayedItems } from './played-items';
import { Quiz } from './quiz';
import { randomInt } from './random';
import { isSettings, type LobbySnapshot, type RoomSnapshot } from './room-store';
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

type PlayedGame = Quiz | Catena | Filo | Lettere;

const WORD_GAMES = { catena: Catena, filo: Filo, lettere: Lettere };

export class Room {
  readonly code: string;
  private mode: GameMode = 'solo';
  private format: MatchFormat = 'partita';
  private selectedGame: PlayableGameId = 'quiz';
  private readonly matchLength: Record<PlayableGameId, number> = { quiz: 10, catena: 10, filo: 5, lettere: 5 };
  private lineup: LineupEntry[] = [
    { gameId: 'quiz', length: 5 },
    { gameId: 'catena', length: 5 },
    { gameId: 'quiz', length: 5 },
  ];
  private settings: Settings = DEFAULT_SETTINGS;
  private players: RoomPlayer[] = [];
  private game: PlayedGame | null = null;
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
    lobby: LobbySnapshot | null = null,
  ) {
    this.code = lobby?.code ?? saved?.code ?? generateCode();
    if (lobby) this.resumeLobby(lobby);
    if (lobby || !saved) return;
    this.mode = saved.mode;
    this.format = 'torneo';
    this.lineup = saved.tournament.lineup;
    this.players = saved.players.map((p) => ({ ...p, socketId: null, droppedAt: 0 }));
    this.tournament = new Tournament(this.lineup, saved.tournament);
    this.isAuto = saved.isAuto;
    this.settings = saved.settings ?? DEFAULT_SETTINGS;
    this.hasOpened = true;
    for (const { gameId } of this.lineup) this.explained.add(gameId);
  }

  // Null outside a tournament. The game in progress is not saved: after a restart it begins again.
  toSnapshot(): RoomSnapshot | null {
    if (!this.tournament) return null;
    const players = this.players.map(({ id, nickname, token, teamId, hasLeft }) => ({ id, nickname, token, teamId, hasLeft }));
    return { code: this.code, mode: this.mode, isAuto: this.isAuto, settings: this.settings, players, tournament: this.tournament.toRecord() };
  }

  toLobbySnapshot(): LobbySnapshot {
    const { code, mode, format, selectedGame, matchLength, lineup, settings, isAuto, hasOpened } = this;
    const players = this.players.map(({ id, nickname, token, teamId, hasLeft }) => ({ id, nickname, token, teamId, hasLeft }));
    const tournament = this.tournament?.toRecord() ?? null;
    return { version: 1, code, mode, format, selectedGame, matchLength, lineup, settings, isAuto, hasOpened, explained: [...this.explained], players, tournament };
  }

  private resumeLobby(saved: LobbySnapshot) {
    this.mode = saved.mode;
    this.format = saved.format;
    this.selectedGame = saved.selectedGame;
    Object.assign(this.matchLength, saved.matchLength);
    this.lineup = saved.lineup;
    this.settings = isSettings(saved.settings) ? saved.settings : DEFAULT_SETTINGS;
    this.isAuto = saved.isAuto;
    this.hasOpened = saved.hasOpened;
    for (const gameId of saved.explained) this.explained.add(gameId);
    this.players = saved.players.map((p) => ({ ...p, socketId: null, droppedAt: 0 }));
    if (saved.tournament) this.tournament = new Tournament(this.lineup, saved.tournament);
    // The game in progress is over, and so is the place of whoever had left it.
    else this.players = this.players.filter((p) => !p.hasLeft);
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
      settings: this.settings,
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
      this.checkUntimed();
      return { ok: true, player: existing };
    }

    const teamId = this.mode === 'squadre' ? this.smallerTeam() : null;
    const player: RoomPlayer = { id: crypto.randomUUID(), nickname, token: crypto.randomUUID(), socketId, droppedAt: 0, teamId, hasLeft: false };
    this.players.push(player);
    return { ok: true, player };
  }

  socketOf = (token: string) => this.players.find((p) => p.token === token)?.socketId ?? null;

  resume(token: string, socketId: string): { player: RoomPlayer; previousSocketId: string | null } | null {
    const player = this.players.find((p) => p.token === token);
    if (!player) return null;
    const previousSocketId = player.socketId;
    player.socketId = socketId;
    this.checkUntimed();
    return { player, previousSocketId };
  }

  // Everyone dropped, and only those who had already answered come back: without a time limit nothing else would end the question.
  // The others get the usual time to come back too.
  private checkUntimed() {
    if (this.game instanceof Quiz && !this.game.isTimed) this.checkAfterGrace();
  }

  private checkAfterGrace() {
    setTimeout(() => {
      this.game?.revealIfComplete();
      this.onTimer();
    }, DROP_GRACE_MS + 50);
  }

  markOffline(socketId: string): boolean {
    const player = this.players.find((p) => p.socketId === socketId);
    if (!player) return false;
    player.socketId = null;
    player.droppedAt = Date.now();
    this.checkAfterGrace();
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

  setSettings(settings: unknown): boolean {
    // Who scores cannot change half-way. Waiting for Telio can: it starts from the next question, and stops at once.
    if (!isSettings(settings) || (this.isPlaying && settings.isRace !== this.settings.isRace)) return false;
    this.settings = { isRace: settings.isRace, waitsForVoice: settings.waitsForVoice };
    if (!settings.waitsForVoice && this.game instanceof Quiz) this.game.endReading();
    return true;
  }

  setMatchLength(length: number): boolean {
    if (!singleMatchLengths(this.selectedGame).includes(length) || this.isPlaying) return false;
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
      this.begin(this.lineup[0], 'opening');
    } else {
      this.begin({ gameId: this.selectedGame, length: this.matchLength[this.selectedGame] }, 'opening');
    }
    return true;
  }

  setPresenter(socketId: string, isOn: boolean): boolean {
    if (typeof isOn !== 'boolean') return false;
    if (isOn) this.presenterHosts.add(socketId);
    else this.presenterHosts.delete(socketId);
    if (this.presenterHosts.size > 0) return true;
    if (this.intro) this.finishIntro(false);
    if (this.game instanceof Quiz) this.game.endReading();
    return true;
  }

  endIntro(id: number, isSkipped: boolean): boolean {
    if (this.intro?.state.id !== id || typeof isSkipped !== 'boolean') return false;
    this.finishIntro(isSkipped);
    return true;
  }

  endReading(index: number): boolean {
    return this.game instanceof Quiz && this.game.endReading(index);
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
    this.begin(nextGame, 'rules');
    return true;
  }

  skipTimer = () => this.game?.skipTimer() ?? false;
  ownMove = (playerId: string): OwnMove | null => this.game?.ownMove(playerId) ?? null;

  answer(socketId: string, index: number, choice: number, matchId?: number): number | null {
    const player = this.players.find((p) => p.socketId === socketId);
    if (!player || !(this.game instanceof Quiz) || !this.isInPlay(matchId)) return null;
    return this.game.answer(player.id, index, choice);
  }

  guess(socketId: string, index: number, text: string, matchId?: number): GuessResult | FiloGuessResult | LettereGuessResult {
    const player = this.players.find((p) => p.socketId === socketId);
    if (!player || !this.game || this.game instanceof Quiz || !this.isInPlay(matchId)) return 'NOT_ALLOWED';
    return this.game.guess(player.id, index, text);
  }

  call(socketId: string, index: number, letter: string, matchId: number): LettereOwn | null {
    const player = this.players.find((p) => p.socketId === socketId);
    if (!player || !(this.game instanceof Lettere) || matchId !== this.game.matchId) return null;
    return this.game.call(player.id, index, letter);
  }

  stopBoard(socketId: string, index: number, matchId: number): boolean {
    const player = this.players.find((p) => p.socketId === socketId);
    return player !== undefined && this.game instanceof Lettere && matchId === this.game.matchId && this.game.stopBoard(player.id, index);
  }

  // A slow line can bring a move made in the match before. An older page does not say which one it means, and is trusted.
  private isInPlay(matchId?: number) {
    return matchId === undefined || matchId === this.game?.matchId;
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
    return this.game !== null && !(this.game instanceof Quiz) && this.game.hint();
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

  private gameId(game: PlayedGame): PlayableGameId {
    return game instanceof Quiz ? 'quiz' : game instanceof Catena ? 'catena' : game instanceof Filo ? 'filo' : 'lettere';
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

  // Telio speaks first, if he is on.
  private begin(entry: LineupEntry, kind: Intro['kind']) {
    if (this.presenterHosts.size === 0) return this.play(entry);
    const intro = kind === 'opening' ? this.opening(entry) : this.rules(entry);
    const timer = setTimeout(() => {
      this.finishIntro(false);
      this.onTimer();
    }, INTRO_MAX_MS);
    this.intro = { state: { ...intro, id: ++this.introCount }, entry, timer };
  }

  private opening(entry: LineupEntry): Omit<Intro, 'id'> {
    const intro = { ...this.introOf(entry), kind: 'opening' as const, lineup: this.tournament ? this.lineup.map((e) => e.gameId) : null };
    this.hasOpened = true;
    // In a tournament each game explains itself when it starts.
    if (!this.tournament) this.explained.add(entry.gameId);
    return intro;
  }

  private rules(entry: LineupEntry): Omit<Intro, 'id'> {
    const intro = { ...this.introOf(entry), kind: 'rules' as const, number: this.tournament!.toRecord().played + 1 };
    this.explained.add(entry.gameId);
    return intro;
  }

  private introOf({ gameId, length }: LineupEntry) {
    const isTimed = !isUntimed(gameId, length);
    return { gameId, lineup: null, number: null, isTimed, isRace: this.settings.isRace, isFirst: !this.hasOpened, isKnown: this.explained.has(gameId) };
  }

  // The first game of a tournament gets its rules after the opening, unless they are known. A skip skips them too.
  private finishIntro(isSkipped: boolean) {
    const { state, entry, timer } = this.intro!;
    clearTimeout(timer);
    this.intro = null;
    if (!isSkipped && state.kind === 'opening' && !this.explained.has(entry.gameId)) return this.begin(entry, 'rules');
    this.explained.add(entry.gameId);
    this.play(entry);
  }

  private play({ gameId, length }: LineupEntry) {
    const getPlayers = () => this.gamePlayers();
    const onTimer = () => {
      this.recordGame();
      this.onTimer();
    };
    const avoid = this.tournament?.drawnWords;
    const { isRace } = this.settings;
    const isRead = () => this.settings.waitsForVoice && this.presenterHosts.size > 0;
    if (gameId === 'quiz') this.game = new Quiz(length, this.history, this.blacklist, getPlayers, onTimer, isRace, isRead);
    else {
      const game = new WORD_GAMES[gameId](length, this.history, this.blacklist, getPlayers, onTimer, isRace, avoid);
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
