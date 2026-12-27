import type { ReactNode } from 'react';

interface Props<T> {
  label: string;
  value: T;
  // `name` replaces the text for screen readers.
  options: { value: T; text: ReactNode; name?: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}

// One choice among a few, as one bar with parts of the same width.
export function Segmented<T extends string | number | boolean>({ label, value, options, onChange, disabled = false }: Props<T>) {
  return (
    <div role="group" aria-label={label} className="pop grid min-w-0 auto-cols-fr grid-flow-col rounded-2xl bg-cream">
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          aria-pressed={option.value === value}
          aria-label={option.name}
          disabled={disabled}
          onClick={() => onChange(option.value)}
          className={`relative min-h-[max(3.25rem,48px)] min-w-0 border-l-[3px] border-ink px-1 py-1 font-display text-xl leading-none text-ink sm:text-2xl sm:leading-none first:rounded-l-[0.8rem] first:border-l-0 last:rounded-r-[0.8rem] focus-visible:z-10 disabled:text-plum ${
            option.value === value ? 'bg-gold disabled:bg-lilac' : 'enabled:active:bg-lilac'
          }`}
        >
          {option.text}
        </button>
      ))}
    </div>
  );
}
