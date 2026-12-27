import { TEAMS, type Player } from '@telequiz/shared';
import { TEAM_COLORS } from '../teams';
import { StatusDot } from './StatusDot';

interface Props {
  players: Player[];
  onRemove: (playerId: string) => void;
}

export function PlayerList({ players, onRemove }: Props) {
  if (players.some((p) => p.teamId)) {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        {TEAMS.map(({ id, name }) => {
          const members = players.filter((p) => p.teamId === id);
          return (
            <section key={id} aria-label={name} className="min-w-0">
              <h3 className={`mb-2 flex justify-between rounded-2xl border-[3px] border-ink px-4 font-display text-xl leading-normal ${TEAM_COLORS[id]}`}>
                <span>{name}</span> <span>{members.length}</span>
              </h3>
              <Chips players={members} onRemove={onRemove} />
            </section>
          );
        })}
      </div>
    );
  }

  return <Chips players={players} onRemove={onRemove} />;
}

// All of the same width, in columns: wide enough for a long name, and still two for each team on a TV.
function Chips({ players, onRemove }: Props) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(calc(10rem+max(2rem,48px)),1fr))] gap-2 pb-1 pr-1">
      {players.map(({ id, nickname, connected }) => (
        <li key={id} className="pop flex min-w-0 animate-pop items-center gap-1.5 rounded-2xl bg-cream pl-2.5 text-ink">
          <StatusDot online={connected} />
          <span className="min-w-0 flex-1 leading-none">
            <span className={`block break-words font-display text-lg leading-none ${connected ? '' : 'text-plum'}`}>{nickname}</span>
            {!connected && <span className="block text-sm font-bold leading-none text-rust">non in linea</span>}
          </span>
          <button
            type="button"
            aria-label={`Rimuovi ${nickname}`}
            title={`Rimuovi ${nickname}`}
            onClick={() => onRemove(id)}
            className="flex h-[max(2.5rem,48px)] w-[max(2rem,48px)] shrink-0 items-center justify-center rounded-2xl text-plum transition-transform duration-100 hover:text-red active:scale-90"
          >
            <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </li>
      ))}
    </ul>
  );
}
