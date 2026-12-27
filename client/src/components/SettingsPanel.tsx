import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { RoomState } from '@telequiz/shared';
import { toggleSound, useSound } from '../sound';
import { togglePresenter, usePresenter } from '../speech';
import { setAuto, setSettings } from '../store';
import { Button } from './Button';
import { Segmented } from './Segmented';

const SCORING = [
  { value: false, text: 'Rispondono tutti', about: 'Ognuno gioca per sé, e più è veloce più punti fa. A squadre vale la media.' },
  { value: true, text: 'Vince il primo', about: 'La prima risposta giusta prende i punti e chiude il turno. Nel Quiz chi sbaglia aspetta la domanda dopo.' },
];

// The button at the top of the lobby, which also sums up the choices, and the panel that it opens at the side.
export function SettingsButton({ room }: { room: RoomState }) {
  const [isOpen, setIsOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const muted = useSound((s) => s.muted);
  const canSpeak = usePresenter((s) => s.enabled && s.hasVoice);
  const voice = muted ? 'Audio spento' : canSpeak ? 'Telio acceso' : 'Telio spento';
  const summary = `${voice} · ${SCORING.find((s) => s.value === room.settings.isRace)!.text}`;

  function close() {
    setIsOpen(false);
    opener.current?.focus();
  }

  return (
    <>
      <button
        ref={opener}
        type="button"
        aria-label={`Impostazioni. ${summary}`}
        onClick={() => setIsOpen(true)}
        className="pop pop-press flex min-h-[max(3.25rem,48px)] min-w-[max(3.25rem,48px)] shrink-0 items-center justify-center gap-3 rounded-2xl bg-cream px-2 text-left text-ink sm:px-4"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="h-[max(1.75rem,22px)] w-[max(1.75rem,22px)] shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M3 7h9m6 0h3M3 17h3m6 0h9" />
          <circle cx="15" cy="7" r="3" fill="currentColor" />
          <circle cx="9" cy="17" r="3" fill="currentColor" />
        </svg>
        <span className="hidden sm:block">
          <span className="block font-display text-xl leading-none">Impostazioni</span>
          <span className="block whitespace-nowrap text-base font-bold leading-tight text-plum">{summary}</span>
        </span>
      </button>
      {isOpen && <SettingsPanel room={room} onClose={close} />}
    </>
  );
}

function SettingsPanel({ room: { settings, isAuto }, onClose }: { room: RoomState; onClose: () => void }) {
  const titleId = useId();
  const { muted, unlocked } = useSound();
  const { enabled, hasVoice } = usePresenter();
  const scoring = SCORING.find((s) => s.value === settings.isRace)!;

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, []);

  // The lobby stays in sight beside it, so the players can go on joining.
  // The second click of a double click on the opener comes here, or on the panel: it must not close it at once.
  return (
    <div className="fixed inset-0 z-20 bg-ink/50" onClick={(event) => event.detail < 2 && onClose()}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
        className="drawer absolute inset-y-0 right-0 flex w-full max-w-[32rem] animate-drawer flex-col gap-5 overflow-y-auto border-ink bg-white text-ink sm:border-l-[max(3px,0.13rem)] short:gap-3"
      >
        {/* The button is on the left, away from the opener, for the same reason. */}
        <div className="flex shrink-0 items-center gap-4">
          <Button autoFocus size="sm" onClick={onClose}>
            Fatto
          </Button>
          <h2 id={titleId} className="font-display text-3xl leading-none sm:text-4xl short:text-3xl">
            Impostazioni
          </h2>
        </div>

        <Group title="Telio e audio">
          <Switch label="Audio" isOn={unlocked && !muted} onClick={toggleSound}>
            Suoni del gioco e voce di Telio, su questo schermo.
          </Switch>
          <Switch label="Presentatore" isOn={enabled} onClick={togglePresenter}>
            {hasVoice ? 'Telio presenta i giochi, legge le domande e commenta i risultati.' : 'Questo browser non ha una voce italiana: Telio non può parlare.'}
          </Switch>
          <Switch label="Aspetta Telio" isOn={settings.waitsForVoice} onClick={() => setSettings({ ...settings, waitsForVoice: !settings.waitsForVoice })}>
            Nel Quiz si risponde quando Telio ha finito di leggere, e il tempo parte da lì. Serve il presentatore acceso.
          </Switch>
        </Group>

        <Group title="Partita">
          <Switch label="Automatico" isOn={isAuto} onClick={() => setAuto(!isAuto)}>
            Classifiche e podi vanno avanti da soli.
          </Switch>
          <div className="flex flex-col gap-2 py-3">
            <h4 className="font-display text-2xl leading-none">Chi fa punti</h4>
            <Segmented label="Chi fa punti" value={settings.isRace} options={SCORING} onChange={(isRace) => setSettings({ ...settings, isRace })} />
            {/* Three rows, so that the panel stays still when the choice changes. */}
            <p className="min-h-[3.75em] text-lg font-bold leading-tight text-plum">{scoring.about}</p>
          </div>
        </Group>
      </section>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="shrink-0">
      <h3 className="border-b-[3px] border-ink pb-1 text-lg font-bold uppercase leading-none tracking-wide text-plum">{title}</h3>
      <div className="divide-y-2 divide-lilac">{children}</div>
    </section>
  );
}

function Switch({ label, isOn, onClick, children }: { label: string; isOn: boolean; onClick: () => void; children: ReactNode }) {
  const aboutId = useId();

  return (
    <button type="button" role="switch" aria-checked={isOn} aria-label={label} aria-describedby={aboutId} onClick={onClick} className="flex min-h-[48px] w-full items-center gap-4 py-3 text-left">
      <span className="min-w-0 flex-1">
        <span className="block font-display text-2xl leading-none">{label}</span>
        <span id={aboutId} className="mt-1 block text-lg font-bold leading-tight text-plum">
          {children}
        </span>
      </span>
      <span aria-hidden className={`flex h-9 w-16 shrink-0 items-center rounded-full border-[3px] border-ink p-0.5 ${isOn ? 'justify-end bg-gold' : 'bg-lilac'}`}>
        <span className="aspect-square h-full rounded-full border-[3px] border-ink bg-white" />
      </span>
    </button>
  );
}
