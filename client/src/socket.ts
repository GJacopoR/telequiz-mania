import { useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@telequiz/shared';
import { createRelaySocket } from './relay/socket';

export const ACK_TIMEOUT = 3000;

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

// The build for the relay carries the same messages in another way. The PC keeps Socket.IO.
export const socket: GameSocket = import.meta.env.MODE === 'relay' ? (createRelaySocket() as unknown as GameSocket) : io({
  autoConnect: false,
  // Starts over HTTP: after standby an iPhone's WebSocket can hang for ever (WebKit bug 308073).
  transports: ['polling', 'websocket'],
  tryAllTransports: true,
  reconnectionDelay: 500,
  reconnectionDelayMax: 2000,
  timeout: 5000,
});

const reconnect = () => socket.disconnect().connect();

// Runs `handshake` on every connection and on wake-up, where it also reveals sockets that died in standby.
export function useConnection(handshake: () => Promise<void>) {
  useEffect(() => {
    const greet = () =>
      handshake().catch(() => {
        if (socket.connected) reconnect();
      });
    const wake = () => {
      if (document.visibilityState !== 'visible') return;
      if (socket.connected) greet();
      else reconnect();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) wake();
    };

    socket.on('connect', greet);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('online', wake);
    socket.connect();

    return () => {
      socket.off('connect', greet);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('online', wake);
      socket.disconnect();
    };
  }, [handshake]);
}
