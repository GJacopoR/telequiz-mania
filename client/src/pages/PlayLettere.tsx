import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  CONSONANTS,
  LETTERE_CALL_POINTS,
  LETTERE_TOP_PRIZE,
  wrongGuessPenalty,
  type BoardStep,
  type CallStep,
  type LettereOwn,
  type PhraseRevealStep,
  type Standing,
} from '@telequiz/shared';
import { Button } from '../components/Button';
import { GuessForm } from '../components/GuessForm';
import { PhraseBoard } from '../components/PhraseBoard';
import { Panel, PlayerBar } from '../components/PlayerPanels';
import { TimerBar, useSecondsLeft } from '../components/Timer';
import { raceNote } from '../race';
import { playerCall, playerStop, useMyTeam, useStore } from '../store';

const PAD = 'group -mx-2 flex w-auto flex-col gap-3 focus-within:gap-1.5 short:mx-0 short:grid short:grid-cols-2 short:items-start short:gap-x-3 short:gap-y-1.5';
const NOTE = 'text-center text-lg font-bold leading-tight short:text-base short:leading-tight';

const useOwn = () => useStore((s) => (s.own?.kind === 'lettere' ? s.own : null));
const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);
const times = (count: number) => (count === 1 ? 'una volta' : `${count} volte`);

function callNote({ letter, bonus }: LettereOwn, isRace: boolean) {
  if (bonus === 0) return `${letter} non c’è. Nessuna penalità!`;
  return `${letter} c’è ${times(bonus / LETTERE_CALL_POINTS)}: +${bonus} punti${isRace ? ', se indovini per primo' : ''}!`;
}

function BoardCard({ category, prize, board, isSolved = false }: { category: string; prize: number; board: string; isSolved?: boolean }) {
  return (
    <section aria-label="Frase" className="flex min-w-0 flex-col gap-2 group-focus-within:gap-1 short:gap-1.5">
      <p className="flex items-center justify-between gap-3 font-display text-lg leading-tight group-focus-within:text-base short:text-base short:leading-tight">
        <span className="min-w-0">{category}</span>
        <span className="whitespace-nowrap text-gold">{`Premio ${prize}`}</span>
      </p>
      <PhraseBoard board={board} isSolved={isSolved} className="text-[min(5vw,1.75rem)] short:text-[min(2.5vw,1.4rem)]" />
    </section>
  );
}

// Everyone calls a consonant, before the letters start to come.
export function CallPad({ game, me }: { game: CallStep; me: Standing }) {
  const own = useOwn();
  const online = useStore((s) => s.online);
  const seconds = useSecondsLeft(game.endsAt);
  const [tapped, setTapped] = useState<string | null>(null);
  const letter = own?.letter ?? tapped;

  async function call(next: string) {
    setTapped(next);
    if (!(await playerCall(game, next))) setTapped(null);
  }

  // The TV shows the board too: where there is no room for it, the letters come first.
  return (
    <div className="-mx-2 flex w-auto flex-col gap-3 tight:gap-2 short:mx-0 short:gap-1.5">
      <PlayerBar me={me} seconds={seconds} />
      <TimerBar endsAt={game.endsAt} durationMs={game.durationMs} />
      <div className="tight:hidden short:hidden">
        <BoardCard category={game.category} prize={LETTERE_TOP_PRIZE} board={game.board} />
      </div>
      <div className="flex min-w-0 flex-col gap-2 short:gap-0.5">
        <p className="hidden text-center font-display text-lg leading-tight tight:block short:block">{game.category}</p>
        <p role="status" className={`min-h-[2.5em] short:min-h-0 ${NOTE}`}>
          {own?.letter ? callNote(own, game.isRace) : `Chiama una consonante: +${LETTERE_CALL_POINTS} punti per ogni volta che c’è.`}
        </p>
      </div>
      <div role="group" aria-label="Consonanti" className="grid grid-cols-4 gap-2 short:grid-cols-8 short:gap-1.5">
        {CONSONANTS.map((consonant) => (
          <button
            key={consonant}
            type="button"
            aria-pressed={letter === consonant}
            disabled={!online || letter !== null || seconds === 0}
            onClick={() => call(consonant)}
            className={`pop pop-press min-h-[52px] rounded-2xl font-display text-3xl leading-none text-ink tight:min-h-[48px] tight:text-2xl tight:leading-none short:min-h-[48px] short:text-2xl short:leading-none ${
              letter === consonant ? 'bg-gold' : 'bg-cream disabled:bg-lilac disabled:text-plum'
            }`}
          >
            {consonant}
          </button>
        ))}
      </div>
    </div>
  );
}

