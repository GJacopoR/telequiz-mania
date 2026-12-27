import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SavedRoom, type RoomSnapshot } from '../src/saved-room';

let dir: string;
let path: string;
let warn: ReturnType<typeof vi.spyOn>;

const room: RoomSnapshot = {
  code: 'BCDF',
  mode: 'solo',
  isAuto: false,
  players: [{ id: 'p1', nickname: 'Anna', token: 't1', teamId: null, hasLeft: false }],
  tournament: {
    lineup: [{ gameId: 'quiz', length: 5 }, { gameId: 'catena', length: 10 }],
    played: 1,
    entrants: [{ id: 'p1', nickname: 'Anna' }],
    totals: { p1: { points: 10, closeness: 1, gained: 10 } },
  },
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'telequiz-'));
  path = join(dir, 'data', 'tournament.json');
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

const load = () => new SavedRoom(path).load();
const write = (content: string) => {
  new SavedRoom(path).save(room);
  writeFileSync(path, content);
};

describe('saved room', () => {
  it('finds nothing the first time, without complaining', () => {
    expect(load()).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it('gives back what it saved, in a file only its owner can read', () => {
    new SavedRoom(path).save(room);
    expect(load()).toEqual(room);
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(existsSync(`${path}.tmp`)).toBe(false);
  });

  it('writes only when something changed, and deletes the file at the end', () => {
    const saved = new SavedRoom(path);
    saved.save(room);
    writeFileSync(path, 'untouched');
    saved.save(structuredClone(room));
    expect(readFileSync(path, 'utf8')).toBe('untouched');
    saved.save(null);
    expect(existsSync(path)).toBe(false);
  });

  it('forgets a tournament after 12 hours', () => {
    new SavedRoom(path).save(room);
    vi.useFakeTimers({ now: Date.now() + 11.9 * 3_600_000 });
    expect(load()).toEqual(room);
    vi.setSystemTime(Date.now() + 0.2 * 3_600_000);
    expect(load()).toBeNull();
  });

  const broken = (change: (copy: any) => void) => {
    const copy = structuredClone(room);
    change(copy);
    return JSON.stringify({ savedAt: Date.now(), room: copy });
  };

  it.each([
    ['half a file', '{"savedAt":1,"room":{"co'],
    ['null', 'null'],
    ['an empty object', '{}'],
    ['no code', broken((r) => delete r.code)],
    ['an unknown mode', broken((r) => (r.mode = 'altro'))],
    ['a player without a token', broken((r) => delete r.players[0].token)],
    ['a team in solo mode', broken((r) => (r.players[0].teamId = 'a'))],
    ['no team in squadre mode', broken((r) => (r.mode = 'squadre'))],
    ['settings of another kind', broken((r) => (r.settings = { isRace: 1, waitsForVoice: false }))],
    ['a bad lineup', broken((r) => (r.tournament.lineup[0].length = 99))],
    ['more games played than planned', broken((r) => (r.tournament.played = 3))],
    ['points that are not numbers', broken((r) => (r.tournament.totals.p1.points = '10'))],
    ['an entrant without a name', broken((r) => (r.tournament.entrants = [{ id: 'p1' }]))],
    ['no totals', broken((r) => (r.tournament.totals = null))],
  ])('ignores a file with %s, and warns', (_name, content) => {
    write(content);
    expect(load()).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
  });

  it('keeps the game going when the disk refuses to write', () => {
    chmodSync(dir, 0o500);
    expect(() => new SavedRoom(path).save(room)).not.toThrow();
    expect(warn).toHaveBeenCalledOnce();
    chmodSync(dir, 0o700);
  });
});
