import type { Game } from '@telequiz/shared';
import { GameIcon } from './GameIcon';

interface Props {
  game: Game;
  selected: boolean;
  onSelect: () => void;
}

export function GameCard({ game, selected, onSelect }: Props) {
  const { id, title, available } = game;

  return (
    <button
      type="button"
      disabled={!available}
      aria-pressed={selected}
      onClick={onSelect}
      className={`pop pop-press flex min-h-[6rem] items-center rounded-3xl py-2 text-left text-ink ${
        available ? 'gap-5 px-5 sm:col-span-6 short:gap-3 short:px-3' : 'relative flex-col justify-center gap-1 bg-lilac px-2 pt-3.5 text-center sm:col-span-3'
      } ${!available ? '' : selected ? 'bg-gold' : 'bg-cream'}`}
    >
      <GameIcon gameId={id} className={available ? 'h-16 w-16 short:h-12 short:w-12' : 'h-10 w-10'} />
      <span className="min-w-0">
        <span className={`block font-display leading-tight ${available ? 'text-[1.7rem]' : 'text-lg'}`}>{title}</span>
        {!available && (
          <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-ink px-2 py-0.5 text-sm font-bold text-white">Prossimamente</span>
        )}
      </span>
    </button>
  );
}
