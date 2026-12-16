import { useEffect, useRef, type ReactNode } from 'react';
import type { Player, QuestionStep, QuizState, RevealStep, Standing } from '@telequiz/shared';
import { Button } from '../components/Button';
import { Gigi } from '../components/Gigi';
import { HostHeader } from '../components/HostHeader';
import { OPTIONS, OptionBadge } from '../components/options';
import { TimerBar, useSecondsLeft } from '../components/Timer';
import { presenterLine } from '../presenter';
import { playFanfare, playQuestion, playReveal, playTick } from '../sound';
import { speak, stopSpeaking, usePresenter } from '../speech';
import { backToLobby, nextQuestion, playAgain, skipTimer, useStore } from '../store';

export function HostQuiz({ quiz, players }: { quiz: QuizState; players: Player[] }) {
  useStepSounds(quiz);
  usePresenterVoice(quiz);

  switch (quiz.step) {
    case 'question':
    case 'reveal':
      return <QuestionView key={quiz.index} quiz={quiz} players={players} />;
    case 'leaderboard':
      return <Leaderboard quiz={quiz} />;
    case 'finished':
      return <Podium quiz={quiz} />;
  }
}

function useStepSounds({ step, index }: QuizState) {
  const lastCue = useRef('');

  useEffect(() => {
    const cue = `${step}-${index}`;
    if (cue === lastCue.current) return;
    lastCue.current = cue;
    if (step === 'question') playQuestion();
    if (step === 'reveal') playReveal();
    if (step === 'finished') playFanfare();
  }, [step, index]);
}

// Lets each sound effect finish before the presenter talks.
const SPEECH_DELAY = { question: 650, reveal: 750, leaderboard: 250, finished: 2300 };

function usePresenterVoice(quiz: QuizState) {
  const { step, index } = quiz;

  useEffect(() => {
    speak(presenterLine(quiz), SPEECH_DELAY[step]);
    return stopSpeaking;
    // Speak once per step, not on every state update.
  }, [step, index]);
}

interface StageProps {
  title: ReactNode;
  actions: ReactNode;
  children: ReactNode;
}

// On short landscape screens the actions move from a footer to a side column.
function Stage({ title, actions, children }: StageProps) {
  return (
    <>
      <HostHeader>{title}</HostHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-3 sm:gap-4 short:flex-row short:gap-3">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 sm:gap-4 short:gap-2">{children}</div>
        <div className="flex shrink-0 flex-wrap items-center gap-4 pb-1 pr-1 short:w-[9.5rem] short:flex-col short:flex-nowrap short:items-stretch">
          {actions}
        </div>
      </div>
    </>
  );
}

const ACTION = 'short:px-2 short:text-xl';

function Countdown({ quiz, players }: { quiz: QuestionStep; players: Player[] }) {
  const { answeredIds, endsAt } = quiz;
  const seconds = useSecondsLeft(endsAt);
  const expected = players.filter((p) => p.connected || answeredIds.includes(p.id)).length;

  useEffect(() => {
    if (seconds > 0 && seconds <= 5) playTick();
  }, [seconds]);

  return (
    <>
      <span className="whitespace-nowrap">
        Risposte: <span className="text-gold">{`${answeredIds.length}/${expected}`}</span>
      </span>
      <span
        role="timer"
        aria-label="Secondi rimasti"
        className={`w-[2em] rounded-xl border-[3px] border-ink text-center text-4xl ${
          seconds <= 5 ? 'bg-red text-white' : 'bg-white text-ink'
        }`}
      >
        {seconds}
      </span>
    </>
  );
}

