import type { ReactNode } from 'react';

export function Choice({ isChosen, onClick, children }: { isChosen: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={isChosen}
      onClick={onClick}
      className={`h-[max(3.5rem,48px)] min-w-[max(4rem,48px)] pop pop-press rounded-2xl px-3 font-display text-3xl text-ink ${
        isChosen ? 'bg-gold' : 'bg-cream'
      }`}
    >
      {children}
    </button>
  );
}
