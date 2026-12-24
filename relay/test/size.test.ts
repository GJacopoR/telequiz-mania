import { expect, test } from 'vitest';
import { LIMITS } from './limits';
import { Room } from '../../server/src/room';

// What a sealed text takes, in base64.
const sealed = (value: unknown) => Math.ceil(((new TextEncoder().encode(JSON.stringify(value)).length + 28) * 4) / 3);

test.each(['quiz', 'catena', 'filo'] as const)('a full room fits in the largest message of the relay: %s', (gameId) => {
  const room = new Room(() => {});
  for (let i = 0; i < LIMITS.guests; i++) room.join(room.code, `Nome lungo ${i}`.padEnd(12, 'x').slice(0, 12), `s${i}`);
  room.setMode('squadre');
  room.selectGame(gameId);
  room.setMatchLength(gameId === 'filo' ? 8 : 15);
  room.startGame();
  for (let i = 0; i < LIMITS.guests; i++) gameId === 'quiz' ? room.answer(`s${i}`, 0, i % 4) : room.guess(`s${i}`, 0, 'parola sbagliata');
  room.skipTimer();
  const own = room.ownMoves().reduce((sum, m) => sum + sealed(m) + 60, 0);
  const frame = sealed(room.toState()) + sealed(room.toMatchSnapshot()) + own + LIMITS.guests * 40;
  expect(frame).toBeLessThan(LIMITS.hostFrame / 2);
});
