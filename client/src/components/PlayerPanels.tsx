import type { Standing } from '@telequiz/shared';
import { points } from '../points';
import { playerLeave, useMyTeam, useScoreboard, useStore } from '../store';
import { TEAM_COLORS, teamOf } from '../teams';
import { Button } from './Button';
import { StatusDot } from './StatusDot';

export function PlayerBar({ me, seconds, message }: { me: Standing; seconds?: number; message?: string }) {
  const online = useStore((s) => s.online);
  const team = useMyTeam();

  return (
    <header className="flex min-h-[2.5rem] shrink-0 items-center gap-3 font-display text-xl short:min-h-[2rem]">
      <StatusDot online={online} />
      <span className="min-w-0 flex-1 truncate">{online ? me.nickname : 'Riconnessione…'}</span>
      {message && (
        <span aria-hidden className="hidden shrink-0 whitespace-nowrap text-gold short:block">
          {message}
        </span>
      )}
      {team ? (
        <span data-team={team.teamId} className={`whitespace-nowrap rounded-xl border-[3px] border-ink px-2 leading-tight ${TEAM_COLORS[team.teamId]}`}>
          {teamOf(team.teamId).shortName} {team.score}
        </span>
      ) : (
        <span className="pop-text whitespace-nowrap text-gold">{me.score} pt</span>
      )}
      {seconds !== undefined && (
        <span
          role="timer"
          aria-label="Secondi rimasti"
          className={`w-[2em] rounded-xl border-[3px] border-ink text-center text-2xl leading-tight ${
            seconds <= 5 ? 'bg-red text-white' : 'bg-white text-ink'
          }`}
        >
          {seconds}
        </span>
      )}
    </header>
  );
}

interface PanelProps {
  color: string;
  title: string;
  text: string;
  note?: string;
  // Smaller, below everything else.
  detail?: string | null;
  big?: boolean;
}

export function Panel({ color, title, text, note, detail, big }: PanelProps) {
  return (
    <section role="status" className={`flex min-w-0 flex-1 pop animate-pop flex-col justify-center rounded-3xl px-5 py-6 text-center tight:py-3 short:py-3 ${color}`}>
      <h1 className="font-display text-4xl leading-tight">{title}</h1>
      <p className={`mt-2 break-words leading-tight ${big ? 'font-display text-5xl' : 'text-xl font-bold'}`}>{text}</p>
      {note && <p className="mt-2 text-lg font-bold">{note}</p>}
      {detail && <p className="mt-3 text-lg leading-snug tight:mt-1 tight:text-base tight:leading-tight short:mt-1 short:text-base short:leading-tight">{detail}</p>}
    </section>
  );
}

// The standings stay as they are until the next round, so a new player has to wait for it.
export function Newcomer() {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col">
      <Panel color="bg-cream text-ink" title="Ci sei!" text="Guarda la TV: entri in gioco tra poco." />
    </div>
  );
}

interface ScoreCardProps {
  me: Standing;
  players: number;
  isFinished: boolean;
}

const OUTCOMES = {
  ahead: ['In testa', 'Avete vinto!'],
  tied: ['In parità', 'Pareggio!'],
  behind: ['Secondi', 'Secondo posto'],
};

export function ScoreCard({ me, players, isFinished }: ScoreCardProps) {
  const team = useMyTeam();
  const isTied = useScoreboard()?.teams?.every((t) => t.rank === 1) ?? false;
  const isTournament = useStore((s) => s.room?.tournament && !s.room.game);

  if (team) {
    const [current, final] = OUTCOMES[isTied ? 'tied' : team.rank === 1 ? 'ahead' : 'behind'];
    return (
      <section className={`flex min-w-0 flex-1 flex-col pop justify-center rounded-3xl px-5 py-6 text-center tight:py-3 short:py-2 ${TEAM_COLORS[team.teamId]}`}>
        <p className="text-lg font-bold short:hidden">{teamOf(team.teamId).name}</p>
        <p className={`font-display leading-none ${isFinished ? 'text-6xl tight:text-5xl short:text-4xl' : 'text-5xl short:text-4xl'}`}>{isFinished ? final : current}</p>
        <p className="mt-3 font-display text-3xl short:mt-1">{points(team.score)}</p>
        <p className="text-lg font-bold">
          {isFinished && me.rank === 1 && me.score > 0 ? `MVP ${isTournament ? 'del torneo' : 'della partita'} con ${points(me.score)}!` : `I tuoi punti: ${me.score}`}
        </p>
      </section>
    );
  }

  return (
    <section className="flex min-w-0 flex-1 flex-col pop justify-center rounded-3xl bg-cream px-5 py-6 text-center text-ink tight:py-3 short:py-2">
      <p className="text-lg text-plum">{isFinished ? 'Posizione finale' : 'Sei in posizione'}</p>
      <p className={`font-display leading-none ${isFinished ? 'text-8xl tight:text-7xl short:text-5xl' : 'text-6xl'}`}>
        {me.rank}° <span className="text-2xl text-plum">su {players}</span>
      </p>
      <p className="mt-3 font-display text-3xl short:mt-1">{points(me.score)}</p>
    </section>
  );
}

export function FinishedActions() {
  const online = useStore((s) => s.online);

  return (
    <div className="flex shrink-0 flex-col items-center gap-4 text-center short:flex-row short:justify-between">
      <p className="text-xl font-bold short:text-base">In attesa dell’host per la prossima partita…</p>
      <Button variant="secondary" size="sm" className="w-full max-w-md short:w-auto short:whitespace-nowrap" disabled={!online} onClick={playerLeave}>
        Esci dalla stanza
      </Button>
    </div>
  );
}
