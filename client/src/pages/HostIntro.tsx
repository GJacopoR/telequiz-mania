import { useEffect, useMemo } from 'react';
import { GAMES, type GameMode, type Intro } from '@telequiz/shared';
import { Button } from '../components/Button';
import { ACTION, Stage } from '../components/Stage';
import { Telio } from '../components/Telio';
import { introLine, markRulesSpoken } from '../presenter';
import { speak, stopSpeaking, usePresenter } from '../speech';
import { endIntro, useStore } from '../store';

const SPEECH_DELAY = 600;
// A voice that has not started by then never will, and the game starts without it.
const START_TIMEOUT_MS = 4_000;

// Telio speaks before the game, whose timers have not started yet.
export function HostIntro({ intro, mode }: { intro: Intro; mode: GameMode }) {
  const online = useStore((s) => s.online);
  const text = useMemo(() => introLine(intro, mode), [intro.id]);
  const { title } = GAMES.find((g) => g.id === intro.gameId)!;
  const heading = intro.kind === 'opening' ? (intro.lineup ? 'Benvenuti al torneo!' : 'Benvenuti!') : intro.number ? `Gioco ${intro.number}: ${title}` : title;

  useEffect(() => {
    let hasStarted = false;
    speak(text, SPEECH_DELAY);
    const unsubscribe = usePresenter.subscribe(({ speaking }) => {
      if (speaking) hasStarted = true;
      else if (hasStarted) {
        if (intro.kind === 'rules') markRulesSpoken();
        endIntro(intro.id, false);
      }
    });
    const timer = setTimeout(() => hasStarted || endIntro(intro.id, false), SPEECH_DELAY + START_TIMEOUT_MS);
    return () => {
      unsubscribe();
      clearTimeout(timer);
      stopSpeaking();
    };
  }, [intro.id]);

  return (
    <Stage
      title={<h1 className="pop-text text-5xl short:text-4xl">{heading}</h1>}
      actions={
        <Button className={`ml-auto short:ml-0 short:mt-auto ${ACTION}`} disabled={!online} onClick={() => endIntro(intro.id, true)}>
          Salta
        </Button>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 wide:flex-row short:gap-3">
        <Telio mood="happy" className="h-28 w-auto shrink-0 wide:h-[20rem] short:h-[9rem]" />
        <p className="pop min-h-0 max-w-[60rem] animate-pop overflow-y-auto rounded-3xl bg-cream px-6 py-4 font-display text-3xl leading-snug text-ink short:px-4 short:py-2 short:text-xl">
          {text}
        </p>
      </div>
    </Stage>
  );
}
