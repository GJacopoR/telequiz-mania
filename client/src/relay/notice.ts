import { create } from 'zustand';

// Why the page cannot play at the moment.
export type Notice = 'limit' | 'down' | 'idle' | 'gone' | 'full' | 'rooms' | 'replaced' | 'tooFast' | 'elsewhere' | 'tooOld';

// Marked as pure so that the PC build leaves it out.
export const useRelay = /* @__PURE__ */ create<{ notice: Notice | null; retry: () => void }>(() => ({
  notice: null,
  retry: () => {},
}));
