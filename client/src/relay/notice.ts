import { create } from 'zustand';

// Why the page cannot play at the moment.
export type Notice = 'limit' | 'down' | 'idle' | 'gone' | 'full' | 'rooms' | 'replaced' | 'tooFast';

export const useRelay = create<{ notice: Notice | null; isSaving: boolean; retry: () => void }>(() => ({
  notice: null,
  // False when the free quota for saves is over: the match goes on, but a reload would lose the last moves.
  isSaving: true,
  retry: () => {},
}));
