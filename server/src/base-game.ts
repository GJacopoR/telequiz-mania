import { TEAMS, type GameState, type OwnMove, type Standing, type TeamId, type TeamStanding } from '@telequiz/shared';
import { randomInt } from './random';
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

// Shared by every game: timed rounds, one scoring move per player, reveal and standings.
export abstract class BaseGame<Move extends { points: number }> {
  // Only digits, which can never spell a hidden word.
  readonly matchId = randomInt(2 ** 32);
  protected step: 'round' | 'reveal' | 'leaderboard' | 'finished' = 'round';
  protected moves = new Map<string, Move>();
  protected results: { playerId: string; move?: Move }[] = [];
  private endsAt = 0;
  private roundMs = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private scores = new Map<string, number>();
  private starters = new Set<string>();
  private scored: GamePlayer[] = [];
  protected readonly teams: { id: TeamId; score: number; gained: number }[] | null;

  constructor(
    private readonly getPlayers: () => GamePlayer[],
    private readonly onTimer: () => void,
    // Only the first right answer scores, and it ends the round.
    protected readonly isRace: boolean,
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
    if (this.everyonePresent((id) => this.isDone(id))) this.skipTimer();
  }

  protected everyonePresent(check: (playerId: string) => boolean) {
    const present = this.getPlayers().filter((p) => p.present);
    return present.length > 0 && present.every((p) => check(p.id));
  }

  // After a move: in a race the first right one ends the round, otherwise the last one of those present does.
  protected endIfOver(isRight: boolean) {
    if (isRight && this.isRace) this.skipTimer();
    else this.revealIfComplete();
  }

  protected isDone(playerId: string) {
    return this.moves.has(playerId);
  }

  // Without `ms` nothing ends the round by itself: only the players, or the host.
  protected startRound(ms: number | null, action: () => void = () => this.skipTimer()) {
    this.step = 'round';
    this.moves.clear();
    this.starters = new Set(this.getPlayers().map((p) => p.id));
    this.teams?.forEach((team) => (team.gained = 0));
    if (ms === null) this.dispose();
    else this.restartTimer(ms, action);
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

  // Whoever shares wrong guesses: a team that races against the other one. Otherwise everyone plays alone.
  protected sideOf(playerId: string): string {
    return (this.isRace && this.getPlayers().find((p) => p.id === playerId)?.teamId) || playerId;
  }

  // In a race, the points of the only member who can have scored.
  // Otherwise the average of the members. Whoever is offline, or came in mid-round, counts only if they made a move.
  private teamPoints(members: GamePlayer[]) {
    const counted = members.filter(({ id, present }) => this.moves.has(id) || (present && this.starters.has(id)));
    const total = counted.reduce((sum, { id }) => sum + (this.moves.get(id)?.points ?? 0), 0);
    if (this.isRace) return total;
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
