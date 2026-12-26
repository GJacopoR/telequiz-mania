import { useEffect, type ReactNode } from 'react';
import type { Player, TeamId } from '@telequiz/shared';
import { playTick } from '../sound';
import { flagItem, useStore } from '../store';
import { Button } from './Button';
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

// Reports the question or chain on screen as wrong. Pressing again takes the report back.
export function FlagButton({ index }: { index: number }) {
  const online = useStore((s) => s.online);
  const isFlagged = useStore((s) => s.room?.isFlagged ?? false);
  const label = isFlagged ? 'Segnalata come errata' : 'Segnala un errore';

  return (
    <Button
      variant="secondary"
      size="sm"
      aria-pressed={isFlagged}
      aria-label={label}
      title={label}
      disabled={!online}
      onClick={() => flagItem(index, !isFlagged)}
      className={`flex min-w-[48px] items-center justify-center gap-2 ${isFlagged ? 'bg-red text-white' : ''}`}
    >
      <svg aria-hidden viewBox="0 0 24 24" className="h-[max(1.5rem,20px)] w-[max(1.5rem,20px)] shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round">
        <path d="M5 21V4h11l-2 4 2 4H5" fill={isFlagged ? 'currentColor' : 'none'} />
      </svg>
      <span className="hidden wide:inline short:hidden">{isFlagged ? 'Segnalata' : 'Segnala'}</span>
    </Button>
  );
}

interface CountdownProps {
  label: string;
  // Null without a time limit: then only the count is shown.
  endsAt: number | null;
  doneIds: string[];
  players: Player[];
  // Replaces the count of who is done, in a team match.
  teamText?: (teamId: TeamId) => string;
  // Off while the countdown only leads to the next clue.
  ticks?: boolean;
  // Keeps the place of a timer about to start, so that nothing moves when it does.
  isTimerNext?: boolean;
}

const TIMER = 'w-[2em] rounded-xl border-[3px] border-ink text-center text-4xl';

export function Countdown({ label, endsAt, doneIds, players, teamText, ticks = true, isTimerNext = false }: CountdownProps) {
  const seconds = useSecondsLeft(endsAt ?? Infinity);
  const progress = (members: Player[]) => {
    const isDone = ({ id }: Player) => doneIds.includes(id);
    return `${members.filter(isDone).length}/${members.filter((p) => p.connected || isDone(p)).length}`;
  };

  useEffect(() => {
    if (ticks && seconds > 0 && seconds <= 5) playTick();
  }, [seconds]);

  return (
    <>
      {players.some((p) => p.teamId) ? (
        <TeamChips>{teamText ?? ((teamId) => progress(players.filter((p) => p.teamId === teamId)))}</TeamChips>
      ) : (
        <span className="whitespace-nowrap">
          <span className="slim:sr-only">{label}:</span> <span className="text-gold">{progress(players)}</span>
        </span>
      )}
      {endsAt !== null && (
        <span
          role="timer"
          aria-label="Secondi rimasti"
          className={`${TIMER} ${seconds <= 5 ? 'bg-red text-white' : 'bg-white text-ink'}`}
        >
          {seconds}
        </span>
      )}
      {isTimerNext && (
        <span aria-hidden className={`invisible ${TIMER}`}>
          0
        </span>
      )}
    </>
  );
}
