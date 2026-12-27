import type { Page } from '@playwright/test';
import { answers, expect, startMatch, test } from './fixtures';

const scale = (page: Page) => page.evaluate(() => visualViewport!.scale);

test('two fingers and a double tap never zoom the page of a phone, which still scrolls', async ({ game, browserName }) => {
  const host = await game.openHost();
  const phone = await game.join(host, 'Anna');
  const home = await game.openPhone('/');
  const hostOnPhone = await game.openPhone('/host');

  if (browserName === 'webkit') {
    // Nothing can pinch here. Safari on an iPhone tells the page before it zooms, and the page refuses.
    for (const page of [phone, home, hostOnPhone]) {
      expect(await page.evaluate(() => document.body.dispatchEvent(new Event('gesturestart', { bubbles: true, cancelable: true })))).toBe(false);
    }
    return;
  }

  async function tryToZoom(page: Page) {
    const gestures = await page.context().newCDPSession(page);
    const middle = { x: 200, y: 300 };
    await gestures.send('Input.synthesizePinchGesture', { ...middle, scaleFactor: 2.5, relativeSpeed: 2_000 });
    expect(await scale(page)).toBe(1);
    await gestures.send('Input.synthesizeTapGesture', { x: 5, y: 5, tapCount: 2, duration: 30 });
    await page.waitForTimeout(400);
    expect(await scale(page)).toBe(1);
    return gestures;
  }
  await tryToZoom(phone);
  await tryToZoom(home);
  const gestures = await tryToZoom(hostOnPhone);
  await gestures.send('Input.synthesizeScrollGesture', { x: 200, y: 500, yDistance: -300, speed: 2_000 });
  expect(await hostOnPhone.evaluate(() => scrollY)).toBeGreaterThan(100);

  await startMatch(host);
  await expect(answers(phone)).toHaveCount(4);
  await tryToZoom(phone);
});
