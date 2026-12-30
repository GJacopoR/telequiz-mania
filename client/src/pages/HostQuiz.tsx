import type { Player, QuestionStep, QuizState, RevealStep } from '@telequiz/shared';
import { Button } from '../components/Button';
import { Telio } from '../components/Telio';
import { OPTIONS, OptionBadge } from '../components/options';
import { ACTION, Countdown, FlagButton, Stage } from '../components/Stage';
import { Leaderboard, Podium } from '../components/Standings';
import { TeamChips } from '../components/TeamChips';
import { NoTimeLimit, TimerBar } from '../components/Timer';
import { raceWinner } from '../race';
import { usePresenter } from '../speech';
import { endReading, nextStep, skipTimer, useStore } from '../store';

// On a low screen a long answer takes two lines, and gets smaller to stay in its box: sooner at the reveal, where the picks take some of the room.
function optionSize(option: string, reveal: RevealStep | null) {
  if (reveal?.curiosita) return 'wide:text-3xl short:text-lg';
  if (reveal) return `wide:text-4xl ${option.length > 13 ? 'short:text-lg' : 'short:text-2xl'}`;
  return `wide:text-4xl ${option.length > 20 ? 'short:text-xl' : 'short:text-2xl'}`;
}

export function HostQuiz({ quiz, players }: { quiz: QuizState; players: Player[] }) {
  switch (quiz.step) {
    case 'question':
    case 'reveal':
      return <QuestionView key={quiz.index} quiz={quiz} players={players} />;
    case 'leaderboard':
      return (
        <Leaderboard
          board={quiz}
          progress={`Domanda ${quiz.index + 1} di ${quiz.total}`}
          nextLabel="Prossima domanda"
        />
      );
    case 'finished':
      return <Podium board={quiz} />;
  }
}

