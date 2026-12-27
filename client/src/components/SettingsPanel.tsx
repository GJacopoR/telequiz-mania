import { useEffect, useId, type ReactNode } from 'react';
import { create } from 'zustand';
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

const OPENER_ID = 'settings-opener';
// Outside the pages, so that the panel stays open while a match goes from one screen to the next.
const usePanel = create(() => ({ isOpen: false }));

// At the top of every page of the host. In the lobby it also sums up the choices.
export function SettingsButton({ room, isSmall = false }: { room: RoomState; isSmall?: boolean }) {
  const muted = useSound((s) => s.muted);
  const canSpeak = usePresenter((s) => s.enabled && s.hasVoice);
  const voice = muted ? 'Audio spento' : canSpeak ? 'Telio acceso' : 'Telio spento';
  const summary = `${voice} · ${SCORING.find((s) => s.value === room.settings.isRace)!.text}`;

  return (
    <button
      id={OPENER_ID}
      type="button"
      aria-label={`Impostazioni. ${summary}`}
      title="Impostazioni"
      onClick={() => usePanel.setState({ isOpen: true })}
      className={`pop pop-press flex shrink-0 items-center justify-center gap-3 rounded-2xl bg-cream px-2 text-left text-ink ${
        isSmall ? 'min-h-[max(2.75rem,48px)] min-w-[max(2.75rem,48px)]' : 'min-h-[max(3.25rem,48px)] min-w-[max(3.25rem,48px)] sm:px-4'
      }`}
    >
      <svg aria-hidden viewBox="0 0 24 24" className="h-[max(1.75rem,22px)] w-[max(1.75rem,22px)] shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
        <path d="M3 7h9m6 0h3M3 17h3m6 0h9" />
        <circle cx="15" cy="7" r="3" fill="currentColor" />
        <circle cx="9" cy="17" r="3" fill="currentColor" />
      </svg>
      {!isSmall && (
        <span className="hidden sm:block">
          <span className="block font-display text-xl leading-none">Impostazioni</span>
          <span className="block whitespace-nowrap text-base font-bold leading-tight text-plum">{summary}</span>
        </span>
      )}
    </button>
  );
}

export function SettingsPanel({ room }: { room: RoomState }) {
  const isOpen = usePanel((s) => s.isOpen);

  function close() {
    usePanel.setState({ isOpen: false });
    document.getElementById(OPENER_ID)?.focus();
  }

  return isOpen ? <Panel room={room} onClose={close} /> : null;
}

function Panel({ room: { settings, isAuto, phase }, onClose }: { room: RoomState; onClose: () => void }) {
  const titleId = useId();
  const { muted, unlocked } = useSound();
  const { enabled, hasVoice } = usePresenter();
  const isPlaying = phase === 'playing';
  const scoring = SCORING.find((s) => s.value === settings.isRace)!;
  // Without his voice there is nothing to wait for.
  const obstacle = !enabled ? 'Prima accendi il presentatore.' : muted ? 'Prima accendi l’audio.' : !hasVoice ? 'Telio non può parlare su questo browser.' : null;

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, []);

  // The page stays in sight beside it: the players can go on joining, or reading the question.
  // The second click of a double click on the opener comes here, or on the panel: it must not close it at once.
  return (
    <div className={`fixed inset-0 z-20 ${isPlaying ? 'bg-ink/20' : 'bg-ink/50'}`} onClick={(event) => event.detail < 2 && onClose()}>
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
          <Switch
            label="Aspetta Telio"
            isOn={settings.waitsForVoice && obstacle === null}
            disabled={obstacle !== null}
            onClick={() => setSettings({ ...settings, waitsForVoice: !settings.waitsForVoice })}
          >
            {/* Three rows, so that the panel stays still when the presenter is turned on. */}
            <span className="block min-h-[3.75em]">Nel Quiz si risponde quando Telio ha finito di leggere, e il tempo parte da lì. {obstacle}</span>
          </Switch>
        </Group>

        <Group title="Partita">
          <Switch label="Automatico" isOn={isAuto} onClick={() => setAuto(!isAuto)}>
            Classifiche e podi vanno avanti da soli.
          </Switch>
          <div className="flex flex-col gap-2 py-3">
            <h4 className="font-display text-2xl leading-none">Chi fa punti</h4>
            <Segmented label="Chi fa punti" value={settings.isRace} options={SCORING} disabled={isPlaying} onChange={(isRace) => setSettings({ ...settings, isRace })} />
            {/* Three rows, so that the panel stays still when the choice changes. */}
            <p className="min-h-[3.75em] text-lg font-bold leading-tight text-plum">{isPlaying ? 'Si sceglie nella home, prima di cominciare.' : scoring.about}</p>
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

interface SwitchProps {
  label: string;
  isOn: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}

function Switch({ label, isOn, onClick, disabled = false, children }: SwitchProps) {
  const aboutId = useId();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      aria-label={label}
      aria-describedby={aboutId}
      disabled={disabled}
      onClick={onClick}
      className="group flex min-h-[48px] w-full items-center gap-4 py-3 text-left disabled:cursor-not-allowed"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-display text-2xl leading-none group-disabled:text-plum">{label}</span>
        <span id={aboutId} className="mt-1 block text-lg font-bold leading-tight text-plum">
          {children}
        </span>
      </span>
      <span aria-hidden className={`flex h-9 w-16 shrink-0 items-center rounded-full border-[3px] border-ink p-0.5 group-disabled:border-dashed group-disabled:opacity-40 ${isOn ? 'justify-end bg-gold' : 'bg-lilac'}`}>
        <span className="aspect-square h-full rounded-full border-[3px] border-ink bg-white" />
      </span>
    </button>
  );
}
