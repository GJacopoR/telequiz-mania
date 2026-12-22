import { rmSync } from 'node:fs';
import { TEAMS, type GameMode, type TeamId } from '@telequiz/shared';
import { readJson, writeJson } from './json-file';
import { isLineup, type TournamentRecord } from './tournament';

// A tournament left open on another evening is not worth bringing back.
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

// What it takes to go on with a tournament after a restart.
export interface RoomSnapshot {
  code: string;
  mode: GameMode;
  isAuto: boolean;
  players: { id: string; nickname: string; token: string; teamId: TeamId | null; hasLeft: boolean }[];
  tournament: TournamentRecord;
}

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';
const isAmount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0;

function isSnapshot(value: any): value is RoomSnapshot {
  const { code, mode, isAuto, players, tournament } = value ?? {};
  const isTeam = (teamId: unknown) => (mode === 'solo' ? teamId === null : TEAMS.some((t) => t.id === teamId));
  return (
    /^[A-Z]{4}$/.test(code) &&
    (mode === 'solo' || mode === 'squadre') &&
    typeof isAuto === 'boolean' &&
    Array.isArray(players) &&
    players.every((p) => isText(p?.id) && isText(p.nickname) && isText(p.token) && isTeam(p.teamId) && typeof p.hasLeft === 'boolean') &&
    isLineup(tournament?.lineup) &&
    Number.isInteger(tournament.played) &&
    tournament.played >= 0 &&
    tournament.played <= tournament.lineup.length &&
    Array.isArray(tournament.entrants) &&
    tournament.entrants.every((e: any) => isText(e?.id) && isText(e.nickname)) &&
    typeof tournament.totals === 'object' &&
    tournament.totals !== null &&
    Object.values<any>(tournament.totals).every((t) => isAmount(t?.points) && isAmount(t.closeness) && isAmount(t.gained)) &&
    (tournament.usedWords === undefined || (Array.isArray(tournament.usedWords) && tournament.usedWords.every(isText)))
  );
}

export class SavedRoom {
  private lastSaved = '';

  constructor(private readonly path: string) {}

  load(): RoomSnapshot | null {
    try {
      const saved = readJson(this.path) as any;
      if (saved === undefined) return null;
      const { savedAt, room } = saved ?? {};
      if (!isSnapshot(room)) throw new Error('contenuto non valido');
      return Date.now() - savedAt < MAX_AGE_MS ? room : null;
    } catch (error) {
      this.warn('Torneo salvato illeggibile', error);
      return null;
    }
  }

  // Null deletes the file. Writes only when something changed.
  save(room: RoomSnapshot | null) {
    const content = JSON.stringify(room);
    if (content === this.lastSaved) return;
    this.lastSaved = content;
    try {
      if (!room) return rmSync(this.path, { force: true });
      writeJson(this.path, { savedAt: Date.now(), room });
    } catch (error) {
      this.warn('Torneo non salvato', error);
    }
  }

  private warn(message: string, error: unknown) {
    console.warn(`  ${message} (${this.path}): ${(error as Error).message}`);
  }
}
