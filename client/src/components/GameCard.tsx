import type { Game } from '@telequiz/shared';
import { GameIcon } from './GameIcon';

interface Props {
  game: Game;
  selected: boolean;
  onSelect: () => void;
}

export function GameCard({ game, selected, onSelect }: Props) {
  return (
    <button
      type="button"
      disabled={!game.available}
      aria-pressed={selected}
      onClick={onSelect}
      className={`flex min-h-[6.5rem] items-center gap-5 rounded-3xl px-5 py-3 text-left text-ink pop pop-press short:gap-3 short:px-3 ${
        selected ? 'bg-gold' : game.available ? 'bg-cream' : 'bg-lilac'
      }`}
    >
      <GameIcon gameId={game.id} className="h-16 w-16 short:h-12 short:w-12" />
      <span className="min-w-0">
        <span className="block font-display text-[1.7rem] leading-tight">{game.title}</span>
        {!game.available && (
          <span className="mt-1 inline-block rounded-full bg-ink px-4 py-0.5 text-lg font-bold text-white">Prossimamente</span>
        )}
      </span>
    </button>
  );
}
