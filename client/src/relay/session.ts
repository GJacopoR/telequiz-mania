import { randomBytes, toText } from './crypto';

const HOST_KEY = 'telequiz:relayHost';
const GUEST_KEY = 'telequiz:relayGuest';
const ALIVE_KEY = 'telequiz:relayAlive';
// Like the relay, which deletes a room 12 hours after its last use, and in any case after a day.
const HOUR_MS = 60 * 60 * 1000;
const MAX_AWAY_MS = 12 * HOUR_MS;
const MAX_AGE_MS = 24 * HOUR_MS;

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
  const now = Date.now();
  if (saved && now - (lastAlive() ?? saved.createdAt) < MAX_AWAY_MS && now - saved.createdAt < MAX_AGE_MS) return saved;
  const fresh = { room: toText(randomBytes(12)), key: toText(randomBytes(16)), secret: toText(randomBytes(32)), createdAt: now };
  localStorage.setItem(HOST_KEY, JSON.stringify(fresh));
  localStorage.removeItem(ALIVE_KEY);
  return fresh;
}

// The key goes after the #, a part that browsers never send to a server.
export const joinUrl = ({ room, key }: HostSession, code: string) => `${location.origin}/play?room=${code}&r=${room}#k=${key}`;

// From the link, or from the last one used: a page opened from the home screen has none.
export function guestSession(): { room: string; key: string } | null {
  if (!location.hash) return JSON.parse(localStorage.getItem(GUEST_KEY) ?? 'null');
  // Exactly as long as they are: a copied link may end with the full stop of its sentence.
  const room = location.search.match(/[?&]r=([\w-]{16})/)?.[1];
  const key = location.hash.match(/^#k=([\w-]{22})/)?.[1];
  if (!room || !key) return null;
  localStorage.setItem(GUEST_KEY, JSON.stringify({ room, key }));
  return { room, key };
}

// The last moment this page was running the room, so that the time away does not count.
export function keepAlive(isRunning: () => boolean) {
  const mark = () => isRunning() && localStorage.setItem(ALIVE_KEY, `${Date.now()}`);
  setInterval(mark, 500);
  addEventListener('pagehide', mark);
}

export const lastAlive = () => Number(localStorage.getItem(ALIVE_KEY)) || null;
