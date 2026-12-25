import { socket } from './socket';
import { useStore } from './store';

declare const __BUILD_ID__: string;

const RELOADED_KEY = 'telequiz:reloadedFor';
const RETRY_MS = 15_000;

let newBuild: string | null = null;
let isReady = false;

// Ends when the browser holds the whole new version, however long the line takes: a reload before that would open the old one again.
async function fetchUpdate() {
  const registration = await navigator.serviceWorker?.getRegistration();
  if (!registration) return;
  await registration.update();
  const worker = registration.installing ?? registration.waiting;
  if (!worker) return;
  // Versions before this one take over only when told. A rollback can bring one of them back.
  worker.postMessage({ type: 'SKIP_WAITING' });
  await new Promise<void>((resolve, reject) => {
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') resolve();
      if (worker.state === 'redundant') reject(new Error('Download interrotto'));
    });
  });
}

// Only in the lobby: a reload during an intro or a match would interrupt it.
function reloadInLobby() {
  const { room, playerToken, online } = useStore.getState();
  // Without a room yet, only a phone that has not joined is surely out of a match.
  // Not on line, a phone may have missed the start of a match.
  const isInLobby = room ? online && room.phase === 'lobby' : !playerToken && !location.pathname.startsWith('/host');
  if (!newBuild || !isReady || !isInLobby) return;
  // Once per build, so that a copy that cannot update does not reload forever.
  if (sessionStorage.getItem(RELOADED_KEY) === newBuild) return;
  sessionStorage.setItem(RELOADED_KEY, newBuild);
  location.reload();
}

function update(build: string) {
  // While this one was arriving, another may have been published.
  const isWanted = () => newBuild === build;
  fetchUpdate().then(
    () => {
      if (!isWanted()) return;
      isReady = true;
      reloadInLobby();
    },
    () => setTimeout(() => isWanted() && update(build), RETRY_MS),
  );
}

socket.on('server:version', (build) => {
  if (!build || build === __BUILD_ID__ || build === newBuild) return;
  newBuild = build;
  isReady = false;
  update(build);
});
// A moment later: a phone that comes back is on line an instant before it knows how the room is now.
useStore.subscribe(() => setTimeout(reloadInLobby));
