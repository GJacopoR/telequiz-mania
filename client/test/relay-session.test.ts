import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { hostSession } from '../src/relay/session';

const HOUR = 60 * 60 * 1000;
const saved = new Map<string, string>();

beforeEach(() => {
  saved.clear();
  vi.useFakeTimers({ now: 1_000_000 });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
    removeItem: (key: string) => void saved.delete(key),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// As `keepAlive` does while the page is open.
const playUntil = (at: number) => {
  vi.setSystemTime(at);
  saved.set('telequiz:relayAlive', `${at}`);
};

test('a host page that reloads finds its room again for as long as the relay keeps it', () => {
  const start = Date.now();
  const { room } = hostSession();
  expect(hostSession().room).toBe(room);
  // Opened in the morning, played in the evening: the hours count from the last use.
  playUntil(start + 13 * HOUR);
  expect(hostSession().room).toBe(room);
  vi.setSystemTime(start + 13 * HOUR + 11 * HOUR - 1);
  expect(hostSession().room).toBe(room);
  // The relay deletes everything after a day, whatever happens.
  playUntil(start + 24 * HOUR);
  expect(hostSession().room).not.toBe(room);
});

test('a room that nobody used for 12 hours is not opened again', () => {
  const { room } = hostSession();
  playUntil(Date.now() + HOUR);
  vi.advanceTimersByTime(12 * HOUR);
  expect(hostSession().room).not.toBe(room);
});
