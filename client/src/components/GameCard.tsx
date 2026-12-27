import type { Game } from '@telequiz/shared';
import { GameIcon } from './GameIcon';

interface Props {
  game: Game;
  selected: boolean;
  onSelect: () => void;
}

export function GameCard({ game: { id, title }, selected, onSelect }: Props) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`pop pop-press flex min-w-0 flex-col items-center justify-center gap-2 rounded-3xl px-1 py-3 text-center text-ink short:gap-1 short:py-1.5 ${selected ? 'bg-gold' : 'bg-cream'}`}
    >
      <GameIcon gameId={id} className="h-14 w-14 short:h-10 short:w-10" />
      <span className="font-display text-lg leading-tight sm:text-[1.35rem] sm:leading-none short:text-xl">{title}</span>
    </button>
  );
}
