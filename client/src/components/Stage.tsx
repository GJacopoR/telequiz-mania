import { useEffect, type ReactNode } from 'react';
import type { Player, TeamId } from '@telequiz/shared';
import { playTick } from '../sound';
import { useStore } from '../store';
import { HostHeader } from './HostHeader';
import { TeamChips } from './TeamChips';
import { TimerBar, useSecondsLeft } from './Timer';

interface StageProps {
  title: ReactNode;
  actions: ReactNode;
  children: ReactNode;
}

// On short landscape screens the actions move from a footer to a side column.
export function Stage({ title, actions, children }: StageProps) {
  const autoNext = useStore((s) => s.room?.autoNext);

  return (
    <>
      <HostHeader>{title}</HostHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-3 sm:gap-4 short:flex-row short:gap-3">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 sm:gap-4 short:gap-2">
          {autoNext && <TimerBar endsAt={autoNext.endsAt} durationMs={autoNext.durationMs} />}
          {children}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-4 pb-1 pr-1 short:w-[9.5rem] short:flex-col short:flex-nowrap short:items-stretch">
          {actions}
        </div>
      </div>
    </>
  );
}

export const ACTION = 'short:px-2 short:text-xl';

interface CountdownProps {
  label: string;
  endsAt: number;
  doneIds: string[];
  players: Player[];
  // Replaces the count of who is done, in a team match.
  teamText?: (teamId: TeamId) => string;
}

export function Countdown({ label, endsAt, doneIds, players, teamText }: CountdownProps) {
  const seconds = useSecondsLeft(endsAt);
  const progress = (members: Player[]) => {
    const isDone = ({ id }: Player) => doneIds.includes(id);
    return `${members.filter(isDone).length}/${members.filter((p) => p.connected || isDone(p)).length}`;
  };

  useEffect(() => {
    if (seconds > 0 && seconds <= 5) playTick();
  }, [seconds]);

  return (
    <>
      {players.some((p) => p.teamId) ? (
        <TeamChips>{teamText ?? ((teamId) => progress(players.filter((p) => p.teamId === teamId)))}</TeamChips>
      ) : (
        <span className="whitespace-nowrap">
          {label}: <span className="text-gold">{progress(players)}</span>
        </span>
      )}
      <span
        role="timer"
        aria-label="Secondi rimasti"
        className={`w-[2em] rounded-xl border-[3px] border-ink text-center text-4xl ${
          seconds <= 5 ? 'bg-red text-white' : 'bg-white text-ink'
        }`}
      >
        {seconds}
      </span>
    </>
  );
}