export function BoardPad({ game, me }: { game: BoardStep; me: Standing }) {
  const own = useOwn();
  const seconds = useSecondsLeft(game.endsAt);
  const word = own?.word ?? null;

  // Everything stays at the top, where the on-screen keyboard cannot cover it. In landscape the board is on the left.
  return (
    <div className={PAD}>
      <div className="short:col-span-2 short:group-focus-within:hidden">
        <PlayerBar me={me} seconds={seconds} />
      </div>
      <div className="short:col-span-2">
        <TimerBar endsAt={game.endsAt} durationMs={game.durationMs} />
      </div>
      <BoardCard key={word ? 'solved' : 'open'} category={game.category} prize={game.prize} board={word ? word.toUpperCase() : game.board} isSolved={word !== null} />
      <div className="flex min-w-0 flex-col gap-3 group-focus-within:gap-2 short:gap-1.5">
        {word ? (
          <p role="status" className="pop-text text-center font-display text-2xl short:text-xl">
            Indovinato! In attesa degli altri…
          </p>
        ) : game.isRace ? (
          <StopPad game={game} me={me} own={own} seconds={seconds} />
        ) : (
          <GuessForm round={game} own={own} isOpen={seconds > 0} prompt="Che frase è?" label="La tua frase" />
        )}
      </div>
    </div>
  );
}

// In a race: first the board is stopped, and then the phrase is written.
function StopPad({ game, me, own, seconds }: { game: BoardStep; me: Standing; own: LettereOwn | null; seconds: number }) {
  const online = useStore((s) => s.online);
  const players = useStore((s) => s.room?.players);
  const team = useMyTeam();
  const pad = useRef<HTMLDivElement>(null);
  const [isAsking, setIsAsking] = useState(false);
  const isGranted = useRef(false);
  const { wrong, from } = game.mistakes.find((m) => m.sideId === (team?.teamId ?? me.playerId)) ?? { wrong: 0, from: 0 };
  const waits = from - game.lit;
  const stopper = players?.find((p) => p.id === game.stoppedBy);
  const isMine = game.stoppedBy === me.playerId;

  // The first news of the room after the reply already says who is writing.
  useEffect(() => {
    if (!isGranted.current || isMine) return;
    isGranted.current = false;
    setIsAsking(false);
  }, [game]);

  async function stop() {
    // On an iPhone the keyboard opens only for a field that gets the focus during the tap.
    flushSync(() => setIsAsking(true));
    pad.current?.querySelector('input')?.focus();
    isGranted.current = await playerStop(game);
    if (!isGranted.current) setIsAsking(false);
  }

  const note = stopper
    ? `Risponde ${stopper.nickname}${team && stopper.teamId === team.teamId ? ', per la tua squadra' : ''}…`
    : waits > game.left
      ? 'Per questa frase non puoi più rispondere.'
      : waits > 0
        ? `Errore: −${wrongGuessPenalty(wrong)} punti. Puoi riprovare tra ${waits === 1 ? 'una lettera' : `${waits} lettere`}.`
        : 'La sai? Ferma il tabellone, poi scrivila.';

  return (
    <div ref={pad} className="flex min-w-0 flex-col gap-3 short:gap-1.5">
      {isMine || isAsking ? (
        <GuessForm round={game} own={own} isOpen={isMine && seconds > 0} prompt="Scrivi la frase!" label="La tua frase" />
      ) : (
        <>
          <Button size="lg" className="w-full text-5xl short:min-h-[56px] short:text-3xl" disabled={!online || stopper !== undefined || waits > 0} onClick={stop}>
            Fermo!
          </Button>
          <p role="status" className={`min-h-[2.5em] ${NOTE}`}>
            {note}
          </p>
        </>
      )}
    </div>
  );
}

export function LettereFeedback({ game, me }: { game: PhraseRevealStep; me: Standing }) {
  const result = game.results.find((r) => r.playerId === me.playerId);
  const team = useMyTeam();

  if (!result) return <Panel color="bg-cream text-ink" title="Ci sei!" text="Giochi dalla prossima frase." />;
  const phrase = capitalize(game.phrase);
  const { points, bonus, letter, wrong, isSolved } = result;
  const fromLetter = bonus > 0 && `${letter}: +${bonus}`;
  if (game.isRace) {
    const gained = team ? team.gained : points;
    const note = raceNote(game, me, team);
    if (gained === 0) return <Panel color="bg-amber text-ink" title={`«${phrase}»`} text={note} />;
    return <Panel color="bg-emerald text-white" title={`${phrase}!`} text={`+${gained} pt`} note={note} big />;
  }
  const squad = team ? `Squadra: +${team.gained} pt` : undefined;
  if (!isSolved) {
    const text = fromLetter ? `+${bonus} pt per la ${letter}` : 'Non indovinata';
    return <Panel color="bg-amber text-ink" title={`«${phrase}»`} text={text} note={squad} />;
  }
  const errors = wrong > 0 && `${wrong} ${wrong === 1 ? 'errore' : 'errori'}: −${wrongGuessPenalty(wrong)}`;
  const how = [fromLetter, errors].filter(Boolean).join(' · ') || undefined;
  return <Panel color="bg-emerald text-white" title={`${phrase}!`} text={`+${points} pt`} note={squad ?? how} detail={team ? how : undefined} big />;
}
