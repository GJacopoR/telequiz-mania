interface Props {
  letters: string;
  solved?: boolean;
  className?: string;
}

// Shows only known letters: nothing here may hint at how many are missing.
export function LetterTiles({ letters, solved = false, className = '' }: Props) {
  return (
    <p
      role="img"
      aria-label={solved ? letters : `Inizia per ${letters}`}
      className={`flex w-full justify-center gap-[0.12em] font-display leading-none ${className}`}
    >
      {[...letters].map((letter, i) => (
        <span
          key={i}
          aria-hidden
          className={`flex h-[1.5em] min-w-0 max-w-[1.3em] flex-1 animate-flip items-center justify-center rounded-[0.2em] border-[max(2px,0.06em)] border-ink ${
            solved ? 'bg-emerald text-white' : 'bg-gold text-ink'
          }`}
        >
          {letter}
        </span>
      ))}
    </p>
  );
}
