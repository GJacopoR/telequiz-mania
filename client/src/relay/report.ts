// Numbers for the device sheet, only in the trial environment. They stay on this device.
export interface Entry {
  at: number;
  kind: string;
  [detail: string]: unknown;
}

const KEY = 'telequiz:relayReport';
const MAX_ENTRIES = 300;

export const entries = (): Entry[] => JSON.parse(localStorage.getItem(KEY) ?? '[]');

export function report(kind: string, detail: object) {
  if (import.meta.env.VITE_RELAY_ENV !== 'staging') return;
  localStorage.setItem(KEY, JSON.stringify([...entries(), { at: Date.now(), kind, ...detail }].slice(-MAX_ENTRIES)));
}
