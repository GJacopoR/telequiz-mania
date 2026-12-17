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
        available ? 'gap-5 px-5 sm:col-span-3 short:gap-3 short:px-3' : 'gap-3 bg-lilac px-3 sm:col-span-2'
      } ${!available ? '' : selected ? 'bg-gold' : 'bg-cream'}`}
    >
      <GameIcon gameId={id} className={available ? 'h-16 w-16 short:h-12 short:w-12' : 'h-11 w-11 short:h-8 short:w-8'} />
      <span className="min-w-0">
        <span className={`block font-display leading-tight ${available ? 'text-[1.7rem]' : 'text-xl'}`}>{title}</span>
        {!available && (
          <span className="mt-1 inline-block rounded-full bg-ink px-3 py-0.5 text-base font-bold text-white">Prossimamente</span>
        )}
      </span>
    </button>
  );
}
