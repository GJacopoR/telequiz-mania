import { Guest } from './guest';
import { LocalHost } from './host';
import type { RelaySocket } from './relay-socket';

export const createRelaySocket = (): RelaySocket => (location.pathname.startsWith('/host') ? new LocalHost() : new Guest());
