import { HIDDEN_LETTER } from '@telequiz/shared';

const MAX_COLUMNS = 14;

// As few rows as possible, and as even as possible.
export function breakRows(text: string): string[] {
  const words = text.split(' ');
  const fill = (columns: number) =>
    words.reduce<string[]>((rows, word) => {
      const last = rows[rows.length - 1];
      return last !== undefined && last.length + 1 + word.length <= columns ? [...rows.slice(0, -1), `${last} ${word}`] : [...rows, word];
    }, []);
  const count = fill(MAX_COLUMNS).length;
  let columns = Math.max(...words.map((word) => word.length));
  while (fill(columns).length > count) columns++;
  return fill(columns);
}

interface Props {
  // In capitals, with HIDDEN_LETTER for the letters still hidden.
  board: string;
  isSolved?: boolean;
  className?: string;
}

// The board of Lettera dopo lettera: one tile per letter, and the words never broken.
export function PhraseBoard({ board, isSolved = false, className = '' }: Props) {
  return (
    <div role="img" aria-label={isSolved ? board : `Tabellone: ${board}`} className={`flex w-full flex-col items-center gap-[0.2em] font-display leading-none ${className}`}>
      {breakRows(board).map((row, r) => (
        <span key={r} aria-hidden className="flex max-w-full justify-center gap-[0.1em]">
          {[...row].map((char, i) =>
            char === ' ' ? (
              <span key={i} className="w-[0.5em]" />
            ) : char === HIDDEN_LETTER || /\p{L}/u.test(char) ? (
              // A new key turns the tile over when its letter comes.
              <span
                key={`${i}${char}`}
                data-tile
                className={`flex h-[1.4em] w-[1.12em] items-center justify-center rounded-[0.18em] border-[max(2px,0.06em)] border-ink ${
                  isSolved ? 'animate-flip bg-emerald text-white' : char === HIDDEN_LETTER ? 'bg-white/80' : 'animate-flip bg-gold text-ink'
                }`}
              >
                {char === HIDDEN_LETTER ? '' : char}
              </span>
            ) : (
              <span key={i} className="pop-text w-[0.32em] self-center text-center">
                {char}
              </span>
            ),
          )}
        </span>
      ))}
    </div>
  );
}
