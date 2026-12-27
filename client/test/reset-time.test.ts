import { afterEach, expect, test } from 'vitest';
import { resetTime } from '../src/relay/reset';

const zone = process.env.TZ;

afterEach(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

// The free quota starts again at 00:00 UTC. The screens say it on the clock of the device.
test.each([
  ['Europe/Rome', 'winter', '2026-12-23T18:00:00Z', '01:00'],
  ['Europe/Rome', 'summer', '2027-07-15T18:00:00Z', '02:00'],
  ['Europe/Rome', 'winter, a minute before', '2026-12-23T23:59:00Z', '01:00'],
  ['Europe/Rome', 'summer, right after', '2027-07-15T00:00:00Z', '02:00'],
  // The clocks change at 01:00 UTC, an hour after the quota: that evening the old hour still counts.
  ['Europe/Rome', 'the evening before summer time', '2027-03-27T20:00:00Z', '01:00'],
  ['Europe/Rome', 'the first evening of summer time', '2027-03-28T18:00:00Z', '02:00'],
  ['Europe/Rome', 'the evening before winter time', '2026-10-24T20:00:00Z', '02:00'],
  ['Europe/Rome', 'the first evening of winter time', '2026-10-25T18:00:00Z', '01:00'],
  ['Europe/London', 'winter', '2026-12-23T18:00:00Z', '00:00'],
  ['America/New_York', 'summer', '2027-07-15T18:00:00Z', '20:00'],
])('the quota starts again: %s, %s', (timeZone, _when, now, expected) => {
  process.env.TZ = timeZone;
  expect(resetTime(new Date(now))).toBe(expected);
});
