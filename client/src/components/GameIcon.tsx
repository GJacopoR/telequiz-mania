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
  intesa: (
    <>
      <path d="M6 6h22a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H16l-8 7v-7H6a4 4 0 0 1-4-4V10a4 4 0 0 1 4-4z" fill="#ff4f9a" />
      <path d="M22 18h20a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4h-2v7l-8-7H22a4 4 0 0 1-4-4V22a4 4 0 0 1 4-4z" fill="#1f5be3" />
    </>
  ),
  scossa: <path d="M28 3 9 27h12l-3 18 21-26H26z" fill="#ffcf24" />,
  ghigliottina: (
    <>
      <path d="M6 4h36v6h-5v34h-6V10H17v34h-6V10H6z" fill="#b5713a" />
      <path d="M17 14h14v8L17 31z" fill="#fff" />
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
