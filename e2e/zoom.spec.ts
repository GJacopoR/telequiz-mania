import type { Page } from '@playwright/test';
import { answers, button, expect, startCatena, startFilo, startLettere, startMatch, test } from './fixtures';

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

for (const { name, start } of [
  { name: 'catena', start: startCatena },
  { name: 'filo', start: startFilo },
  { name: 'lettere', start: startLettere },
]) {
  test(`${name}: tapping the field moves and resizes nothing on a phone, nor does its keyboard`, async ({ game }) => {
    const host = await game.openHost();
    const phone = await game.join(host, 'Anna');
    const { width, height } = phone.viewportSize()!;
    await start(host);
    if (name === 'lettere') await button(host, 'Salta').click();
    // Several clues, so that the list has something to shrink.
    if (name === 'filo') for (let i = 0; i < 4; i++) await button(host, 'Aiuto').click();
    if (name === 'filo') await expect(phone.locator('[data-clue]')).toHaveCount(5);
    const field = phone.locator('input');
    await expect(field).toBeVisible();
    // The entrance animations.
    await phone.waitForTimeout(600);

    const layout = () =>
      phone.evaluate(() =>
        [...document.querySelectorAll('header > :nth-child(2), [data-clue], [data-word], [role=img], section, input, form button')].map((el) => {
          const { x, y, width, height } = el.getBoundingClientRect();
          return [x, y, width, height, parseFloat(getComputedStyle(el).fontSize)].map(Math.round).join(' ');
        }),
      );
    // The background alone, under everything else.
    const background = () => phone.screenshot({ clip: { x: 0, y: 345, width, height: 20 }, animations: 'disabled' });
    const [before, rays] = [await layout(), await background()];
    await field.tap();
    await expect(field).toBeFocused();
    expect(await layout(), 'after the tap').toEqual(before);
    // Android makes the page shorter. The second keyboard leaves less height than width.
    for (const left of [height * 0.6, width - 15]) {
      await phone.setViewportSize({ width, height: Math.round(left) });
      expect(await layout(), `with ${Math.round(left)} pixels above the keyboard`).toEqual(before);
      expect((await background()).equals(rays), `the background with ${Math.round(left)} pixels`).toBe(true);
    }
  });
}
