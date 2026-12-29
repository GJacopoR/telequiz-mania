import { create } from 'zustand';
import {
  NICKNAME_MAX,
  NICKNAME_MIN,
  normalizeNickname,
  type ErrorCode,
  type GameId,
  type GameMode,
  type GameState,
  type HostJoinResult,
  type LineupEntry,
  type MatchFormat,
  type OwnMove,
  type PlayerAnswerResult,
  type PlayerCallResult,
  type PlayerGuessResult,
  type PlayerJoinResult,
  type Result,
  type RoomState,
  type Settings,
  type TeamId,
  type TeamStanding,
} from '@telequiz/shared';
import { ACK_TIMEOUT, socket } from './socket';
import { isPresenterOn } from './speech';

const TOKEN_KEY = 'telequiz:playerToken';
const NICKNAME_KEY = 'telequiz:nickname';

interface AppState {
  online: boolean;
  room: RoomState | null;
  joinUrl: string | null;
  playerToken: string | null;
  playerId: string | null;
  own: OwnMove | null;
  clockOffset: number;
  nickname: string;
  notice: string | null;
}

export const useStore = create<AppState>(() => ({
  online: false,
  room: null,
  joinUrl: null,
  playerToken: localStorage.getItem(TOKEN_KEY),
  playerId: null,
  own: null,
  clockOffset: 0,
  nickname: localStorage.getItem(NICKNAME_KEY) ?? '',
  notice: null,
}));

const { setState, getState } = useStore;

const ERROR_MESSAGES: Record<ErrorCode, string> = {
  ROOM_NOT_FOUND: 'Stanza non trovata. Controlla il codice sulla TV.',
  INVALID_NICKNAME: `Il nome deve avere da ${NICKNAME_MIN} a ${NICKNAME_MAX} caratteri.`,
  NICKNAME_TAKEN: 'Questo nome è già in gioco. Scegline un altro.',
  INVALID_TOKEN: 'Il tuo posto nella stanza non è più disponibile. Entra di nuovo.',
  TOO_FAST: 'Un attimo! Aspetta un secondo e riprova.',
  NOT_ALLOWED: 'Operazione non consentita in questo momento.',
};

function endSession(notice: string | null) {
  localStorage.removeItem(TOKEN_KEY);
  setState({ playerToken: null, room: null, notice });
}

function receiveRoom(room: RoomState, extra: Partial<AppState> = {}) {
  const { game, autoNext } = room;
  const isRound = game !== null && 'serverNow' in game;
  const timing = isRound ? game : autoNext;
  if (timing) setState({ clockOffset: timing.serverNow - Date.now() });
  setState({ room, ...extra, ...(isRound ? {} : { own: null }) });
}

socket.on('connect', () => setState({ online: true }));
socket.on('disconnect', () => setState({ online: false }));
socket.on('room:state', (room) => receiveRoom(room));
socket.on('player:own', (own) => setState({ own }));
socket.on('player:removed', () => endSession('L’host ti ha tolto dalla stanza. Puoi entrare di nuovo.'));

const ignoreAck = () => {};

// `use` runs as soon as the reply comes: after an `await`, the reply would replace the newer states that can arrive together with it.
const request = <R>(send: (reply: (error: Error | null, res: R) => void) => void, use: (res: R) => void) =>
  new Promise<R>((resolve, reject) => {
    send((error, res) => {
      if (error) return reject(error);
      use(res);
      resolve(res);
    });
  });

export async function hostJoin() {
  const res = await request<HostJoinResult>(
    (reply) => socket.timeout(ACK_TIMEOUT).emit('host:join', reply),
    (joined) => joined.ok && receiveRoom(joined.room, { joinUrl: joined.joinUrl }),
  );
  if (res.ok) setPresenter(isPresenterOn());
}

export const selectGame = (gameId: GameId) => socket.emit('host:selectGame', { gameId }, ignoreAck);
export const setMode = (mode: GameMode) => socket.emit('host:setMode', { mode }, ignoreAck);
export const setFormat = (format: MatchFormat) => socket.emit('host:setFormat', { format }, ignoreAck);
export const setLineup = (lineup: LineupEntry[]) => socket.emit('host:setLineup', { lineup }, ignoreAck);
export const setAuto = (isAuto: boolean) => socket.emit('host:setAuto', { isAuto }, ignoreAck);
export const setSettings = (settings: Settings) => socket.emit('host:setSettings', settings, ignoreAck);
export const flagItem = (index: number, isWrong: boolean) => socket.emit('host:flag', { index, isWrong }, ignoreAck);
export const setMatchLength = (length: number) => socket.emit('host:setMatchLength', { length }, ignoreAck);
export const startGame = () => socket.emit('host:startGame', ignoreAck);
export const skipTimer = () => socket.emit('host:skipTimer', ignoreAck);
// False when the word has no more letters to give.
export async function askHint(): Promise<boolean> {
  const res: Result = await socket.timeout(ACK_TIMEOUT).emitWithAck('host:hint').catch(() => ({ ok: true }));
  return res.ok;
}
export const nextStep = () => socket.emit('host:next', ignoreAck);
export const playAgain = () => socket.emit('host:playAgain', ignoreAck);
export const backToLobby = () => socket.emit('host:backToLobby', ignoreAck);
export const removePlayer = (playerId: string) => socket.emit('host:removePlayer', { playerId }, ignoreAck);
export const extendAuto = () => socket.emit('host:extendAuto', ignoreAck);
export const setPresenter = (isOn: boolean) => socket.emit('host:setPresenter', { isOn }, ignoreAck);
export const endIntro = (id: number, isSkipped: boolean) => socket.emit('host:endIntro', { id, isSkipped }, ignoreAck);
export const endReading = (index: number) => socket.emit('host:endReading', { index }, ignoreAck);

