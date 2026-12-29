import type { PhraseRevealStep, RevealStep, Standing, TeamStanding, ThreadRevealStep, WordRevealStep } from '@telequiz/shared';
import { teamOf } from './teams';

type Reveal = RevealStep | WordRevealStep | ThreadRevealStep | PhraseRevealStep;

// Who was first with the right answer, if anyone was.
export function raceWinner({ results, standings }: Reveal): Standing | undefined {
  const id = results.find((r) => r.points > 0)?.playerId;
  return standings.find((s) => s.playerId === id);
}

export const raceTeam = ({ teams }: Reveal) => teams?.find((t) => t.gained > 0);

// What a phone says about who was first.
export function raceNote(game: Reveal, me: Standing, myTeam: TeamStanding | null) {
  const winner = raceWinner(game);
  const team = raceTeam(game);
  if (!winner) return myTeam ? 'Nessuna squadra ha indovinato' : 'Nessuno ha indovinato';
  if (winner.playerId === me.playerId) return 'L’hai indovinata tu!';
  if (team && team.teamId !== myTeam?.teamId) return `Punto alla ${teamOf(team.teamId).name}`;
  return `L’ha indovinata ${winner.nickname}!`;
}
