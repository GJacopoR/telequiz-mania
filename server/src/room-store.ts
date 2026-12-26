import { TEAMS, type GameMode, type LineupEntry, type MatchFormat, type PlayableGameId, type Settings, type TeamId } from '@telequiz/shared';
import type { JsonStore } from './json-store';
import { isLineup, type TournamentRecord } from './tournament';

// A tournament left open on another evening is not worth bringing back.
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

// What it takes to go on with a tournament after a restart.
export interface RoomSnapshot {
  code: string;
  mode: GameMode;
  isAuto: boolean;
  // Missing in tournaments saved before them.
  settings?: Settings;
  players: { id: string; nickname: string; token: string; teamId: TeamId | null; hasLeft: boolean }[];
  tournament: TournamentRecord;
}

// The lobby and the games already played of a tournament, for a host that lives in a web page. Never a game in progress.
export interface LobbySnapshot {
  version: 1;
  code: string;
  mode: GameMode;
  format: MatchFormat;
  selectedGame: PlayableGameId;
  matchLength: Record<PlayableGameId, number>;
  lineup: LineupEntry[];
  // Missing in lobbies saved before them.
  settings?: Settings;
  isAuto: boolean;
  hasOpened: boolean;
  explained: PlayableGameId[];
  players: { id: string; nickname: string; token: string; teamId: TeamId | null; hasLeft: boolean }[];
  tournament: TournamentRecord | null;
}

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';
const isAmount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0;

export const isSettings = (value: any): value is Settings => typeof value?.isRace === 'boolean' && typeof value.waitsForVoice === 'boolean';

function isSnapshot(value: any): value is RoomSnapshot {
  const { code, mode, isAuto, settings, players, tournament } = value ?? {};
  const isTeam = (teamId: unknown) => (mode === 'solo' ? teamId === null : TEAMS.some((t) => t.id === teamId));
  return (
    /^[A-Z]{4}$/.test(code) &&
    (mode === 'solo' || mode === 'squadre') &&
    typeof isAuto === 'boolean' &&
    (settings === undefined || isSettings(settings)) &&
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

export class RoomStore {
  private lastSaved = '';

  constructor(private readonly store: JsonStore) {}

  load(): RoomSnapshot | null {
    try {
      const saved = this.store.read() as any;
      if (saved === undefined) return null;
      const { savedAt, room } = saved ?? {};
      if (!isSnapshot(room)) throw new Error('contenuto non valido');
      return Date.now() - savedAt < MAX_AGE_MS ? room : null;
    } catch (error) {
      this.warn('Torneo salvato illeggibile', error);
      return null;
    }
  }

  // Null deletes what was saved. Writes only when something changed.
  save(room: RoomSnapshot | null) {
    const content = JSON.stringify(room);
    if (content === this.lastSaved) return;
    this.lastSaved = content;
    try {
      if (!room) return this.store.remove();
      this.store.write({ savedAt: Date.now(), room });
    } catch (error) {
      this.warn('Torneo non salvato', error);
    }
  }

  private warn(message: string, error: unknown) {
    console.warn(`  ${message} (${this.store.name}): ${(error as Error).message}`);
  }
}
