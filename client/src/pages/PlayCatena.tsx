import { useRef, useState, type FormEvent } from 'react';
import {
  GUESS_MAX,
  MAX_WRONG_GUESSES,
  wrongGuessPenalty,
  type CatenaOwn,
  type Standing,
  type TeamStanding,
  type WordRevealStep,
  type WordStep,
} from '@telequiz/shared';
import { Button } from '../components/Button';
import { LetterTiles } from '../components/LetterTiles';
import { Panel, PlayerBar } from '../components/PlayerPanels';
import { TimerBar, useSecondsLeft } from '../components/Timer';
import { playerGuess, useMyTeam, useStore } from '../store';
import { teamOf } from '../teams';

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
        <GuessForm game={game} own={own} isOpen={seconds > 0} />
      )}
    </div>
  );
}

function describeMiss(text: string, own: CatenaOwn, lettersBefore: number) {
  const lost = wrongGuessPenalty(own.wrong) - wrongGuessPenalty(own.wrong - 1);
  const effects = [lost > 0 && `−${lost} punti`, own.prefix.length > lettersBefore && 'una lettera in più'].filter(Boolean);
  const left = MAX_WRONG_GUESSES - own.wrong;
  const warning = left > 3 ? '' : left === 1 ? ' Ultimo tentativo!' : ` Restano ${left} tentativi.`;
  return `“${text}” non è giusta${effects.length ? `: ${effects.join(', ')}` : ''}.${warning}`;
}

function GuessForm({ game, own, isOpen }: { game: WordStep; own: CatenaOwn | null; isOpen: boolean }) {
  const online = useStore((s) => s.online);
  const [text, setText] = useState('');
  const [message, setMessage] = useState('Che parola le unisce?');
  const isSending = useRef(false);
  const isTeamGame = useMyTeam() !== null;
  const tried = own?.tried ?? [];
  const wrong = own?.wrong ?? 0;
  const isBlocked = own?.isBlocked ?? false;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const guess = text.trim();
    if (isSending.current || !guess) return;
    isSending.current = true;
    const reply = await playerGuess(game.index, guess);
    isSending.current = false;
    if (typeof reply === 'string') return setMessage(reply);
    if (reply.outcome === 'right' || reply.own.kind !== 'catena') return;
    const lettersBefore = Math.max(own?.prefix.length ?? 0, game.prefix.length);
    setMessage(reply.outcome === 'repeated' ? `“${guess}”: ${isTeamGame ? 'l’avete' : 'l’hai'} già provata.` : describeMiss(guess, reply.own, lettersBefore));
    setText('');
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 short:gap-1">
      <div className="flex gap-2">
        <input
          aria-label="La tua parola"
          name="guess"
          className="h-14 min-w-0 flex-1 rounded-2xl border-[3px] border-ink bg-white px-4 font-display text-2xl text-ink disabled:bg-lilac short:h-12"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={isBlocked}
          maxLength={GUESS_MAX}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="send"
        />
        {/* Keeps the focus in the input, so the keyboard stays open after each guess. */}
        <Button type="submit" size="sm" disabled={!online || !isOpen || isBlocked} onMouseDown={(e) => e.preventDefault()}>
          Invia
        </Button>
      </div>
      <div className="flex items-start justify-between gap-3 text-lg font-bold leading-tight short:text-base short:leading-tight">
        <p role="status" className="min-w-0 flex-1 break-words">
          {isBlocked ? 'Tentativi finiti! Aspetta la soluzione.' : isOpen ? message : 'Tempo scaduto'}
        </p>
        {wrong > 0 && (
          <p className="shrink-0 rounded-xl border-[3px] border-ink bg-cream px-2 text-ink">
            {`Errori ${wrong}/${MAX_WRONG_GUESSES} · −${wrongGuessPenalty(wrong)}`}
          </p>
        )}
      </div>
      {isTeamGame && tried.length > 0 && (
        <p className="line-clamp-3 break-words text-lg leading-tight short:line-clamp-1 short:text-base short:leading-tight">
          <span className="font-bold">Già provate:</span> {[...tried].reverse().join(', ')}
        </p>
      )}
    </form>
  );
}

export function CatenaFeedback({ game, me }: { game: WordRevealStep; me: Standing }) {
  const result = game.results.find((r) => r.playerId === me.playerId);
  const [, word] = game.words;

  const team = useMyTeam();

  if (!result) return <Panel color="bg-cream text-ink" title="Ci sei!" text="Giochi dalla prossima parola." />;
  if (team) return <TeamFeedback game={game} me={me} team={team} word={word} />;
  if (result.points === 0) {
    return <Panel color="bg-amber text-ink" title={`Era ${word}`} text={game.links.map((l) => l.text).join(' · ')} />;
  }
  const errors = result.wrong === 0 ? 'Nessun errore!' : `${result.wrong} ${result.wrong === 1 ? 'errore' : 'errori'}: −${wrongGuessPenalty(result.wrong)}`;
  return <Panel color="bg-emerald text-white" title={`${word}!`} text={`+${result.points} pt`} note={errors} big />;
}

interface TeamFeedbackProps {
  game: WordRevealStep;
  me: Standing;
  team: TeamStanding;
  word: string;
}

function TeamFeedback({ game, me, team, word }: TeamFeedbackProps) {
  const solverId = game.results.find((r) => r.points > 0)?.playerId;
  const solver = game.standings.find((s) => s.playerId === solverId);
  const winner = game.teams?.find((t) => t.gained > 0);

  if (team.gained > 0) {
    const author = solverId === me.playerId ? 'L’hai indovinata tu!' : solver && `L’ha indovinata ${solver.nickname}!`;
    return <Panel color="bg-emerald text-white" title={`${word}!`} text={`+${team.gained} pt`} note={author} big />;
  }
  return (
    <Panel
      color="bg-amber text-ink"
      title={`Era ${word}`}
      text={game.links.map((l) => l.text).join(' · ')}
      note={winner ? `Punto alla ${teamOf(winner.teamId).name}` : 'Nessuna squadra ha indovinato'}
    />
  );
}
