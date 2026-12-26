import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { Settings } from '@telequiz/shared';
import { setSettings } from '../store';
import { Button } from './Button';
import { Choice } from './Choice';

const SCORING = [
  { isRace: false, label: 'Rispondono tutti', text: 'Ognuno gioca per sé, e più è veloce più punti fa. A squadre vale la media.' },
  { isRace: true, label: 'Vince il primo', text: 'La prima risposta giusta prende i punti e chiude il turno. Nel Quiz chi sbaglia aspetta la domanda dopo.' },
];
const WAITING = [
  { waitsForVoice: false, label: 'No', text: 'Nel Quiz si può rispondere mentre Telio legge la domanda.' },
  { waitsForVoice: true, label: 'Sì', text: 'Nel Quiz si risponde quando Telio ha finito di leggere, e il tempo parte da lì. Serve il presentatore acceso.' },
];

// The button in the lobby, which also says who scores, and the panel it opens.
export function SettingsButton({ settings }: { settings: Settings }) {
  const [isOpen, setIsOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const scoring = SCORING.find((s) => s.isRace === settings.isRace)!;

  function open(button: HTMLButtonElement) {
    opener.current = button;
    setIsOpen(true);
  }

  function close() {
    setIsOpen(false);
    opener.current?.focus();
  }

  return (
    <>
      <Button variant="secondary" size="sm" className="ml-auto flex shrink-0 items-center gap-3 text-left" onClick={(event) => open(event.currentTarget)}>
        <svg aria-hidden viewBox="0 0 24 24" className="h-[max(1.75rem,22px)] w-[max(1.75rem,22px)] shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M3 7h9m6 0h3M3 17h3m6 0h9" />
          <circle cx="15" cy="7" r="3" fill="currentColor" />
          <circle cx="9" cy="17" r="3" fill="currentColor" />
        </svg>
        <span>
          <span className="block leading-none">Impostazioni</span>
          <span className="block font-sans text-base font-bold leading-none text-plum">{scoring.label}</span>
        </span>
      </Button>
      {isOpen && <SettingsPanel settings={settings} onClose={close} />}
    </>
  );
}

function SettingsPanel({ settings, onClose }: { settings: Settings; onClose: () => void }) {
  const titleId = useId();

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, []);

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-ink/70 p-3" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
        className="pop flex max-h-full w-full max-w-[56rem] animate-pop flex-col gap-6 overflow-y-auto rounded-3xl bg-white p-6 text-ink short:gap-2 short:p-3"
      >
        <h2 id={titleId} className="font-display text-4xl leading-none short:sr-only">
          Impostazioni
        </h2>
        <Setting title="Chi fa punti" text={SCORING.find((s) => s.isRace === settings.isRace)!.text}>
          {SCORING.map(({ isRace, label }) => (
            <Choice key={label} isChosen={isRace === settings.isRace} onClick={() => setSettings({ ...settings, isRace })}>
              {label}
            </Choice>
          ))}
        </Setting>
        <Setting title="Aspetta Telio" text={WAITING.find((w) => w.waitsForVoice === settings.waitsForVoice)!.text}>
          {WAITING.map(({ waitsForVoice, label }) => (
            <Choice key={label} isChosen={waitsForVoice === settings.waitsForVoice} onClick={() => setSettings({ ...settings, waitsForVoice })}>
              {label}
            </Choice>
          ))}
        </Setting>
        <Button autoFocus className="shrink-0 self-end" onClick={onClose}>
          Fatto
        </Button>
      </section>
    </div>
  );
}

function Setting({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={title} className="flex shrink-0 flex-col gap-2 short:gap-1">
      <h3 className="font-display text-2xl leading-none text-plum">{title}</h3>
      <div className="flex flex-wrap gap-3 [&>button]:text-2xl sm:[&>button]:text-3xl">{children}</div>
      {/* Two rows, so that the panel stays still when the choice changes. */}
      <p className="min-h-[2.5em] text-xl font-bold leading-tight short:text-lg short:leading-tight">{text}</p>
    </div>
  );
}
