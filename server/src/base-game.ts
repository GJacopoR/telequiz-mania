import type { GameState, OwnMove, Standing } from '@telequiz/shared';

const BASE_POINTS = 1000;
const SPEED_BONUS = 500;

export interface GamePlayer {
  id: string;
  nickname: string;
  present: boolean;
}

// Tied entries share the same rank.
function ranked<T extends { score: number }>(entries: T[]) {
  return entries
    .map((entry) => ({ ...entry, rank: 1 + entries.filter((other) => other.score > entry.score).length }))
    .sort((a, b) => a.rank - b.rank);
}

// Shared by every game: timed rounds, one scoring move per player, reveal and standings.
export abstract class BaseGame<Move extends { points: number }> {
  protected step: 'round' | 'reveal' | 'leaderboard' | 'finished' = 'round';
  protected moves = new Map<string, Move>();
  protected results: { playerId: string; move?: Move }[] = [];
  private endsAt = 0;
  private roundMs = 0;
  private timers: NodeJS.Timeout[] = [];
  private scores = new Map<string, number>();

  constructor(
    private readonly getPlayers: () => GamePlayer[],
    private readonly onTimer: () => void,
  ) {}

  abstract toState(): GameState;
  abstract ownMove(playerId: string): OwnMove | null;
  abstract next(): boolean;
  protected abstract readonly revealMs: number;
  protected abstract afterReveal(): void;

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

  protected isDone(playerId: string) {
    return this.moves.has(playerId);
  }

  protected startRound(ms: number) {
    this.dispose();
    this.step = 'round';
    this.moves.clear();
    this.roundMs = ms;
    this.endsAt = Date.now() + ms;
    this.schedule(ms, () => this.skipTimer());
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

  protected standings(): Standing[] {
    return ranked(this.getPlayers().map(({ id, nickname }) => ({ playerId: id, nickname, score: this.scoreOf(id) })));
  }

  private scoreRound(players: GamePlayer[]) {
    this.results = players.map(({ id }) => ({ playerId: id, move: this.moves.get(id) }));
    for (const { playerId, move } of this.results) {
      this.scores.set(playerId, this.scoreOf(playerId) + (move?.points ?? 0));
    }
  }

  private scoreOf(playerId: string) {
    return this.scores.get(playerId) ?? 0;
  }
}
