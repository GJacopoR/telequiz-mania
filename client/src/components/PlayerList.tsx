import type { Player } from '@telequiz/shared';
import { StatusDot } from './StatusDot';

interface Props {
  players: Player[];
  onRemove: (playerId: string) => void;
}

export function PlayerList({ players, onRemove }: Props) {
  if (players.length === 0) {
    return <p className="text-2xl font-bold text-white">Serve almeno un giocatore. Inquadra il codice QR con il telefono per entrare.</p>;
  }

  return (
    <ul className="flex flex-wrap gap-3 pb-2 pr-2">
      {players.map(({ id, nickname, connected }) => (
        <li key={id} className="flex animate-pop pop items-center gap-3 rounded-2xl bg-cream pl-4 text-ink">
          <StatusDot online={connected} />
          <span className={`font-display text-2xl leading-tight ${connected ? '' : 'text-plum'}`}>{nickname}</span>
          {!connected && <span className="text-lg font-bold text-rust">non in linea</span>}
          <button
            type="button"
            aria-label={`Rimuovi ${nickname}`}
            title={`Rimuovi ${nickname}`}
            onClick={() => onRemove(id)}
            className="flex h-[max(3.25rem,48px)] w-[max(3.25rem,48px)] items-center justify-center rounded-2xl text-plum transition-transform duration-100 hover:text-red active:scale-90"
          >
            <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </li>
      ))}
    </ul>
  );
}
