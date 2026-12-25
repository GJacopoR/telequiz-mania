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

  // Everything stays at the top, where the on-screen keyboard cannot cover it: while typing, the clues get smaller too.
  // In landscape the clues are on the left, the word and the input on the right.
  return (
    <div className="group -mx-2 flex w-auto flex-col gap-3 focus-within:gap-1.5 short:mx-0 short:grid short:grid-cols-2 short:items-start short:gap-x-3 short:gap-y-1.5">
      <div className="short:col-span-2 short:group-focus-within:hidden">
        <PlayerBar me={me} seconds={seconds} />
      </div>
      <div className="short:col-span-2">
        <TimerBar endsAt={game.endsAt} durationMs={game.durationMs} />
      </div>
      <ClueList
        clues={game.clues}
        className="animate-rise rounded-2xl border-[3px] border-ink bg-cream px-3 py-2 text-xl leading-tight text-ink group-focus-within:py-0.5 group-focus-within:text-base group-focus-within:leading-tight tight:py-1 tight:text-base tight:leading-tight short:py-1 short:text-lg short:leading-tight short:group-focus-within:text-sm short:group-focus-within:leading-tight"
      />
      <div className="flex min-w-0 flex-col gap-3 group-focus-within:gap-2 short:gap-1.5">
        <WordSlots
          key={word ? 'solved' : 'open'}
          length={game.length}
          letter={game.letter}
          word={word}
          className="mx-auto max-w-[20rem] text-2xl group-focus-within:text-lg tight:text-lg short:max-w-[14rem] short:text-base"
        />
        {word ? (
          <p role="status" className="pop-text text-center font-display text-2xl short:text-xl">
            Indovinato! In attesa degli altri…
          </p>
        ) : (
          <GuessForm index={game.index} own={own} isOpen={seconds > 0 || game.clues.length < 5} prompt="Che parola lega gli indizi?" />
        )}
      </div>
    </div>
  );
}

// One clue per row, in the order they came. A long one goes on in a second line.
function ClueList({ clues, className }: { clues: string[]; className: string }) {
  return (
    <section aria-label="Indizi" className={`min-w-0 text-center font-display ${className}`}>
      <h2 className="font-sans text-sm font-extrabold leading-none text-plum">Indizi</h2>
      <ol>
        {clues.map((clue) => (
          <li key={clue} data-clue className="animate-pop hyphens-auto break-words">
            {clue}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function FiloFeedback({ game, me }: { game: ThreadRevealStep; me: Standing }) {
  const result = game.results.find((r) => r.playerId === me.playerId);
  const team = useMyTeam();

  if (!result) return <Panel color="bg-cream text-ink" title="Ci sei!" text="Giochi dalla prossima parola." />;
  if (team) return <TeamFeedback game={game} me={me} team={team} />;
  if (result.points === 0) return <Missed game={game} />;
  const penalty = wrongGuessPenalty(result.charged);
  const errors = result.wrong === 0 ? '' : ` · ${result.wrong} ${result.wrong === 1 ? 'errore' : 'errori'}${penalty > 0 ? `: −${penalty}` : ', senza penalità'}`;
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
  return <Missed game={game} note={winner ? `Punto alla ${teamOf(winner.teamId).name}` : 'Nessuna squadra ha indovinato'} />;
}

// The word that nobody found on this phone, with its clues.
function Missed({ game, note }: { game: ThreadRevealStep; note?: string }) {
  return (
    <section
      role="status"
      className="pop flex min-w-0 flex-1 animate-pop flex-col justify-center gap-2 rounded-3xl bg-amber px-5 py-4 text-center text-ink tight:py-3 short:grid short:grid-cols-2 short:items-center short:px-3 short:py-2"
    >
      <div className="min-w-0">
        <h1 className="break-words font-display text-4xl leading-tight short:text-2xl short:leading-tight">{`Era ${game.word}`}</h1>
        {note && <p className="text-lg font-bold leading-tight">{note}</p>}
      </div>
      <ClueList clues={game.clues.map((c) => c.word)} className="text-xl leading-tight tight:text-lg tight:leading-tight short:text-base short:leading-tight" />
    </section>
  );
}
