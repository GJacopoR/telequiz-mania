interface Props {
  // Null for letters still hidden.
  letters: (string | null)[];
  solved?: boolean;
  className?: string;
}

export function LetterTiles({ letters, solved = false, className = '' }: Props) {
  const label = solved ? letters.join('') : `Parola di ${letters.length} lettere che inizia per ${letters.filter(Boolean).join('')}`;

  return (
    <p role="img" aria-label={label} className={`flex w-full justify-center gap-[0.12em] font-display leading-none ${className}`}>
      {letters.map((letter, i) => (
        <span
          key={`${i}-${letter}`}
          aria-hidden
          style={{ animationDelay: solved ? `${i * 60}ms` : undefined }}
          className={`flex h-[1.5em] min-w-0 max-w-[1.3em] flex-1 items-center justify-center rounded-[0.2em] border-[max(2px,0.06em)] border-ink ${
            letter ? 'animate-flip' : ''
          } ${solved ? 'bg-emerald text-white' : letter ? 'bg-gold text-ink' : 'bg-white text-plum'}`}
        >
          {letter ?? '_'}
        </span>
      ))}
    </p>
  );
}
