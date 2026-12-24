import { create } from 'zustand';

// Why the page cannot play at the moment.
export type Notice = 'limit' | 'down' | 'idle' | 'gone' | 'full' | 'rooms' | 'replaced' | 'tooFast';

// Marked as pure so that the PC build leaves it out.
export const useRelay = /* @__PURE__ */ create<{ notice: Notice | null; isSaving: boolean; retry: () => void }>(() => ({
  notice: null,
  // False when the free quota for saves is over: the match goes on, but a reload would lose the last moves.
  isSaving: true,
  retry: () => {},
}));
