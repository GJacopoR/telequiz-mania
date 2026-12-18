import type { ReactNode } from 'react';
import type { GameId } from '@telequiz/shared';

const ICONS: Record<GameId, ReactNode> = {
  quiz: (
    <>
      <rect x="4" y="7" width="18" height="15" rx="4" fill="#e0243c" />
      <rect x="26" y="7" width="18" height="15" rx="4" fill="#1f5be3" />
      <rect x="4" y="26" width="18" height="15" rx="4" fill="#ffb01f" />
      <rect x="26" y="26" width="18" height="15" rx="4" fill="#0a8048" />
    </>
  ),
  dimmi: (
    <>
      <path d="M6 6h22a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H16l-8 7v-7H6a4 4 0 0 1-4-4V10a4 4 0 0 1 4-4z" fill="#ff4f9a" />
      <path d="M22 18h20a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4h-2v7l-8-7H22a4 4 0 0 1-4-4V22a4 4 0 0 1 4-4z" fill="#1f5be3" />
    </>
  ),
  // Tiles turning up one letter at a time.
  lettere: (
    <>
      <rect x="2" y="14" width="13" height="18" rx="3" fill="#ffcf24" />
      <rect x="17.5" y="14" width="13" height="18" rx="3" fill="#ffcf24" />
      <rect x="33" y="14" width="13" height="18" rx="3" fill="#fff6e0" />
      <path d="M5.5 28 8.5 18l3 10m-5-3h4M21 18v10m0-10h4a2.5 2.5 0 0 1 0 5h-4" fill="none" strokeWidth="2" />
    </>
  ),
  // A thread with a knot, tying the clues together.
  filo: (
    <>
      <path d="M4 38c8-22 14-22 20-14s12 8 20-14" fill="none" strokeWidth="8" strokeLinecap="round" />
      <path d="M4 38c8-22 14-22 20-14s12 8 20-14" fill="none" stroke="#e0243c" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="24" cy="24" r="6" fill="#e0243c" />
    </>
  ),
  catena: (
    <>
      <path d="M12 15h9a9 9 0 0 1 0 18h-9a9 9 0 0 1 0-18zm0 6a3 3 0 0 0 0 6h9a3 3 0 0 0 0-6z" fill="#ff7a1a" />
      <path d="M27 15h9a9 9 0 0 1 0 18h-9a9 9 0 0 1 0-18zm0 6a3 3 0 0 0 0 6h9a3 3 0 0 0 0-6z" fill="#ffb01f" />
    </>
  ),
};

export function GameIcon({ gameId, className = '' }: { gameId: GameId; className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 48 48"
      stroke="#1b0f3b"
      strokeWidth="2.5"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      {ICONS[gameId]}
    </svg>
  );
}
