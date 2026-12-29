import { useRef, useState, type FormEvent } from 'react';
import { GUESS_MAX, MAX_WRONG_GUESSES, wrongGuessPenalty, type GuessOwn } from '@telequiz/shared';
import { playerGuess, useMyTeam, useStore, type Round } from '../store';
import { Button } from './Button';

interface Props {
  round: Round;
  own: GuessOwn | null;
  isOpen: boolean;
  prompt: string;
  label?: string;
  // What else a wrong guess brought, if anything.
  extraEffect?: (own: GuessOwn) => string | false;
}

// The wrong guesses that cost points. In Il Filo Comune the first one of each player is free.
const chargedOf = (own: GuessOwn) => (own.kind === 'filo' ? own.charged : own.wrong);

function describeMiss(text: string, own: GuessOwn, extra: string | false) {
  const isFree = own.kind === 'filo' && own.myWrong === 1;
  const lost = isFree ? 0 : wrongGuessPenalty(chargedOf(own)) - wrongGuessPenalty(chargedOf(own) - 1);
  const effects = [isFree && 'il primo errore non costa punti', lost > 0 && `−${lost} punti`, extra].filter(Boolean);
  const left = MAX_WRONG_GUESSES - own.wrong;
  const warning = left > 3 ? '' : left === 1 ? ' Ultimo tentativo!' : ` Restano ${left} tentativi.`;
  return `“${text}” non è giusta${effects.length ? `: ${effects.join(', ')}` : ''}.${warning}`;
}

export function GuessForm({ round, own, isOpen, prompt, label = 'La tua parola', extraEffect }: Props) {
  const online = useStore((s) => s.online);
  // The word lives only here. A copy in the state would be written back over a letter that arrives together with news of the room.
  const field = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState(prompt);
  const isSending = useRef(false);
  // In a race teammates share their wrong guesses.
  const isRace = useStore((s) => s.room?.game?.isRace ?? false);
  const isShared = useMyTeam() !== null && isRace;
  const tried = own?.tried ?? [];
  const wrong = own?.wrong ?? 0;
  const penalty = own ? wrongGuessPenalty(chargedOf(own)) : 0;
  const isBlocked = own?.isBlocked ?? false;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const input = field.current!;
    const guess = input.value.trim();
    if (isSending.current || !guess) return;
    isSending.current = true;
    const reply = await playerGuess(round, guess);
    isSending.current = false;
    if (typeof reply === 'string') return setMessage(reply);
    if (reply.outcome === 'right') return;
    setMessage(
      reply.outcome === 'repeated'
        ? `“${guess}”: ${isShared ? 'l’avete' : 'l’hai'} già provata.`
        : describeMiss(guess, reply.own, extraEffect?.(reply.own) ?? false),
    );
    input.value = '';
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 short:gap-1">
      <div className="flex gap-2">
        <input
          ref={field}
          aria-label={label}
          name="guess"
          className="h-14 min-w-0 flex-1 rounded-2xl border-[3px] border-ink bg-white px-4 font-display text-2xl text-ink disabled:bg-lilac short:h-12"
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
            {`Errori ${wrong}/${MAX_WRONG_GUESSES}${penalty > 0 ? ` · −${penalty}` : ''}`}
          </p>
        )}
      </div>
      {isShared && tried.length > 0 && (
        <p className="line-clamp-3 break-words text-lg leading-tight short:line-clamp-1 short:text-base short:leading-tight">
          <span className="font-bold">Già provate:</span> {[...tried].reverse().join(', ')}
        </p>
      )}
    </form>
  );
}
