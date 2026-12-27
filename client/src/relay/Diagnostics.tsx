import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { entries } from './report';

// Only in the trial environment: a line at the bottom of the screen, to fill in the device sheet by reading it.
export function Diagnostics() {
  const [line, setLine] = useState('');
  useEffect(() => {
    // For the automatic tests.
    Object.assign(window, { telequiz: useStore });
    const update = () => setLine(describe());
    update();
    const timer = setInterval(update, 1_000);
    return () => clearInterval(timer);
  }, []);
  return (
    <p aria-hidden data-diagnostics className="pointer-events-none fixed bottom-0 left-0 z-50 bg-ink/70 px-1 text-[10px] leading-tight text-white">
      {line}
    </p>
  );
}

function describe() {
  const all = entries();
  const times = all.filter((e) => e.kind === 'ack' && e.event === 'player:answer').map((e) => e.ms as number).sort((a, b) => a - b);
  const links = all.filter((e) => e.kind === 'link');
  const lastUp = links.findLastIndex((e) => e.up);
  const lastDown = links.slice(0, Math.max(lastUp, 0)).findLast((e) => !e.up);
  const parts = ['ambiente di prova'];
  if (times.length > 0) parts.push(`risposte ${times.length}: metà ${times[Math.floor(times.length / 2)]} ms, massimo ${times.at(-1)} ms`);
  if (lastDown) parts.push(`ultimo rientro ${((links[lastUp].at - lastDown.at) / 1000).toFixed(1)} s`);
  parts.push(`ricariche ${all.filter((e) => e.kind === 'reload').length}`);
  return parts.join(' · ');
}
