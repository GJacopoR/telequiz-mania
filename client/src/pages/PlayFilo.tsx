import { wrongGuessPenalty, type ClueStep, type Standing, type TeamStanding, type ThreadRevealStep } from '@telequiz/shared';
import { GuessForm } from '../components/GuessForm';
import { Panel, PlayerBar } from '../components/PlayerPanels';
import { TimerBar, useSecondsLeft } from '../components/Timer';
import { WordSlots } from '../components/WordSlots';
import { useMyTeam, useStore } from '../store';
import { teamOf } from '../teams';

export function FiloPad({ game, me }: { game: ClueStep; me: Standing }) {
  const own = useStore((s) => (s.own?.kind === 'filo' ? s.own : null));
  const seconds = useSecondsLeft(game.endsAt);
  const word = own?.word ?? null;

  // Everything stays at the top, where the on-screen keyboard cannot cover it.
  return (
    <div className="group -mx-2 flex w-auto flex-col gap-3 short:mx-0 short:gap-1.5">
      <div className="short:group-focus-within:hidden">
        <PlayerBar me={me} seconds={seconds} />
      </div>
      <TimerBar endsAt={game.endsAt} durationMs={game.durationMs} />
      <section className="flex animate-rise flex-col items-center gap-2 rounded-2xl border-[3px] border-ink bg-cream px-2 py-2 text-ink tight:gap-1 tight:py-1 short:flex-row short:gap-3 short:px-3 short:py-1">
        <ul aria-label="Indizi" className="flex flex-wrap justify-center gap-1.5 tight:gap-1 short:min-w-0 short:flex-1 short:justify-start short:gap-1">
          {game.clues.map((clue) => (
            <li key={clue} data-clue className="animate-pop rounded-xl border-2 border-ink bg-white px-2 font-display text-xl leading-tight tight:px-1.5 tight:text-base short:rounded-lg short:px-1.5 short:text-base short:leading-tight short:group-focus-within:text-sm">
              {clue}
            </li>
          ))}
        </ul>
        <WordSlots
          key={word ? 'solved' : 'open'}
          length={game.length}
          letter={game.letter}
          word={word}
          className="max-w-[20rem] text-2xl tight:text-xl short:max-w-[14rem] short:text-base"
        />
      </section>
      {word ? (
        <p role="status" className="pop-text text-center font-display text-2xl short:text-xl">
          Indovinato! In attesa degli altri…
        </p>
      ) : (
        <GuessForm index={game.index} own={own} isOpen={seconds > 0 || game.clues.length < 5} prompt="Che parola lega gli indizi?" />
      )}
    </div>
  );
}

export function FiloFeedback({ game, me }: { game: ThreadRevealStep; me: Standing }) {
  const result = game.results.find((r) => r.playerId === me.playerId);
  const team = useMyTeam();
  const clues = game.clues.slice(0, 3).map((c) => c.word).join(', ');

  if (!result) return <Panel color="bg-cream text-ink" title="Ci sei!" text="Giochi dalla prossima parola." />;
  if (team) return <TeamFeedback game={game} me={me} team={team} />;
  if (result.points === 0) return <Panel color="bg-amber text-ink" title={`Era ${game.word}`} text={`${clues}…`} />;
  const errors = result.wrong === 0 ? '' : ` · ${result.wrong} ${result.wrong === 1 ? 'errore' : 'errori'}: −${wrongGuessPenalty(result.wrong)}`;
  const shown = result.shown === 1 ? 'con 1 indizio' : `con ${result.shown} indizi`;
  return <Panel color="bg-emerald text-white" title={`${game.word}!`} text={`+${result.points} pt`} note={`${shown}${errors}`} big />;
}

function TeamFeedback({ game, me, team }: { game: ThreadRevealStep; me: Standing; team: TeamStanding }) {
  const solverId = game.results.find((r) => r.points > 0)?.playerId;
  const solver = game.standings.find((s) => s.playerId === solverId);
  const winner = game.teams?.find((t) => t.gained > 0);

  if (team.gained > 0) {
    const author = solverId === me.playerId ? 'L’hai indovinata tu!' : solver && `L’ha indovinata ${solver.nickname}!`;
    return <Panel color="bg-emerald text-white" title={`${game.word}!`} text={`+${team.gained} pt`} note={author} big />;
  }
  return (
    <Panel
      color="bg-amber text-ink"
      title={`Era ${game.word}`}
      text={`${game.clues.slice(0, 3).map((c) => c.word).join(', ')}…`}
      note={winner ? `Punto alla ${teamOf(winner.teamId).name}` : 'Nessuna squadra ha indovinato'}
    />
  );
}
