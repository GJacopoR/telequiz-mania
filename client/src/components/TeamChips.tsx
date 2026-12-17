import type { ReactNode } from 'react';
import { TEAMS, type TeamId } from '@telequiz/shared';
import { TEAM_COLORS } from '../teams';

export function TeamChips({ children }: { children: (teamId: TeamId) => ReactNode }) {
  return (
    <span className="flex items-center gap-2 [text-shadow:none]">
      {TEAMS.map(({ id, shortName }) => (
        <span
          key={id}
          data-team={id}
          className={`whitespace-nowrap rounded-xl border-[3px] border-ink px-2 text-2xl leading-tight short:text-xl ${TEAM_COLORS[id]}`}
        >
          <span className="slim:sr-only">{shortName}</span> {children(id)}
        </span>
      ))}
    </span>
  );
}
