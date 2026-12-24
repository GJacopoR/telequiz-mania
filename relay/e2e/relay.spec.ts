import { startMatch } from '../../e2e/fixtures';
import { createSealer, toBytes } from '../../client/src/relay/crypto';
import { freshRoom, raw, TOKEN, wait } from './raw';
import { expect, note, Relay, roomOf, test } from './stage';

test('only the first host owns the room, and guests reach only the host', async ({ relay }) => {
  const room = freshRoom();
  expect((await raw(relay.port, room, 'guest')).closed).toBe(4004);
  const host = await raw(relay.port, room, 'host');
  // Before it claims the room, a host can do nothing.
  host.send({ t: 'claim', token: TOKEN });
  await wait(200);
  host.send({ to: [], save: 'sealed' });
  const [one, two] = [await raw(relay.port, room, 'guest'), await raw(relay.port, room, 'guest')];

  const thief = await raw(relay.port, room, 'host');
  thief.send({ t: 'claim', token: 'b'.repeat(43) });
  await wait(300);
  expect(thief).toMatchObject({ closed: 4003, frames: [] });

  one.send({ d: 'hello', to: [{ peers: [host.frames.at(-1).peer], d: 'forged' }], save: 'forged', who: true, replaced: host.frames.at(-1).peer });
  await wait(300);
  expect(host.frames.at(-1)).toMatchObject({ t: 'from', d: 'hello' });
  expect(two.frames).toEqual([{ t: 'ready', host: true }]);
  expect(two.closed).toBe(0);

  for (const junk of ['not json', '[1', 'null', JSON.stringify({ d: 'x'.repeat(5_000) })]) {
    const guest = await raw(relay.port, room, 'guest');
    guest.send(junk);
    await wait(200);
    expect(guest.closed).toBe(4000);
  }
  const again = await raw(relay.port, room, 'host');
  again.send({ t: 'claim', token: TOKEN });
  await wait(300);
  expect(again.frames[0]).toMatchObject({ t: 'ready', save: 'sealed' });
  expect(again.frames[0].guests).toHaveLength(2);
  expect(host.closed).toBe(4001);
});

test('a guest who knows the QR code cannot run the match', async ({ stage, relay }) => {
  const { host, link, anna } = await stage.party();
  const url = new URL(link);
  const [room, key] = [url.searchParams.get('r')!, url.hash.slice(3)];
  const up = await createSealer(toBytes(key), `${room} up`);
  const intruder = await raw(relay.port, room, 'guest');
  const { players } = await roomOf(host.page);
  for (const message of [
    ['host:join', [], 1],
    ['host:startGame', [], 2],
    ['host:removePlayer', [{ playerId: players[0].id }], 3],
    ['player:join', 'not a list', 4],
    ['player:resume', [{ playerToken: 'guess' }], 5],
    ['constructor', [], 6],
    [null, null, null],
    { length: 3 },
  ]) intruder.send({ d: await up.seal(JSON.stringify(message)) });
  intruder.send({ d: 'not sealed' });
  await wait(1_000);
  const down = await createSealer(toBytes(key), `${room} down`);
  const replies = await Promise.all(intruder.frames.filter((f) => f.d).map(async (f) => JSON.parse(await down.open(f.d))));
  // One greeting when it connects, and one refusal: nothing about the room.
  expect(replies).toEqual([['server:version', [null]], [null, [{ ok: false, error: 'INVALID_TOKEN' }], 5]]);
  expect(await roomOf(host.page)).toMatchObject({ phase: 'lobby', players });
  // The host still works after all that.
  await startMatch(host.page);
  await expect.poll(async () => (await roomOf(anna.page)).phase).toBe('playing');
});

test('the relay sleeps while devices stay connected', async ({ relay }) => {
  const room = freshRoom();
  const host = await raw(relay.port, room, 'host');
  host.send({ t: 'claim', token: TOKEN });
  const guest = await raw(relay.port, room, 'guest');
  const first = host.frames[0].instance;
  // Pings do not wake it.
  for (let i = 0; i < 3; i++) {
    await wait(10_000);
    guest.send('ping');
    host.send('ping');
  }
  await wait(12_000);
  guest.send({ d: 'after the nap' });
  await wait(500);
  expect(host.frames.at(-1)).toMatchObject({ t: 'from', d: 'after the nap' });
  const again = await raw(relay.port, room, 'host');
  again.send({ t: 'claim', token: TOKEN });
  await wait(300);
  expect(again.frames[0].guests).toHaveLength(1);
  expect(again.frames[0].instance).not.toBe(first);
  note(`sospensione: il relay si è addormentato (istanza ${first} -> ${again.frames[0].instance}) con host e ospite ancora collegati`);
});

test('everything is deleted when time is up', async ({}, info) => {
  const relay = new Relay(4600 + info.parallelIndex, { roomMs: 3_000, sweepMs: 500 });
  await relay.start();
  try {
    const room = freshRoom();
    const host = await raw(relay.port, room, 'host');
    host.send({ t: 'claim', token: TOKEN });
    await wait(200);
    host.send({ save: 'sealed' });
    const guest = await raw(relay.port, room, 'guest');
    await wait(4_000);
    expect([host.closed, guest.closed]).toEqual([4010, 4010]);
    expect((await raw(relay.port, room, 'guest')).closed).toBe(4004);
    const next = await raw(relay.port, room, 'host');
    next.send({ t: 'claim', token: 'c'.repeat(43) });
    await wait(300);
    expect(next.frames[0]).toMatchObject({ t: 'ready', save: null, guests: [] });
  } finally {
    await relay.stop();
  }
});
