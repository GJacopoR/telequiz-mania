import { randomBytes, toText } from './crypto';

const HOST_KEY = 'telequiz:relayHost';
const GUEST_KEY = 'telequiz:relayGuest';
const ALIVE_KEY = 'telequiz:relayAlive';
// Like the relay, which deletes everything after as long.
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

export interface HostSession {
  room: string;
  // In the QR code: whoever has it can play.
  key: string;
  // Never leaves this device: it opens the saves, which hold the answers, and proves who the host is.
  secret: string;
  createdAt: number;
}

export function hostSession(): HostSession {
  const saved = JSON.parse(localStorage.getItem(HOST_KEY) ?? 'null') as HostSession | null;
  if (saved && Date.now() - saved.createdAt < MAX_AGE_MS) return saved;
  const fresh = { room: toText(randomBytes(12)), key: toText(randomBytes(16)), secret: toText(randomBytes(32)), createdAt: Date.now() };
  localStorage.setItem(HOST_KEY, JSON.stringify(fresh));
  localStorage.removeItem(ALIVE_KEY);
  return fresh;
}

// The key goes after the #, a part that browsers never send to a server.
export const joinUrl = ({ room, key }: HostSession, code: string) => `${location.origin}/play?room=${code}&r=${room}#k=${key}`;

// From the link, or from the last one used: a page opened from the home screen has none.
export function guestSession(): { room: string; key: string } | null {
  const room = new URLSearchParams(location.search).get('r');
  const key = new URLSearchParams(location.hash.slice(1)).get('k');
  if (!room || !key) return JSON.parse(localStorage.getItem(GUEST_KEY) ?? 'null');
  localStorage.setItem(GUEST_KEY, JSON.stringify({ room, key }));
  return { room, key };
}

// The last moment this page was running, so that the time away does not count.
export function keepAlive() {
  const mark = () => localStorage.setItem(ALIVE_KEY, `${Date.now()}`);
  mark();
  setInterval(mark, 500);
  addEventListener('pagehide', mark);
}

export const lastAlive = () => Number(localStorage.getItem(ALIVE_KEY)) || null;