let lastResume = 0;

export async function playerResume() {
  const { playerToken, playerId } = getState();
  if (!playerToken) return;
  // The question on the screen may be over: its buttons wait until the room says how things are now.
  if (playerId) setState({ online: false });
  const request = ++lastResume;
  await new Promise<void>((resolve, reject) => {
    // Used as soon as it comes: after an `await`, the reply would replace the newer states that can arrive together with it.
    socket.timeout(ACK_TIMEOUT).emit('player:resume', { playerToken }, (error, res) => {
      // An older request says nothing about now: not how the room is, and not that the line is dead.
      if (request !== lastResume) return resolve();
      if (error) return reject(error);
      setState({ online: socket.connected });
      if (res.ok) receiveRoom(res.room, { playerId: res.playerId, own: res.own });
      else endSession(ERROR_MESSAGES[res.error]);
      resolve();
    });
  });
}

export async function playerJoin(code: string, rawNickname: string) {
  const nickname = normalizeNickname(rawNickname);
  setState({ notice: null });
  try {
    await request<PlayerJoinResult>(
      (reply) => socket.timeout(ACK_TIMEOUT).emit('player:join', { code, nickname }, reply),
      (res) => {
        if (!res.ok) return setState({ notice: ERROR_MESSAGES[res.error] });
        localStorage.setItem(TOKEN_KEY, res.playerToken);
        localStorage.setItem(NICKNAME_KEY, nickname);
        receiveRoom(res.room, {
          playerToken: res.playerToken,
          playerId: res.playerId,
          own: res.own,
          nickname,
        });
      },
    );
  } catch {
    setState({
      notice:
        import.meta.env.MODE === 'relay'
          ? 'La TV non risponde. Controlla che il gioco sia aperto sulla TV e di avere Internet, poi riprova.'
          : 'Il server non risponde. Controlla di essere sul Wi-Fi di casa e riprova.',
    });
  }
}

export const chooseTeam = (teamId: TeamId) => socket.emit('player:chooseTeam', { teamId }, ignoreAck);

// The standings on screen: those of the game, or of the tournament between two games.
export const useScoreboard = () => useStore(({ room }) => room?.game ?? room?.tournament ?? null);

// Null in solo mode.
export const useMyTeam = (): TeamStanding | null =>
  useStore(({ room, playerId }) => {
    const me = room?.players.find((p) => p.id === playerId);
    return (room?.game ?? room?.tournament)?.teams?.find((t) => t.teamId === me?.teamId) ?? null;
  });

// The question or the word that a move is for.
export type Round = Pick<GameState, 'matchId' | 'index'>;

// A late reply says nothing about the next one.
function isOpen({ matchId, index }: Round) {
  const game = getState().room?.game;
  return game != null && 'serverNow' in game && game.matchId === matchId && game.index === index;
}

export function playerAnswer(round: Round, choice: number) {
  const { matchId, index } = round;
  const tapped: OwnMove = { kind: 'quiz', choice };
  setState({ own: tapped });
  socket.timeout(ACK_TIMEOUT).emit('player:answer', { matchId, index, choice }, (error: Error | null, res: PlayerAnswerResult) => {
    if (!error && res.ok) {
      if (isOpen(round)) setState({ own: { kind: 'quiz', choice: res.choice } });
      return;
    }
    // Not if the room has said something since: the answer may have counted, and only the reply was lost.
    if (getState().own === tapped) setState({ own: null });
  });
}

// Returns a message when the guess could not be counted.
export async function playerGuess(round: Round, text: string) {
  const { matchId, index } = round;
  try {
    const res = await request<PlayerGuessResult>(
      (reply) => socket.timeout(ACK_TIMEOUT).emit('player:guess', { matchId, index, text }, reply),
      (guessed) => guessed.ok && isOpen(round) && setState({ own: guessed.own }),
    );
    return res.ok ? res : ERROR_MESSAGES[res.error];
  } catch {
    return 'Il server non risponde. Riprova.';
  }
}

// False when the letter could not be called.
export async function playerCall({ matchId, index }: Round, letter: string): Promise<boolean> {
  try {
    const res = await request<PlayerCallResult>(
      (reply) => socket.timeout(ACK_TIMEOUT).emit('player:call', { matchId, index, letter }, reply),
      (called) => called.ok && isOpen({ matchId, index }) && setState({ own: called.own }),
    );
    return res.ok;
  } catch {
    return false;
  }
}

// False when someone else was faster, or the letters are over.
export async function playerStop({ matchId, index }: Round): Promise<boolean> {
  const res: Result = await socket.timeout(ACK_TIMEOUT).emitWithAck('player:stop', { matchId, index }).catch(() => ({ ok: false, error: 'NOT_ALLOWED' }));
  return res.ok;
}

export function playerLeave() {
  socket.emit('player:leave', ignoreAck);
  endSession(null);
}
