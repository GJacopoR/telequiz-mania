import type { QuestionStep, QuizState, RevealStep, Standing } from '@telequiz/shared';
import { Button } from '../components/Button';
import { OPTIONS, OptionBadge } from '../components/options';
import { StatusDot } from '../components/StatusDot';
import { TimerBar, useSecondsLeft } from '../components/Timer';
import { playerAnswer, playerLeave, useStore } from '../store';

export function PlayQuiz({ quiz }: { quiz: QuizState }) {
  const playerId = useStore((s) => s.playerId);
  const me = quiz.standings.find((s) => s.playerId === playerId);
  if (!me) return null;

  if (quiz.step === 'question') return <AnswerPad key={quiz.endsAt} quiz={quiz} me={me} />;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 short:gap-2">
      <PlayerBar me={me} />
      <div className="flex flex-1 flex-col min-h-0 items-stretch justify-center gap-4 wide:flex-row">
        {quiz.step === 'reveal' && <Feedback quiz={quiz} me={me} />}
        <ScoreCard quiz={quiz} me={me} />
      </div>
      {quiz.step === 'finished' && <FinishedActions />}
    </div>
  );
}

function PlayerBar({ me, seconds, message }: { me: Standing; seconds?: number; message?: string }) {
  const online = useStore((s) => s.online);

  return (
    <header className="flex min-h-[2.5rem] shrink-0 items-center gap-3 font-display text-xl short:min-h-[2rem]">
      <StatusDot online={online} />
      <span className="min-w-0 flex-1 truncate">{online ? me.nickname : 'Riconnessione…'}</span>
      {message && (
        <span aria-hidden className="hidden shrink-0 whitespace-nowrap text-gold short:block">
          {message}
        </span>
      )}
      <span className="pop-text whitespace-nowrap text-gold">{me.score} pt</span>
      {seconds !== undefined && (
        <span
          role="timer"
          aria-label="Secondi rimasti"
          className={`w-[2em] rounded-xl border-[3px] border-ink text-center text-2xl leading-tight ${
            seconds <= 5 ? 'bg-red text-white' : 'bg-white text-ink'
          }`}
        >
          {seconds}
        </span>
      )}
    </header>
  );
}

function AnswerPad({ quiz, me }: { quiz: QuestionStep; me: Standing }) {
  const { question, index, endsAt, durationMs } = quiz;
  const choice = useStore((s) => s.own?.choice ?? null);
  const online = useStore((s) => s.online);
  const seconds = useSecondsLeft(endsAt);
  const isOpen = choice === null && seconds > 0;
  const message = choice !== null ? 'Risposta inviata — in attesa…' : isOpen ? 'Scegli la risposta' : 'Tempo scaduto';

  return (
    <div className="-mx-2 flex min-h-0 flex-1 flex-col gap-3 tight:gap-2 short:mx-0 short:gap-1.5">
      <PlayerBar me={me} seconds={seconds} message={message} />
      <TimerBar endsAt={endsAt} durationMs={durationMs} />
      <h1
        className={`shrink-0 animate-rise rounded-2xl border-[3px] border-ink bg-cream px-3 py-2 text-center font-extrabold leading-tight text-ink short:py-1 short:text-base short:leading-tight ${
          question.text.length > 50 ? 'text-lg tight:text-base tight:leading-tight' : 'text-xl tight:text-lg tight:leading-tight'
        }`}
      >
        {question.text}
      </h1>
      <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-2 gap-3 pr-1 short:gap-2">
        {question.options.map((option, i) => (
          <button
            key={option}
            type="button"
            disabled={!isOpen || !online}
            aria-pressed={choice === i}
            onClick={() => playerAnswer(index, i)}
            className={`flex pop pop-press min-h-[5rem] min-w-0 tight:min-h-[4.5rem] flex-col items-center justify-center gap-1.5 rounded-3xl px-2 py-2 short:min-h-[3.5rem] short:flex-row short:gap-3 short:rounded-2xl short:px-3 short:py-0 ${OPTIONS[i].color} ${
              choice === i ? 'outline outline-4 outline-white' : isOpen ? '' : 'opacity-40'
            }`}
          >
            <OptionBadge index={i} className="text-5xl tight:text-3xl short:text-3xl" />
            <span
              className={`w-full min-w-0 break-words text-center text-lg font-extrabold leading-tight tight:text-base tight:leading-tight wide:text-xl short:text-left short:text-lg short:leading-tight ${
                /\S{14}/.test(option) ? 'hyphens-auto' : ''
              }`}
            >
              {option}
            </span>
          </button>
        ))}
      </div>
      <p role="status" className="text-center font-display text-xl short:sr-only">
        {message}
      </p>
    </div>
  );
}

function Feedback({ quiz, me }: { quiz: RevealStep; me: Standing }) {
  const result = quiz.results.find((r) => r.playerId === me.playerId);
  const { letter } = OPTIONS[quiz.correctIndex];
  const solution = `${letter}: ${quiz.question.options[quiz.correctIndex]}`;

  if (!result) return <Panel color="bg-cream text-ink" title="Ci sei!" text="Giochi dalla prossima domanda." />;
  if (result.points > 0) return <Panel color="bg-emerald text-white" title="Risposta esatta!" text={`+${result.points} pt`} big />;
  if (result.choice !== null) return <Panel color="bg-red text-white" title="Risposta errata" text={`Era ${solution}`} />;
  return <Panel color="bg-amber text-ink" title="Tempo scaduto" text={`Era ${solution}`} />;
}

function Panel({ color, title, text, big }: { color: string; title: string; text: string; big?: boolean }) {
  return (
    <section role="status" className={`flex min-w-0 flex-1 pop animate-pop flex-col justify-center rounded-3xl px-5 py-6 text-center tight:py-3 short:py-3 ${color}`}>
      <h1 className="font-display text-4xl leading-tight">{title}</h1>
      <p className={`mt-2 break-words leading-tight ${big ? 'font-display text-5xl' : 'text-xl font-bold'}`}>{text}</p>
    </section>
  );
}

function ScoreCard({ quiz, me }: { quiz: QuizState; me: Standing }) {
  const isFinished = quiz.step === 'finished';

  return (
    <section className="flex min-w-0 flex-1 flex-col pop justify-center rounded-3xl bg-cream px-5 py-6 text-center text-ink tight:py-3 short:py-2">
      <p className="text-lg text-plum">{isFinished ? 'Posizione finale' : 'Sei in posizione'}</p>
      <p className={`font-display leading-none ${isFinished ? 'text-8xl tight:text-7xl short:text-5xl' : 'text-6xl'}`}>
        {me.rank}° <span className="text-2xl text-plum">su {quiz.standings.length}</span>
      </p>
      <p className="mt-3 font-display text-3xl short:mt-1">{me.score} punti</p>
    </section>
  );
}

function FinishedActions() {
  const online = useStore((s) => s.online);

  return (
    <div className="flex shrink-0 flex-col items-center gap-4 text-center short:flex-row short:justify-between">
      <p className="text-xl font-bold short:text-base">In attesa dell’host per la prossima partita…</p>
      <Button variant="secondary" size="sm" className="w-full max-w-md short:w-auto short:whitespace-nowrap" disabled={!online} onClick={playerLeave}>
        Esci dalla stanza
      </Button>
    </div>
  );
}
