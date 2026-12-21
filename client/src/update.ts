import { socket } from './socket';
import { useStore } from './store';

declare const __BUILD_ID__: string;

const RELOADED_KEY = 'telequiz:reloadedFor';
// The new service worker takes over by itself, unless it is slow to arrive.
const UPDATE_TIMEOUT_MS = 5_000;

let newBuild: string | null = null;
let isReady = false;

async function fetchUpdate() {
  const registration = await navigator.serviceWorker?.getRegistration();
  if (!registration) return;
  const hasTakenOver = new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
  await registration.update().catch(() => undefined);
  await Promise.race([hasTakenOver, new Promise((resolve) => setTimeout(resolve, UPDATE_TIMEOUT_MS))]);
}

// Only in the lobby: a reload during an intro or a match would interrupt it.
function reloadInLobby() {
  const { room } = useStore.getState();
  if (!newBuild || !isReady || (room && room.phase !== 'lobby')) return;
  // Once per build, so that a copy that cannot update does not reload forever.
  if (sessionStorage.getItem(RELOADED_KEY) === newBuild) return;
  sessionStorage.setItem(RELOADED_KEY, newBuild);
  location.reload();
}

socket.on('server:version', (build) => {
  if (!build || build === __BUILD_ID__ || build === newBuild) return;
  newBuild = build;
  isReady = false;
  void fetchUpdate().then(() => {
    isReady = true;
    reloadInLobby();
  });
});
useStore.subscribe(reloadInLobby);
