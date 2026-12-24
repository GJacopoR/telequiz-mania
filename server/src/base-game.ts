import { TEAMS, type GameState, type OwnMove, type Standing, type TeamId, type TeamStanding } from '@telequiz/shared';
import { byScore, ranked } from './ranking';

const BASE_POINTS = 1000;
const SPEED_BONUS = 500;

export interface GamePlayer {
  id: string;
  nickname: string;
  present: boolean;
  hasLeft: boolean;
  teamId: TeamId | null;
}

export interface GameSnapshot<Move> {
  step: 'round' | 'reveal' | 'leaderboard' | 'finished';
  moves: [string, Move][];
  results: { playerId: string; move?: Move }[];
  endsAt: number;
  roundMs: number;
  dueAt: number;
  scores: [string, number][];
  starters: string[];
  scored: GamePlayer[];
  teams: { id: TeamId; score: number; gained: number }[] | null;
}

// Shared by every game: timed rounds, one scoring move per player, reveal and standings.
export abstract class BaseGame<Move extends { points: number }> {
  protected step: 'round' | 'reveal' | 'leaderboard' | 'finished' = 'round';
  protected moves = new Map<string, Move>();
  protected results: { playerId: string; move?: Move }[] = [];
  private endsAt = 0;
  private roundMs = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];
  // When the last timer set goes off.
  private dueAt = 0;
  private scores = new Map<string, number>();
  private starters = new Set<string>();
  private scored: GamePlayer[] = [];
  protected teams: { id: TeamId; score: number; gained: number }[] | null;

  constructor(
    private readonly getPlayers: () => GamePlayer[],
    private readonly onTimer: () => void,
  ) {
    const hasTeams = getPlayers().some((p) => p.teamId !== null);
    this.teams = hasTeams ? TEAMS.map(({ id }) => ({ id, score: 0, gained: 0 })) : null;
  }

  abstract toState(): GameState;
  abstract ownMove(playerId: string): OwnMove | null;
  abstract next(): boolean;
  abstract itemAt(index: number): string | null;
  protected abstract readonly revealMs: number;
  protected abstract afterReveal(): void;

  isOnLeaderboard() {
    return this.step === 'leaderboard';
  }

  isFinished() {
    return this.step === 'finished';
  }

  dispose() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  skipTimer(): boolean {
    if (this.step !== 'round') return false;
    this.dispose();
    this.step = 'reveal';
    this.scoreRound(this.getPlayers());
    this.schedule(this.revealMs, () => this.afterReveal());
    return true;
  }

  revealIfComplete() {
    const present = this.getPlayers().filter((p) => p.present);
    if (present.length > 0 && present.every((p) => this.isDone(p.id))) this.skipTimer();
  }

  protected baseSnapshot(): GameSnapshot<Move> {
    const { step, results, endsAt, roundMs, dueAt, scored, teams } = this;
    return { step, results, endsAt, roundMs, dueAt, scored, teams, moves: [...this.moves], scores: [...this.scores], starters: [...this.starters] };
  }

  // Goes on from a snapshot, with the time that was left. `shiftMs` is how long the game stood still.
  protected resumeFrom(saved: GameSnapshot<Move>, shiftMs: number) {
    this.step = saved.step;
    this.moves = new Map(saved.moves);
    this.results = saved.results;
    this.endsAt = saved.endsAt + shiftMs;
    this.roundMs = saved.roundMs;
    this.scores = new Map(saved.scores);
    this.starters = new Set(saved.starters);
    this.scored = saved.scored;
    this.teams = saved.teams;
    const left = Math.max(0, saved.dueAt + shiftMs - Date.now());
    if (this.step === 'round') this.schedule(left, () => this.skipTimer());
    if (this.step === 'reveal') this.schedule(left, () => this.afterReveal());
  }

  protected isDone(playerId: string) {
    return this.moves.has(playerId);
  }

  protected startRound(ms: number, action: () => void = () => this.skipTimer()) {
    this.step = 'round';
    this.moves.clear();
    this.starters = new Set(this.getPlayers().map((p) => p.id));
    this.teams?.forEach((team) => (team.gained = 0));
    this.restartTimer(ms, action);
  }

  // Starts the countdown again: `action` runs when it is over.
  protected restartTimer(ms: number, action: () => void = () => this.skipTimer()) {
    this.dispose();
    this.roundMs = ms;
    this.endsAt = Date.now() + ms;
    this.schedule(ms, action);
  }

  protected finish() {
    this.dispose();
    this.step = 'finished';
  }

  protected schedule(ms: number, action: () => void) {
    this.dueAt = Date.now() + ms;
    this.timers.push(
      setTimeout(() => {
        action();
        this.onTimer();
      }, ms),
    );
  }

  protected speedPoints(penalty = 0): number {
    const timeLeft = Math.max(0, this.endsAt - Date.now()) / this.roundMs;
    return BASE_POINTS - penalty + Math.round(SPEED_BONUS * timeLeft);
  }

  protected timing() {
    return { endsAt: this.endsAt, durationMs: this.roundMs, serverNow: Date.now() };
  }

  // Once a round is scored, whoever comes or goes does not change them until the next one.
  protected standings(): Standing[] {
    const players = this.step === 'round' ? this.getPlayers() : this.scored;
    return ranked(
      players.map(({ id, nickname }) => ({ playerId: id, nickname, score: this.scoreOf(id) })),
      byScore,
    );
  }

  protected teamStandings(): TeamStanding[] | null {
    return this.teams && ranked(this.teams.map(({ id, score, gained }) => ({ teamId: id, score, gained })), byScore);
  }

  // Whoever competes for points: a team, or a player in solo mode.
  protected sideOf(playerId: string): string {
    return this.getPlayers().find((p) => p.id === playerId)?.teamId ?? playerId;
  }

  // The average of the members. Whoever is offline, or came in mid-round, counts only if they made a move.
  protected teamPoints(members: GamePlayer[]) {
    const counted = members.filter(({ id, present }) => this.moves.has(id) || (present && this.starters.has(id)));
    const total = counted.reduce((sum, { id }) => sum + (this.moves.get(id)?.points ?? 0), 0);
    return counted.length > 0 ? Math.round(total / counted.length) : 0;
  }

  private scoreRound(players: GamePlayer[]) {
    this.scored = players;
    const active = players.filter(({ id, hasLeft }) => !hasLeft || this.moves.has(id));
    this.results = active.map(({ id }) => ({ playerId: id, move: this.moves.get(id) }));
    for (const { playerId, move } of this.results) {
      this.scores.set(playerId, this.scoreOf(playerId) + (move?.points ?? 0));
    }
    for (const team of this.teams ?? []) {
      team.gained = this.teamPoints(players.filter((p) => p.teamId === team.id));
      team.score += team.gained;
    }
  }

  private scoreOf(playerId: string) {
    return this.scores.get(playerId) ?? 0;
  }
}
