export const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// A device without the game's page, free to send anything.
export async function raw(port: number, room: string, as: 'host' | 'guest', ip?: string) {
  const socket = new WebSocket(`ws://localhost:${port}/relay/${room}?as=${as}`, { headers: { origin: `http://localhost:${port}`, ...(ip && { 'cf-connecting-ip': ip }) } } as any);
  const frames: any[] = [];
  const device = { frames, closed: 0, send: (frame: unknown) => socket.send(typeof frame === 'string' ? frame : JSON.stringify(frame)), close: () => socket.close() };
  socket.onmessage = ({ data }) => data !== 'pong' && frames.push(JSON.parse(data));
  socket.onclose = ({ code }) => (device.closed = code);
  await new Promise((resolve) => (socket.onopen = resolve));
  if (as === 'guest') socket.send('ping');
  await wait(200);
  return device;
}

export const TOKEN = 'a'.repeat(43);
export const freshRoom = () => crypto.randomUUID().replaceAll('-', '').slice(0, 16);

// A host that has shown its token.
export async function rawHost(port: number, room: string, ip?: string) {
  const host = await raw(port, room, 'host', ip);
  host.send({ t: 'claim', token: TOKEN });
  await wait(300);
  // A slow computer takes longer to let it in, or to close the door.
  for (let i = 0; i < 100 && host.frames.length === 0 && !host.closed; i++) await wait(50);
  return host;
}