function QuestionView({ quiz, players }: { quiz: QuestionStep | RevealStep; players: Player[] }) {
  const online = useStore((s) => s.online);
  const hasPresenter = usePresenter((s) => s.enabled);
  const { index, total, question } = quiz;
  const reveal = quiz.step === 'reveal' ? quiz : null;
  const correctCount = reveal ? reveal.picks[reveal.correctIndex] : 0;
  const isLong = question.text.length > 50;

  return (
    <Stage
      title={
        <div className="pop-text flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-1 text-3xl short:flex-nowrap">
          <span className="whitespace-nowrap">
            Domanda <span className="text-gold">{`${index + 1}/${total}`}</span>
          </span>
          <span className="text-2xl short:hidden">{question.category}</span>
          <span className="ml-auto flex items-center gap-4">
            {quiz.step === 'question' ? (
              <Countdown quiz={quiz} players={players} />
            ) : (
              <span>{correctCount === 1 ? '1 risposta esatta' : `${correctCount} risposte esatte`}</span>
            )}
          </span>
        </div>
      }
      actions={
        // Skip and next sit at opposite ends so a double click cannot skip the next question.
        reveal ? (
          <Button className={`ml-auto short:ml-0 short:mt-auto ${ACTION}`} disabled={!online} onClick={nextQuestion}>
            {index === total - 1 ? 'Vai al podio' : 'Prossima domanda'}
          </Button>
        ) : (
          <Button variant="secondary" className={`short:my-auto ${ACTION}`} disabled={!online} onClick={skipTimer}>
            Salta il tempo
          </Button>
        )
      }
    >
      {quiz.step === 'question' ? (
        <TimerBar endsAt={quiz.endsAt} durationMs={quiz.durationMs} />
      ) : (
        <div className="h-4 shrink-0 short:h-3" />
      )}
      <div className="flex shrink-0 items-center gap-4 pr-1">
        {hasPresenter && <Gigi quiz={quiz} className="h-16 w-auto sm:h-24 wide:h-[9.5rem] short:h-[4.75rem]" />}
        <h1
          className={`pop relative flex-1 animate-rise rounded-3xl bg-cream px-4 py-2 text-center sm:px-5 sm:py-3 font-display leading-tight text-ink short:py-1.5 ${
            isLong ? 'text-xl sm:text-3xl wide:text-4xl short:text-2xl' : 'text-2xl sm:text-4xl wide:text-5xl short:text-3xl'
          } ${hasPresenter ? 'bubble-tail' : ''}`}
        >
          {question.text}
        </h1>
      </div>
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
                <span className="min-w-0 flex-1 break-words text-xl font-extrabold leading-tight sm:text-3xl wide:text-4xl short:text-2xl short:leading-none">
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

function Leaderboard({ quiz }: { quiz: QuizState }) {
  const online = useStore((s) => s.online);
  const hasPresenter = usePresenter((s) => s.enabled);

  return (
    <Stage
      title={
        <>
          <h1 className="pop-text text-5xl short:text-4xl">Classifica</h1>
          <p className="text-2xl">{`Domanda ${quiz.index + 1} di ${quiz.total}`}</p>
        </>
      }
      actions={
        <Button className={`ml-auto short:ml-0 short:mt-auto ${ACTION}`} disabled={!online} onClick={nextQuestion}>
          Prossima domanda
        </Button>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 wide:flex-row">
        {hasPresenter && <Gigi quiz={quiz} className="h-24 w-auto self-center wide:h-[20rem] wide:self-end short:h-[10rem]" />}
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          <StandingRows standings={quiz.standings} />
        </div>
      </div>
    </Stage>
  );
}

function StandingRows({ standings }: { standings: Standing[] }) {
  return (
    <ol className={`mx-auto max-w-[70rem] gap-x-5 pr-1 ${standings.length > 6 ? 'wide:columns-2' : 'wide:max-w-[45rem]'}`}>
      {standings.map(({ playerId, nickname, score, rank }, i) => (
        <li key={playerId} style={{ animationDelay: `${i * 70}ms` }} className="animate-slide break-inside-avoid pb-3 short:pb-2">
          <div
            className={`pop mr-1 flex items-center gap-3 rounded-2xl px-4 py-1.5 font-display text-3xl text-ink short:py-0.5 short:text-2xl ${
              rank === 1 && score > 0 ? 'bg-gold' : 'bg-cream'
            }`}
          >
            <span className="w-[1.6em]">{rank}°</span>
            <span className="min-w-0 flex-1 truncate">{nickname}</span>
            <span>{score}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

const PODIUM = [
  { place: 1, delay: 700 },
  { place: 0, delay: 1400 },
  { place: 2, delay: 0 },
];

// Tied players stand on the same step.
const STEPS = [
  { height: 'h-[80%]', color: 'bg-gold text-ink' },
  { height: 'h-[60%]', color: 'bg-blue text-white' },
  { height: 'h-[42%]', color: 'bg-red text-white' },
];

function Podium({ quiz }: { quiz: QuizState }) {
  const online = useStore((s) => s.online);
  const hasPresenter = usePresenter((s) => s.enabled);
  const others = quiz.standings.slice(3);

  return (
    <Stage
      title={<h1 className="pop-text text-5xl short:text-4xl">Podio finale</h1>}
      actions={
        <div className="flex w-full flex-wrap justify-center gap-4 short:my-auto short:flex-col">
          <Button variant="secondary" className={ACTION} disabled={!online} onClick={backToLobby}>
            Torna alla lobby
          </Button>
          <Button className={ACTION} disabled={!online} onClick={playAgain}>
            Gioca ancora
          </Button>
        </div>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-5 wide:flex-row short:gap-3">
        {hasPresenter && <Gigi quiz={quiz} className="h-24 w-auto self-center wide:h-[20rem] wide:self-end short:h-[11rem]" />}
        <ol className="mx-auto flex min-h-[12rem] w-full max-w-[55rem] flex-1 items-stretch gap-3 wide:min-h-0">
          {PODIUM.map(({ place, delay }) => {
            const standing = quiz.standings[place];
            return (
              <li key={place} className="flex min-w-0 flex-1 flex-col justify-end">
                {standing && (
                  <>
                    <p
                      style={{ animationDelay: `${delay + 500}ms` }}
                      className="pop-text shrink-0 animate-pop break-words pb-2 text-center font-display text-xl leading-tight sm:text-3xl short:pb-1 short:text-2xl"
                    >
                      {standing.nickname}
                    </p>
                    <div className={`overflow-hidden ${STEPS[standing.rank - 1].height}`}>
                      <div
                        style={{ animationDelay: `${delay}ms` }}
                        className={`flex h-full animate-podium flex-col items-center rounded-t-3xl border-[max(3px,0.13rem)] border-b-0 border-ink pt-2 font-display leading-tight ${STEPS[standing.rank - 1].color}`}
                      >
                        <span className="text-5xl wide:text-7xl short:text-4xl">{standing.rank}°</span>
                        <span className="text-2xl wide:text-4xl short:text-2xl">{standing.score}</span>
                      </div>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ol>
        {others.length > 0 && (
          <div className="max-h-[40%] min-h-0 overflow-y-auto wide:max-h-none wide:w-[20rem] short:w-[15rem]">
            <ol className="flex flex-col gap-2">
              {others.map(({ playerId, nickname, score, rank }) => (
                <li
                  key={playerId}
                  className="flex items-center gap-2 rounded-xl border-[3px] border-ink bg-cream px-3 py-1 font-display text-2xl text-ink short:py-0 short:text-xl"
                >
                  <span className="w-[1.8em] text-plum">{rank}°</span>
                  <span className="min-w-0 flex-1 truncate">{nickname}</span>
                  <span>{score}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </Stage>
  );
}
