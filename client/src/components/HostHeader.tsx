import type { ReactNode } from 'react';
import { toggleSound, useSound } from '../sound';
import { togglePresenter, usePresenter } from '../speech';
import { backToLobby, setAuto, useStore } from '../store';
import { Button } from './Button';
import { SettingsButton } from './SettingsPanel';

export function HostHeader({ children }: { children: ReactNode }) {
  const online = useStore((s) => s.online);
  const room = useStore((s) => s.room);
  const isPlaying = room?.phase === 'playing';
  const tournament = room?.tournament;
  const isOver = tournament ? tournament.step === 'finished' : room?.game?.step === 'finished';

  function endMatch() {
    const isSure = !tournament || window.confirm('Vuoi terminare il torneo? La classifica andrà persa.');
    if (isSure) backToLobby();
  }

  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-3 short:flex-nowrap">
      <div className="flex min-w-0 flex-auto flex-wrap items-center gap-x-5 gap-y-2 font-display short:flex-nowrap">
        {children}
      </div>
      {!online && (
        <p
          role="status"
          className="pop fixed left-1/2 top-2 z-10 w-max -translate-x-1/2 rounded-full bg-amber px-5 py-1 text-xl font-bold text-ink"
        >
          Connessione al server in corso…
        </p>
      )}
      {room && !isPlaying && <SettingsButton room={room} />}
      {isPlaying && (
        <div className="flex gap-2">
          {/* The same as in the settings, one tap away. On a phone there is only room for the settings. */}
          <div className="hidden gap-2 sm:flex short:hidden">
            <SoundToggle />
            <PresenterToggle />
            <AutoToggle isOn={room.isAuto} />
          </div>
          {!isOver && (
            <Button variant="secondary" size="sm" disabled={!online} onClick={endMatch}>
              Termina<span className="hidden sm:inline short:hidden"> {tournament ? 'torneo' : 'partita'}</span>
            </Button>
          )}
          <SettingsButton room={room} isSmall />
        </div>
      )}
    </header>
  );
}

function SoundToggle() {
  const { muted, unlocked } = useSound();
  const isOn = unlocked && !muted;

  return (
    <Toggle
      isOn={isOn}
      label={isOn ? 'Audio: ON' : muted ? 'Audio: OFF' : 'Attiva audio'}
      onClick={toggleSound}
      icon={
        <>
          <path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" />
          {isOn ? <path d="M17 9a4 4 0 0 1 0 6m2.5-9a8 8 0 0 1 0 12" /> : <path d="m17 9 5 6m0-6-5 6" />}
        </>
      }
    />
  );
}

function PresenterToggle() {
  const { enabled, hasVoice } = usePresenter();
  const label = !enabled ? 'Presentatore: OFF' : hasVoice ? 'Presentatore: ON' : 'Voce italiana non disponibile';

  return (
    <Toggle
      isOn={enabled}
      label={label}
      onClick={togglePresenter}
      icon={
        <>
          <rect x="8" y="2" width="8" height="12" rx="4" fill="currentColor" />
          <path d="M4 11a8 8 0 0 0 16 0M12 19v3" />
          {!enabled && <path d="M3 3l18 18" />}
        </>
      }
    />
  );
}

// Circling arrows: the game moves on by itself.
function AutoToggle({ isOn }: { isOn: boolean }) {
  return (
    <Toggle
      isOn={isOn}
      label={isOn ? 'Automatico: ON' : 'Automatico: OFF'}
      onClick={() => setAuto(!isOn)}
      icon={<path d="M4 12a8 8 0 0 1 14-5.3L20 9m0-5v5h-5M20 12a8 8 0 0 1-14 5.3L4 15m0 5v-5h5" />}
    />
  );
}

interface ToggleProps {
  isOn: boolean;
  label: string;
  icon: ReactNode;
  onClick: () => void;
}

function Toggle({ isOn, label, icon, onClick }: ToggleProps) {
  return (
    <Button
      variant={isOn ? 'primary' : 'secondary'}
      size="sm"
      aria-label={label}
      title={label}
      className="flex min-w-[max(2.75rem,48px)] items-center justify-center !px-2"
      onClick={onClick}
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="h-[max(1.5rem,20px)] w-[max(1.5rem,20px)] shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {icon}
      </svg>
    </Button>
  );
}
