import type { ReactNode } from 'react';

export const OPTIONS: { letter: string; color: string; shape: ReactNode }[] = [
  { letter: 'A', color: 'bg-red text-white', shape: <circle cx="12" cy="12" r="10" /> },
  { letter: 'B', color: 'bg-blue text-white', shape: <path d="M12 1.5 23 21.5H1z" /> },
  { letter: 'C', color: 'bg-amber text-ink', shape: <rect x="2.5" y="2.5" width="19" height="19" rx="2" /> },
  { letter: 'D', color: 'bg-emerald text-white', shape: <path d="M12 1.5 15.2 8.5 23 9.4 17.2 14.6 18.8 22.2 12 18.3 5.2 22.2 6.8 14.6 1 9.4 8.8 8.5z" /> },
];

export function OptionBadge({ index, className = '' }: { index: number; className?: string }) {
  const { letter, shape } = OPTIONS[index];
  return (
    <span className={`flex shrink-0 items-center gap-[0.3em] font-display leading-none ${className}`}>
      {letter}
      <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className="h-[0.7em] w-[0.7em]">
        {shape}
      </svg>
    </span>
  );
}
