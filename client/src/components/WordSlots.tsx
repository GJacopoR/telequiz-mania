interface Props {
  length: number | null;
  letter: string | null;
  // The whole word, once guessed or revealed.
  word?: string | null;
  className?: string;
}

// The hidden word of Il Filo Comune: a question mark, then one empty slot per letter, then the first letter.
export function WordSlots({ length, letter, word = null, className = '' }: Props) {
  const slots = word ? [...word.toUpperCase()] : length ? Array.from({ length }, (_, i) => (i === 0 && letter) || '') : ['?'];
  const label = word
    ? word.toUpperCase()
    : !length
      ? 'Parola nascosta'
      : `${length} lettere${letter ? `, inizia per ${letter}` : ''}`;

  return (
    <p role="img" aria-label={label} className={`flex w-full justify-center gap-[0.12em] font-display leading-none ${className}`}>
      {slots.map((slot, i) => (
        <span
          key={`${slots.length}-${i}-${slot}`}
          aria-hidden
          className={`flex h-[1.5em] min-w-0 max-w-[1.3em] flex-1 animate-flip items-center justify-center rounded-[0.2em] border-[max(2px,0.06em)] border-ink ${
            word ? 'bg-emerald text-white' : slot ? 'bg-gold text-ink' : 'bg-white/80 text-ink'
          }`}
        >
          {slot}
        </span>
      ))}
    </p>
  );
}
