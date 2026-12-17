import { TEAMS, type TeamId } from '@telequiz/shared';

export const TEAM_COLORS: Record<TeamId, string> = { a: 'bg-fucsia text-white', b: 'bg-turchese text-ink' };

export const teamOf = (teamId: TeamId) => TEAMS.find((t) => t.id === teamId)!;

export const bestOf = <T extends { rank: number; score: number }>(standings: T[]) =>
  standings.filter((s) => s.rank === 1 && s.score > 0);
