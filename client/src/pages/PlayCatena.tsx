import { useRef, useState, type FormEvent } from 'react';
import { GUESS_MAX, type LinkRevealStep, type LinkStep, type Standing } from '@telequiz/shared';
import { Button } from '../components/Button';
import { LetterTiles } from '../components/LetterTiles';
import { Panel, PlayerBar } from '../components/PlayerPanels';
import { TimerBar, useSecondsLeft } from '../components/Timer';
import { playerGuess, useStore } from '../store';

export function GuessPad({ game, me }: { game: LinkStep; me: Standing }) {
  const { words, active, mask, endsAt, durationMs } = game;
  const word = useStore((s) => (s.own?.kind === 'catena' ? s.own.word : null));
  const seconds = useSecondsLeft(endsAt);

  // Everything stays at the top, where the on-screen keyboard cannot cover it.
  return (
    <div className="group -mx-2 flex w-auto flex-col gap-3 short:mx-0 short:gap-1.5">
      <div className="short:group-focus-within:hidden">
        <PlayerBar me={me} seconds={seconds} />
      </div>
      <TimerBar endsAt={endsAt} durationMs={durationMs} />
      <section className="flex animate-rise flex-col items-center gap-1.5 rounded-2xl border-[3px] border-ink bg-cream px-2 py-2 font-display text-2xl leading-tight text-ink short:flex-row short:gap-3 short:px-3 short:py-1 short:text-xl">
        <span data-word="before">{words[active - 1]}</span>
        <LetterTiles
          letters={word ? [...word.toUpperCase()] : mask}
          solved={word !== null}
          className="text-2xl short:min-w-0 short:flex-1 short:text-xl"
        />
        <span data-word="after">{words[active + 1]}</span>
      </section>
      {word ? (
        <p role="status" className="pop-text text-center font-display text-2xl short:text-xl">
          Indovinato! In attesa degli altri…
        </p>
      ) : (
        <GuessForm game={game} isOpen={seconds > 0} />
      )}
    </div>
  );
}

function GuessForm({ game, isOpen }: { game: LinkStep; isOpen: boolean }) {
  const online = useStore((s) => s.online);
  const [text, setText] = useState('');
  const [message, setMessage] = useState('Scrivi la parola nascosta');
  const isSending = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (isSending.current || !text.trim()) return;
    isSending.current = true;
    const error = await playerGuess(game.chain, game.active, text.trim());
    isSending.current = false;
    if (error) {
      setMessage(error);
      setText('');
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 short:gap-1">
      <div className="flex gap-2">
        <input
          aria-label="La tua parola"
          name="guess"
          className="h-14 min-w-0 flex-1 rounded-2xl border-[3px] border-ink bg-white px-4 font-display text-2xl text-ink short:h-12"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={GUESS_MAX}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="send"
        />
        {/* Keeps the focus in the input, so the keyboard stays open after each guess. */}
        <Button type="submit" size="sm" disabled={!online || !isOpen} onMouseDown={(e) => e.preventDefault()}>
          Invia
        </Button>
      </div>
      <p role="status" className="break-words text-center text-lg font-bold leading-tight short:text-base short:leading-tight">
        {isOpen ? message : 'Tempo scaduto'}
      </p>
    </form>
  );
}

export function CatenaFeedback({ game, me }: { game: LinkRevealStep; me: Standing }) {
  const result = game.results.find((r) => r.playerId === me.playerId);
  const word = game.words[game.active]!;

  if (!result) return <Panel color="bg-cream text-ink" title="Ci sei!" text="Giochi dalla prossima parola." />;
  if (result.points > 0) return <Panel color="bg-emerald text-white" title={`${word}!`} text={`+${result.points} pt`} big />;
  return <Panel color="bg-amber text-ink" title={`Era ${word}`} text={game.links.join(' · ')} />;
}
