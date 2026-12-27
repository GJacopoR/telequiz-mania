import worker, { Doorman, RelayRoom as Real, type Env } from '../src/worker';

// The free quotas do not exist on this computer. This entry point fails as Cloudflare might when one is over.
// The documentation says only that operations "may fail with an error": hence more than one way.
type Failure = 'none' | 'writes' | 'mute' | 'throws' | 'unknown';
let failure: Failure = 'none';

const fail = () => {
  if (failure === 'unknown') throw new Error('Words that nobody has seen before.');
  throw new Error('Exceeded allowed duration in Durable Objects free tier.');
};
const isStopped = () => failure === 'mute' || failure === 'throws' || failure === 'unknown';

export { Doorman };

export class RelayRoom extends Real {
  async isAwake() {
    return isStopped() ? fail() : super.isAwake();
  }

  async fetch(request: Request) {
    return isStopped() ? fail() : super.fetch(request);
  }

  async webSocketMessage(socket: WebSocket, data: string | ArrayBuffer) {
    if (failure === 'mute') return;
    if (isStopped()) fail();
    return super.webSocketMessage(socket, data);
  }

  protected async attempt(write: () => Promise<unknown>) {
    return super.attempt(failure === 'writes' ? () => Promise.reject(new Error('Exceeded allowed rows written in Durable Objects free tier.')) : write);
  }
}

export default {
  fetch(request: Request, env: Env) {
    const { pathname, searchParams } = new URL(request.url);
    if (pathname !== '/relay/fail') return worker.fetch(request, env);
    failure = searchParams.get('how') as Failure;
    return new Response(failure);
  },
};
