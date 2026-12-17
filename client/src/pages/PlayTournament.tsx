import type { TournamentState } from '@telequiz/shared';
import { FinishedActions, Newcomer, PlayerBar, ScoreCard } from '../components/PlayerPanels';
import { useMyTeam, useStore } from '../store';

export function PlayTournament({ tournament }: { tournament: TournamentState }) {
  const playerId = useStore((s) => s.playerId);
  const team = useMyTeam();
  const me = tournament.standings.find((s) => s.playerId === playerId);
  if (!me) return <Newcomer />;

  const { played, lineup, step } = tournament;
  const isFinished = step === 'finished';
  const { gained } = team ?? me;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 short:gap-2">
      <PlayerBar me={me} />
      <h1
        className={`pop-text text-center font-display text-4xl leading-tight text-gold tight:text-3xl short:text-2xl ${isFinished ? 'short:hidden' : ''}`}
      >
        {isFinished ? 'Torneo finito!' : 'Classifica del torneo'}
      </h1>
      <div className="flex min-h-0 flex-1 flex-col items-stretch justify-center gap-4">
        <ScoreCard me={me} players={tournament.standings.length} isFinished={isFinished} />
      </div>
      {isFinished ? (
        <FinishedActions />
      ) : (
        <p role="status" className="text-center text-xl font-bold leading-tight short:text-base">
          {played > 0 && `${team ? 'La squadra guadagna' : 'Guadagni'} ${gained} ${gained === 1 ? 'punto' : 'punti'}. `}
          {`Tra poco il gioco ${played + 1} di ${lineup.length}!`}
        </p>
      )}
    </div>
  );
}
