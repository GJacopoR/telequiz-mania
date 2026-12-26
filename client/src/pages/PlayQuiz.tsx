import type { QuestionStep, RevealStep, Standing } from '@telequiz/shared';
import { OPTIONS, OptionBadge } from '../components/options';
import { Panel, PlayerBar } from '../components/PlayerPanels';
import { NoTimeLimit, TimerBar, useSecondsLeft } from '../components/Timer';
import { raceNote, raceWinner } from '../race';
import { playerAnswer, useMyTeam, useStore } from '../store';

export function AnswerPad({ quiz, me }: { quiz: QuestionStep; me: Standing }) {
  const { question, index, isRace, isReading, endsAt, durationMs } = quiz;
  const choice = useStore((s) => (s.own?.kind === 'quiz' ? s.own.choice : null));
  const online = useStore((s) => s.online);
  const seconds = useSecondsLeft(endsAt ?? Infinity);
  const isOpen = choice === null && !isReading && seconds > 0;
  const invitation = isRace ? 'Vince il primo che indovina!' : 'Scegli la risposta';
  const message = choice !== null ? 'Risposta inviata — in attesa…' : isReading ? 'Telio sta leggendo…' : isOpen ? invitation : 'Tempo scaduto';

  return (
    <div className="-mx-2 flex min-h-0 flex-1 flex-col gap-3 tight:gap-2 short:mx-0 short:gap-1.5">
      <PlayerBar me={me} seconds={endsAt === null ? undefined : seconds} message={message} />
      {endsAt !== null && durationMs !== null ? <TimerBar endsAt={endsAt} durationMs={durationMs} /> : <NoTimeLimit>{isReading ? 'Ascolta: tra poco si risponde' : isRace ? 'Senza tempo, ma vince il primo' : 'Senza tempo: rispondi con calma'}</NoTimeLimit>}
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
              choice === i ? 'outline outline-4 outline-white' : isOpen ? '' : isReading ? 'opacity-75' : 'opacity-40'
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

export function QuizFeedback({ quiz, me }: { quiz: RevealStep; me: Standing }) {
  const result = quiz.results.find((r) => r.playerId === me.playerId);
  const { letter } = OPTIONS[quiz.correctIndex];
  const team = useMyTeam();
  const isLate = quiz.isRace && result?.choice === null && raceWinner(quiz) !== undefined;
  const note = team && !isLate ? `Squadra: +${team.gained} pt` : quiz.isRace ? raceNote(quiz, me, team) : undefined;
  const solution = `${letter}: ${quiz.question.options[quiz.correctIndex]}`;

  if (!result) return <Panel color="bg-cream text-ink" title="Ci sei!" text="Giochi dalla prossima domanda." />;
  if (result.points > 0) return <Panel color="bg-emerald text-white" title="Risposta esatta!" text={`+${result.points} pt`} note={note} detail={quiz.curiosita} big />;
  if (isLate && team && team.gained > 0) return <Panel color="bg-emerald text-white" title={solution} text={`+${team.gained} pt`} note={note} detail={quiz.curiosita} big />;
  if (isLate) return <Panel color="bg-amber text-ink" title="Troppo tardi!" text={`Era ${solution}`} note={note} detail={quiz.curiosita} />;
  if (result.choice !== null) return <Panel color="bg-red text-white" title="Risposta errata" text={`Era ${solution}`} note={note} detail={quiz.curiosita} />;
  return <Panel color="bg-amber text-ink" title={quiz.isTimed ? 'Tempo scaduto' : 'Nessuna risposta'} text={`Era ${solution}`} note={note} detail={quiz.curiosita} />;
}
