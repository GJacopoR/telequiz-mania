import {
  wrongGuessPenalty,
  type Standing,
  type WordRevealStep,
  type WordStep,
} from '@telequiz/shared';
import { GuessForm } from '../components/GuessForm';
import { LetterTiles } from '../components/LetterTiles';
import { Panel, PlayerBar } from '../components/PlayerPanels';
import { TimerBar, useSecondsLeft } from '../components/Timer';
import { raceNote } from '../race';
import { useMyTeam, useStore } from '../store';

export function GuessPad({ game, me }: { game: WordStep; me: Standing }) {
  const own = useStore((s) => (s.own?.kind === 'catena' ? s.own : null));
  const seconds = useSecondsLeft(game.endsAt);
  const word = own?.word ?? null;
  const prefix = own && own.prefix.length > game.prefix.length ? own.prefix : game.prefix;

  // Everything stays at the top, where the on-screen keyboard cannot cover it.
  return (
    <div className="group -mx-2 flex w-auto flex-col gap-3 short:mx-0 short:gap-1.5">
      <div className="short:group-focus-within:hidden">
        <PlayerBar me={me} seconds={seconds} />
      </div>
      <TimerBar endsAt={game.endsAt} durationMs={game.durationMs} />
      <section className="flex animate-rise flex-col items-center gap-1.5 rounded-2xl border-[3px] border-ink bg-cream px-2 py-2 font-display text-2xl leading-tight text-ink short:flex-row short:gap-3 short:px-3 short:py-1 short:text-xl">
        <span data-word="before">{game.before}</span>
        <LetterTiles
          key={word ? 'solved' : 'open'}
          letters={word ? word.toUpperCase() : prefix}
          solved={word !== null}
          className="text-2xl short:min-w-0 short:flex-1 short:text-xl"
        />
        <span data-word="after">{game.after}</span>
      </section>
      {word ? (
        <p role="status" className="pop-text text-center font-display text-2xl short:text-xl">
          Indovinato! In attesa degli altri…
        </p>
      ) : (
        <GuessForm
          index={game.index}
          own={own}
          isOpen={seconds > 0}
          prompt="Che parola le unisce?"
          extraEffect={(next) => next.kind === 'catena' && next.prefix.length > prefix.length && 'una lettera in più'}
        />
      )}
    </div>
  );
}

export function CatenaFeedback({ game, me }: { game: WordRevealStep; me: Standing }) {
  const result = game.results.find((r) => r.playerId === me.playerId);
  const [, word] = game.words;

  const team = useMyTeam();

  if (!result) return <Panel color="bg-cream text-ink" title="Ci sei!" text="Giochi dalla prossima parola." />;
  const gained = game.isRace && team ? team.gained : result.points;
  const squad = game.isRace ? raceNote(game, me, team) : team ? `Squadra: +${team.gained} pt` : undefined;
  if (gained === 0) {
    return <Panel color="bg-amber text-ink" title={`Era ${word}`} text={game.links.map((l) => l.text).join(' · ')} note={squad} />;
  }
  const errors = result.wrong === 0 ? 'Nessun errore!' : `${result.wrong} ${result.wrong === 1 ? 'errore' : 'errori'}: −${wrongGuessPenalty(result.wrong)}`;
  return <Panel color="bg-emerald text-white" title={`${word}!`} text={`+${gained} pt`} note={squad ?? errors} detail={!game.isRace && team ? errors : undefined} big />;
}
