import { useEffect } from 'react';
import { GAMES, MATCH_UNITS, canStart, type RoomState, type TournamentState } from '@telequiz/shared';
import { Leaderboard, Podium } from '../components/Standings';
import { SPEECH_DELAY, STANDINGS_DELAY, tournamentLine } from '../presenter';
import { playChain, playFanfare } from '../sound';
import { useSpeech } from '../speech';

const gamesPlayed = (played: number, total: number) =>
  played === 0 ? `Si parte: ${total} giochi` : `Dopo ${played} ${played === 1 ? 'gioco' : 'giochi'} di ${total}`;

// Between two games, and at the end.
export function HostTournament({ room, tournament }: { room: RoomState; tournament: TournamentState }) {
  const { lineup, played, step } = tournament;
  const next = lineup[played];

  useEffect(() => {
    if (step === 'finished') playFanfare();
    else playChain();
  }, [step]);
  useSpeech(step, () => tournamentLine(tournament, room.isAuto), step === 'finished' ? SPEECH_DELAY.finished : STANDINGS_DELAY);

  if (!next) return <Podium board={tournament} title="Podio del torneo" replayLabel="Nuovo torneo" />;
  return (
    <Leaderboard
      board={tournament}
      title="Classifica del torneo"
      progress={gamesPlayed(played, lineup.length)}
      nextLabel={played === 0 ? 'Primo gioco' : 'Prossimo gioco'}
      isReady={canStart(room.mode, room.players)}
      note={`Adesso: ${GAMES.find((g) => g.id === next.gameId)!.title}, ${next.length} ${MATCH_UNITS[next.gameId]}`}
    />
  );
}