function QuestionView({ quiz, players }: { quiz: QuestionStep | RevealStep; players: Player[] }) {
  const online = useStore((s) => s.online);
  const hasPresenter = usePresenter((s) => s.enabled);
  const { index, total, question } = quiz;
  const reveal = quiz.step === 'reveal' ? quiz : null;
  const isReading = quiz.step === 'question' && quiz.isReading;
  const correctCount = reveal ? reveal.picks[reveal.correctIndex] : 0;
  const winner = reveal?.isRace && raceWinner(reveal);
  const mood = !reveal ? 'neutral' : winner || correctCount * 2 >= reveal.results.length ? 'happy' : 'surprised';
  const isLong = question.text.length > 50;

  return (
    <Stage
      title={
        <div className="pop-text flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-1 text-3xl short:flex-nowrap">
          <span className="whitespace-nowrap">
            Domanda <span className="text-gold">{`${index + 1}/${total}`}</span>
          </span>
          <span className="text-2xl short:hidden">{question.category}</span>
          <span className="ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-2 short:flex-nowrap">
            {quiz.step === 'question' ? (
              <Countdown label="Risposte" endsAt={quiz.endsAt} doneIds={quiz.answeredIds} players={players} isTimerNext={isReading && quiz.isTimed} />
            ) : quiz.teams ? (
              <TeamChips>{(teamId) => `+${quiz.teams!.find((t) => t.teamId === teamId)!.gained}`}</TeamChips>
            ) : winner ? (
              <span>{`Primo: ${winner.nickname}`}</span>
            ) : (
              <span>{correctCount === 1 ? '1 risposta esatta' : `${correctCount} risposte esatte`}</span>
            )}
          </span>
        </div>
      }
      actions={
        // Skip and next sit at opposite ends so a double click cannot skip the next question.
        reveal ? (
          <>
            <FlagButton index={index} />
            <Button className={`ml-auto short:ml-0 short:mt-auto ${ACTION}`} disabled={!online} onClick={nextStep}>
              {index === total - 1 ? 'Vai al podio' : 'Prossima domanda'}
            </Button>
          </>
        ) : isReading ? (
          // Where no other step has a button: a double click must not skip the reading, nor close the question after it.
          <>
            <FlagButton index={index} />
            <Button variant="secondary" className={`mx-auto short:order-first short:mx-0 ${ACTION}`} disabled={!online} onClick={() => endReading(index)}>
              Salta lettura
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" className={`short:my-auto ${ACTION}`} disabled={!online} onClick={skipTimer}>
              {quiz.isTimed ? 'Salta il tempo' : 'Chiudi domanda'}
            </Button>
            <FlagButton index={index} />
          </>
        )
      }
    >
      {quiz.step === 'question' && quiz.endsAt !== null && quiz.durationMs !== null ? (
        <TimerBar endsAt={quiz.endsAt} durationMs={quiz.durationMs} />
      ) : quiz.step === 'question' ? (
        <NoTimeLimit>
          {isReading ? 'Telio sta leggendo: tra poco si risponde' : quiz.isRace ? 'Senza tempo: vince il primo che indovina' : 'Senza tempo: si va avanti quando avete risposto tutti'}
        </NoTimeLimit>
      ) : (
        <div className="h-4 shrink-0 short:h-3" />
      )}
      {/* On very low screens the curiosity takes the place of the question. */}
      <div className={`flex shrink-0 items-center gap-4 pr-1 ${reveal?.curiosita ? 'short:hidden' : ''}`}>
        {hasPresenter && <Telio mood={mood} className="h-16 w-auto sm:h-24 wide:h-[9.5rem] short:h-[4.75rem]" />}
        <h1
          className={`pop relative flex-1 animate-rise rounded-3xl bg-cream px-4 py-2 text-center sm:px-5 sm:py-3 font-display leading-tight text-ink short:py-1.5 ${
            isLong ? 'text-xl sm:text-3xl wide:text-4xl short:text-2xl' : 'text-2xl sm:text-4xl wide:text-5xl short:text-3xl'
          } ${hasPresenter ? 'bubble-tail' : ''}`}
        >
          {question.text}
        </h1>
      </div>
      {reveal?.curiosita && (
        <p
          data-curiosity
          className="pop shrink-0 animate-pop rounded-2xl bg-white px-4 py-1.5 text-center text-xl font-bold leading-tight text-ink sm:text-2xl wide:text-3xl short:py-0.5 short:text-lg short:leading-tight"
        >
          <span className="text-plum">Lo sapevi? </span>
          {reveal.curiosita}
        </p>
      )}
      <ol className="grid min-h-0 flex-1 auto-rows-fr grid-cols-1 gap-3 pb-1 pr-1 sm:gap-4 wide:grid-cols-2 short:gap-2">
        {question.options.map((option, i) => {
          const isCorrect = reveal?.correctIndex === i;
          return (
            <li key={option} style={{ animationDelay: `${150 + i * 90}ms` }} className="min-h-0 animate-rise">
              <div
                className={`pop flex h-full items-center gap-3 rounded-3xl px-4 py-2 transition-transform duration-300 wide:gap-5 wide:px-6 short:gap-3 short:rounded-2xl short:px-3 short:py-0 ${
                  reveal && !isCorrect ? 'scale-95 bg-lilac text-ink' : OPTIONS[i].color
                } ${isCorrect ? 'outline outline-[0.4rem] outline-white' : ''}`}
              >
                <OptionBadge index={i} className="text-4xl wide:text-6xl short:text-3xl" />
                <span
                  className={`min-w-0 flex-1 break-words text-xl font-extrabold leading-tight sm:text-3xl short:leading-none ${optionSize(option, reveal)}`}
                >
                  {option}
                </span>
                {reveal && (
                  <span className="flex shrink-0 animate-pop items-center gap-2 font-display text-3xl wide:text-5xl short:text-3xl">
                    {isCorrect && <CheckIcon />}
                    <span aria-label={`Scelte: ${reveal.picks[i]}`}>{reveal.picks[i]}</span>
                    <PersonIcon />
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </Stage>
  );
}

const CheckIcon = () => (
  <svg aria-label="Risposta esatta" viewBox="0 0 24 24" className="hidden h-8 w-8 sm:block wide:h-12 wide:w-12 short:h-8 short:w-8" fill="none" stroke="currentColor" strokeWidth="4">
    <path d="m4 13 5 5L20 6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const PersonIcon = () => (
  <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6 wide:h-8 wide:w-8" fill="currentColor">
    <circle cx="12" cy="7" r="5" />
    <path d="M2 23a10 9 0 0 1 20 0z" />
  </svg>
);
