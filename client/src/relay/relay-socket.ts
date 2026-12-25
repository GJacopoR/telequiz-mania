// Speaks like the Socket.IO client, for the few calls that the pages make.
export abstract class RelaySocket {
  connected = false;
  private readonly listeners = new Map<string, Set<(...args: any[]) => void>>();

  abstract connect(): this;
  abstract disconnect(): this;
  // The last argument is the acknowledgement.
  abstract emit(event: string, ...args: unknown[]): this;

  on(event: string, listener: (...args: any[]) => void) {
    this.listeners.set(event, (this.listeners.get(event) ?? new Set()).add(listener));
    return this;
  }

  off(event: string, listener: (...args: any[]) => void) {
    this.listeners.get(event)?.delete(listener);
    return this;
  }

  timeout(ms: number) {
    // Here the acknowledgement takes the error first.
    const emit = (event: string, ...args: unknown[]) => {
      const ack = args.pop() as (error: Error | null, result?: unknown) => void;
      const timer = setTimeout(() => ack(new Error('operation has timed out')), ms);
      this.emit(event, ...args, (result: unknown) => {
        clearTimeout(timer);
        ack(null, result);
      });
    };
    return {
      emit,
      emitWithAck: (event: string, ...args: unknown[]) =>
        new Promise((resolve, reject) => emit(event, ...args, (error: Error | null, result: unknown) => (error ? reject(error) : resolve(result)))),
    };
  }

  protected fire(event: string, ...args: unknown[]) {
    for (const listener of [...(this.listeners.get(event) ?? [])]) listener(...args);
  }

  protected setConnected(isConnected: boolean) {
    if (this.connected === isConnected) return;
    this.connected = isConnected;
    this.fire(isConnected ? 'connect' : 'disconnect');
    if (isConnected) void this.checkVersion();
  }

  // The PC tells its build to whoever connects. Here the published one is in a file next to the page.
  private async checkVersion() {
    const published = await fetch('/version.json', { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
    if (published) this.fire('server:version', published.build);
  }
}
