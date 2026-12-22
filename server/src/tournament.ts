import {
  GAMES,
  LINEUP_MAX,
  LINEUP_MIN,
  MATCH_LENGTHS,
  TEAMS,
  type LineupEntry,
  type Player,
  type Scoreboard,
  type TournamentState,
} from '@telequiz/shared';
import { normalizeGuess } from './normalize';
import { ranked } from './ranking';

const PLACEMENT_POINTS = [10, 7, 5, 3, 2];
const LAST_PLACES_POINTS = 1;
const TEAM_WIN = 3;
const TEAM_DRAW = 1;

// `closeness` adds up each game's score as a share of the winner's, and breaks ties.
interface Total {
  points: number;
  closeness: number;
  gained: number;
}

export interface TournamentRecord {
  lineup: LineupEntry[];
  played: number;
  // Who is in the standings of the last game.
  entrants: { id: string; nickname: string }[];
  // By player or team id.
  totals: Record<string, Total>;
  // Hidden words of La Catena and Il Filo Comune already drawn, normalized. Missing in tournaments saved before it.
  usedWords?: string[];
}

const NOTHING: Total = { points: 0, closeness: 0, gained: 0 };

export function isLineup(value: unknown): value is LineupEntry[] {
  if (!Array.isArray(value) || value.length < LINEUP_MIN || value.length > LINEUP_MAX) return false;
  return value.every((entry) => {
    const isAvailable = GAMES.some((g) => g.id === entry?.gameId && g.available);
    return isAvailable && MATCH_LENGTHS[entry.gameId as LineupEntry['gameId']].includes(entry.length);
  });
}

// Adds up finished games. It only reads their standings, so any game fits.
export class Tournament {
  private played: number;
  private entrants: TournamentRecord['entrants'];
  private totals: Map<string, Total>;
  private readonly usedWords: Set<string>;

  constructor(
    private readonly lineup: LineupEntry[],
    record?: TournamentRecord,
  ) {
    this.played = record?.played ?? 0;
    this.entrants = record?.entrants ?? [];
    this.totals = new Map(Object.entries(record?.totals ?? {}));
    this.usedWords = new Set(record?.usedWords ?? []);
  }

  // So that a word never comes back in another game of the same tournament.
  get drawnWords(): ReadonlySet<string> {
    return this.usedWords;
  }

  addWords(words: string[]) {
    for (const word of words) this.usedWords.add(normalizeGuess(word));
  }

  get nextGame(): LineupEntry | undefined {
    return this.lineup[this.played];
  }

  isFinished() {
    return this.played === this.lineup.length;
  }

  record({ standings, teams }: Scoreboard) {
    this.played++;
    this.entrants = standings.map(({ playerId, nickname }) => ({ id: playerId, nickname }));
    for (const total of this.totals.values()) total.gained = 0;

    const best = Math.max(0, ...standings.map((s) => s.score));
    for (const { playerId, score, rank } of standings) {
      this.add(playerId, score, best, PLACEMENT_POINTS[rank - 1] ?? LAST_PLACES_POINTS);
    }
    const bestTeam = Math.max(0, ...(teams ?? []).map((t) => t.score));
    const isDraw = teams?.every((t) => t.rank === 1);
    for (const { teamId, score, rank } of teams ?? []) {
      this.add(teamId, score, bestTeam, isDraw ? TEAM_DRAW : rank === 1 ? TEAM_WIN : 0);
    }
  }

  toState(players: Player[], isPlaying: boolean): TournamentState {
    const rank = <T extends Total>(entries: T[]) =>
      ranked(entries, (a, b) => b.points - a.points || Number((b.closeness - a.closeness).toFixed(6)));
    const standings = rank((this.played > 0 ? this.entrants : players).map((p) => ({ ...p, ...this.totalOf(p.id) })));
    const teams = rank(TEAMS.map((t) => ({ ...t, ...this.totalOf(t.id) })));

    return {
      lineup: this.lineup,
      played: this.played,
      step: isPlaying ? 'match' : this.isFinished() ? 'finished' : 'standings',
      standings: standings.map(({ id, nickname, points, gained, rank }) => ({ playerId: id, nickname, score: points, gained, rank })),
      teams: players.some((p) => p.teamId)
        ? teams.map(({ id, points, gained, rank }) => ({ teamId: id, score: points, gained, rank }))
        : null,
    };
  }

  toRecord(): TournamentRecord {
    return { lineup: this.lineup, played: this.played, entrants: this.entrants, totals: Object.fromEntries(this.totals), usedWords: [...this.usedWords] };
  }

  private add(id: string, score: number, best: number, points: number) {
    if (score === 0) return;
    const total = this.totalOf(id);
    this.totals.set(id, { points: total.points + points, closeness: total.closeness + score / best, gained: points });
  }

  private totalOf(id: string) {
    return this.totals.get(id) ?? NOTHING;
  }
}
