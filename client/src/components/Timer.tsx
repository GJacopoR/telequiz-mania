import { useEffect, useState } from 'react';
import { useStore } from '../store';

const timeLeft = (endsAt: number) => Math.max(0, endsAt - Date.now() - useStore.getState().clockOffset);

export function useSecondsLeft(endsAt: number) {
  const [seconds, setSeconds] = useState(() => Math.ceil(timeLeft(endsAt) / 1000));

  useEffect(() => {
    const update = () => setSeconds(Math.ceil(timeLeft(endsAt) / 1000));
    update();
    const interval = setInterval(update, 200);
    return () => clearInterval(interval);
  }, [endsAt]);

  return seconds;
}

interface Props {
  endsAt: number;
  durationMs: number;
}

export function TimerBar(props: Props) {
  // Remounting after a reconnection realigns the animation with the server clock.
  const online = useStore((s) => s.online);
  return <Bar key={`${props.endsAt}-${online}`} {...props} />;
}

function Bar({ endsAt, durationMs }: Props) {
  const [delay] = useState(() => timeLeft(endsAt) - durationMs);

  return (
    <div aria-hidden className="h-4 w-full shrink-0 overflow-hidden rounded-full border-[3px] border-ink bg-white motion-reduce:invisible short:h-3">
      <div
        className="h-full origin-left animate-drain bg-gold"
        style={{ animationDuration: `${durationMs}ms`, animationDelay: `${delay}ms` }}
      />
    </div>
  );
}
