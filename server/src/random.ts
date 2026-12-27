// From 0 to max - 1, all equally likely. Web Crypto, so that it also runs in a browser.
export function randomInt(max: number): number {
  // Values past the last multiple of `max` would favour the low numbers.
  const limit = 2 ** 32 - (2 ** 32 % max);
  const box = new Uint32Array(1);
  do crypto.getRandomValues(box);
  while (box[0] >= limit);
  return box[0] % max;
}
