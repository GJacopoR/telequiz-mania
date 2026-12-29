import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@telequiz/shared';
import { Blacklist } from '../src/blacklist';
import { History } from '../src/history';
import { Room } from '../src/room';
import { SavedRoom } from '../src/saved-room';

// Real files, written by the game in December 2026. Never regenerate them: PCs that already have the game keep files like these.
const original = (name: string) => readFileSync(join(import.meta.dirname, 'saved', name), 'utf8');

const HOUR_MS = 3_600_000;

let dir: string;
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers();
  dir = mkdtempSync(join(tmpdir(), 'telequiz-'));
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  expect(warn).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

function copyOf(name: string) {
  const path = join(dir, name);
  copyFileSync(join(import.meta.dirname, 'saved', name), path);
  return path;
}

it('reads the questions already played in the same order, and writes them back identically', () => {
  const path = copyOf('history.json');
  const saved = JSON.parse(original('history.json'));
  const history = new History(path);
  expect({ quiz: history.of('quiz'), catena: history.of('catena'), filo: history.of('filo') }).toEqual(saved);

  rmSync(path);
  // The latest one is already the last, so the list stays as it was.
  history.mark('quiz', saved.quiz.at(-1));
  // This file is older than Lettera dopo lettera, whose list is added.
  expect(readFileSync(path, 'utf8')).toBe(original('history.json').replace(/}\s*$/, ',"lettere":[]}'));
});

it('reads the reported questions, and keeps them all when it writes', () => {
  const path = copyOf('blacklist.json');
  const saved = JSON.parse(original('blacklist.json'));
  const blacklist = new Blacklist(path);
  expect(saved.quiz.filter((id: string) => blacklist.has('quiz', id))).toEqual(saved.quiz);

  blacklist.set('quiz', saved.quiz[0], true);
  // This file is older than Il Filo Comune and Lettera dopo lettera, whose lists are added.
  expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({ ...saved, filo: [], lettere: [] });
});

it('reads a tournament, brings the room back and writes back all it had', () => {
  const path = copyOf('tournament.json');
  const { savedAt, room } = JSON.parse(original('tournament.json'));
  vi.setSystemTime(savedAt);
  const loaded = new SavedRoom(path).load();
  expect(loaded).toEqual(room);

  const snapshot = new Room(() => {}, loaded).toSnapshot();
  // This file is older than the settings, which are added.
  const complete = { ...room, settings: DEFAULT_SETTINGS };
  expect(snapshot).toEqual(complete);
  rmSync(path);
  new SavedRoom(path).save(snapshot);
  expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({ savedAt, room: complete });
});

it('brings a tournament back until 12 hours after it was saved, and not from then on', () => {
  const path = copyOf('tournament.json');
  const { savedAt, room } = JSON.parse(original('tournament.json'));
  const loadAt = (time: number) => {
    vi.setSystemTime(time);
    return new SavedRoom(path).load();
  };
  expect(loadAt(savedAt + 12 * HOUR_MS - 1)).toEqual(room);
  expect(loadAt(savedAt + 12 * HOUR_MS)).toBeNull();
  expect(loadAt(savedAt + 24 * HOUR_MS)).toBeNull();
});
