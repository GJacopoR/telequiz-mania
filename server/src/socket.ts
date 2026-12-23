import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@telequiz/shared';
import type { FlaggedItems } from './flagged-items';
import type { PlayedItems } from './played-items';
import { createRoomServer, type Peer } from './room-server';
import type { RoomStore } from './room-store';

// Connects the room to the devices on the Wi-Fi.
export function attachSocketServer(
  httpServer: HttpServer,
  getJoinUrl: (code: string) => string | null,
  savedRoom?: RoomStore,
  history?: PlayedItems,
  blacklist?: FlaggedItems,
  build: string | null = null,
) {
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    // Detects a phone in standby within ~18s.
    pingInterval: 10_000,
    pingTimeout: 8_000,
    // Leaves Vite's HMR WebSocket on the same port alone.
    destroyUpgrade: false,
  });
  const { room, open, receive, closed } = createRoomServer(getJoinUrl, savedRoom, history, blacklist, build);

  io.on('connection', (socket) => {
    const peer: Peer = {
      id: socket.id,
      send: (event, ...args) => socket.emit(event, ...args),
      close: () => socket.disconnect(true),
    };
    open(peer);
    // Never calls next: the room answers every message itself, unless the device is already gone.
    socket.use(([event, ...args]) => {
      if (socket.connected) receive(peer, event, args);
    });
    socket.on('disconnect', () => closed(peer));
  });

  return { io, room };
}
