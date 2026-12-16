import { create } from 'zustand';
import {
  NICKNAME_MAX,
  NICKNAME_MIN,
  normalizeNickname,
  type ErrorCode,
  type GameId,
  type HostJoinResult,
  type PlayerAnswerResult,
  type PlayerJoinResult,
  type PlayerResumeResult,
  type QuestionCount,
  type RoomState,
} from '@telequiz/shared';
import { ACK_TIMEOUT, socket } from './socket';

const TOKEN_KEY = 'telequiz:playerToken';
const NICKNAME_KEY = 'telequiz:nickname';

interface AppState {
  online: boolean;
  room: RoomState | null;
  joinUrl: string | null;
  playerToken: string | null;
  playerId: string | null;
  choice: number | null;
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
  choice: null,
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
  NOT_ALLOWED: 'Operazione non consentita in questo momento.',
};

function endSession(notice: string | null) {
  localStorage.removeItem(TOKEN_KEY);
  setState({ playerToken: null, room: null, notice });
}

function receiveRoom(room: RoomState, extra: Partial<AppState> = {}) {
  const { quiz } = room;
  if (quiz?.step === 'question') setState({ room, clockOffset: quiz.serverNow - Date.now(), ...extra });
  else setState({ room, ...extra, choice: null });
}

socket.on('connect', () => setState({ online: true }));
socket.on('disconnect', () => setState({ online: false }));
socket.on('room:state', (room) => receiveRoom(room));
socket.on('player:removed', () => endSession('L’host ti ha tolto dalla stanza. Puoi entrare di nuovo.'));

const ignoreAck = () => {};

export async function hostJoin() {
  const res: HostJoinResult = await socket.timeout(ACK_TIMEOUT).emitWithAck('host:join');
  if (res.ok) receiveRoom(res.room, { joinUrl: res.joinUrl });
}

export const selectGame = (gameId: GameId) => socket.emit('host:selectGame', { gameId }, ignoreAck);
export const setQuestionCount = (count: QuestionCount) => socket.emit('host:setQuestionCount', { count }, ignoreAck);
export const startGame = () => socket.emit('host:startGame', ignoreAck);
export const skipTimer = () => socket.emit('host:skipTimer', ignoreAck);
export const nextQuestion = () => socket.emit('host:next', ignoreAck);
export const playAgain = () => socket.emit('host:playAgain', ignoreAck);
export const backToLobby = () => socket.emit('host:backToLobby', ignoreAck);
export const removePlayer = (playerId: string) => socket.emit('host:removePlayer', { playerId }, ignoreAck);

export async function playerResume() {
  const { playerToken } = getState();
  if (!playerToken) return;
  const res: PlayerResumeResult = await socket.timeout(ACK_TIMEOUT).emitWithAck('player:resume', { playerToken });
  if (res.ok) receiveRoom(res.room, { playerId: res.playerId, choice: res.choice });
  else endSession(ERROR_MESSAGES[res.error]);
}

export async function playerJoin(code: string, rawNickname: string) {
  const nickname = normalizeNickname(rawNickname);
  setState({ notice: null });
  try {
    const res: PlayerJoinResult = await socket.timeout(ACK_TIMEOUT).emitWithAck('player:join', { code, nickname });
    if (!res.ok) return setState({ notice: ERROR_MESSAGES[res.error] });
    localStorage.setItem(TOKEN_KEY, res.playerToken);
    localStorage.setItem(NICKNAME_KEY, nickname);
    receiveRoom(res.room, {
      playerToken: res.playerToken,
      playerId: res.playerId,
      choice: res.choice,
      nickname,
    });
  } catch {
    setState({ notice: 'Il server non risponde. Controlla di essere sul Wi-Fi di casa e riprova.' });
  }
}

export async function playerAnswer(index: number, choice: number) {
  setState({ choice });
  try {
    const res: PlayerAnswerResult = await socket
      .timeout(ACK_TIMEOUT)
      .emitWithAck('player:answer', { index, choice });
    setState({ choice: res.ok ? res.choice : null });
  } catch {
    setState({ choice: null });
  }
}

export function playerLeave() {
  socket.emit('player:leave', ignoreAck);
  endSession(null);
}
