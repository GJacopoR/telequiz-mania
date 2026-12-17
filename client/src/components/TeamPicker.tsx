import { TEAMS, type Player } from '@telequiz/shared';
import { chooseTeam, useStore } from '../store';
import { TEAM_COLORS } from '../teams';

export function TeamPicker({ players }: { players: Player[] }) {
  const playerId = useStore((s) => s.playerId);
  const online = useStore((s) => s.online);
  const myTeam = players.find((p) => p.id === playerId)?.teamId;

  return (
    <div role="group" aria-label="Scegli la squadra" className="grid w-full grid-cols-2 gap-3 pr-1 short:order-last">
      {TEAMS.map(({ id, name }) => {
        const size = players.filter((p) => p.teamId === id).length;
        const isMine = id === myTeam;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={isMine}
            disabled={!online}
            onClick={() => chooseTeam(id)}
            className={`pop pop-press flex min-h-[5.5rem] min-w-0 flex-col items-center justify-center rounded-3xl px-2 py-2 text-center font-display text-2xl leading-tight tight:min-h-[4rem] tight:rounded-2xl tight:px-1 tight:py-1 tight:text-xl tight:leading-none short:min-h-[3.5rem] short:rounded-2xl short:py-1 short:text-xl short:leading-none ${
              TEAM_COLORS[id]
            } ${isMine ? 'outline outline-4 outline-white' : 'scale-95'}`}
          >
            {name}
            <span className="font-sans text-lg font-bold leading-tight tight:text-base tight:leading-tight short:text-base short:leading-tight">
              {isMine ? 'La tua squadra' : size === 1 ? '1 giocatore' : `${size} giocatori`}
            </span>
          </button>
        );
      })}
    </div>
  );
}
