import type { Page } from '@playwright/test';
import { answer, answers, button, expect, hiddenWord, startCatena, startMatch, test } from './fixtures';

// Rotated phones lose height to the browser bars.
const ROTATED = [[844, 330], [667, 310], [568, 250]];
const HOST_SIZES = [...ROTATED, [1024, 700], [1280, 600], [1366, 650], [1920, 1080]];
const PORTRAIT = [[320, 460], [360, 560], [375, 560], [390, 720]];

const LONG_QUESTION = 'In che anno l’Italia ha vinto i Mondiali di calcio nella finale di Berlino?';
const LONG_OPTIONS = ['Michelangelo Buonarroti', 'La magnitudo dei terremoti', 'Pinguini Tattici Nucleari', 'Le sorelle Materassi'];

const findProblems = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, scrollHeight } = document.documentElement;
    const problems: string[] = [];
    if (scrollWidth > innerWidth) problems.push(`scrolls sideways by ${scrollWidth - innerWidth}px`);
    if (innerWidth > innerHeight && scrollHeight > innerHeight) problems.push(`scrolls by ${scrollHeight - innerHeight}px`);
    for (const el of document.querySelectorAll('button, header, h1, ol, input, [data-word], [role=img], [role=timer]')) {
      const { left, right, top, bottom, width } = el.getBoundingClientRect();
      const name = `${el.tagName} "${(el.getAttribute('aria-label') ?? el.textContent)!.slice(0, 30)}"`;
      if (width === 0) continue;
      if (left < -1 || right > innerWidth + 1) problems.push(`${name} is cut off sideways`);
      if (innerWidth > innerHeight && (top < -1 || bottom > innerHeight + 1)) problems.push(`${name} is cut off`);
    }
    for (const el of document.querySelectorAll('button')) {
      const { width, height } = el.getBoundingClientRect();
      const name = `button "${el.textContent!.slice(0, 30)}"`;
      if (Math.round(width) < 48 || Math.round(height) < 48) problems.push(`${name} is only ${width}x${height}`);
    }
    for (const el of document.querySelectorAll('button, li > div')) {
      const overflows = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
      if (overflows) problems.push(`"${el.textContent!.slice(0, 30)}" does not fit in its box`);
    }
    const row = [...document.querySelectorAll('[data-word], p[role=img]')].filter((el) => el.getClientRects().length > 0);
    row.slice(1).forEach((el, i) => {
      const [a, b] = [row[i].getBoundingClientRect(), el.getBoundingClientRect()];
      if (a.bottom > b.top + 1 && a.right > b.left + 1) problems.push(`"${row[i].textContent}" overlaps "${el.textContent}"`);
    });
    return problems;
  });

async function expectFits(page: Page, step: string, sizes: number[][]) {
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => findProblems(page), { message: `${step} at ${width}x${height}` }).toEqual([]);
  }
}

for (const presenter of [false, true]) {
  test(`host match screens fit, presenter ${presenter ? 'on' : 'off'}`, async ({ game }) => {
    const host = await game.openHost();
    if (presenter) await button(host, 'Presentatore: OFF').click();
    const phone = await game.join(host, 'Zia Giuseppina');
    for (const name of ['Nonno Ettore', 'Marco', 'Chiara']) await game.join(host, name);
    await startMatch(host);

    const title = host.getByRole('heading', { level: 1 });
    const original = await title.textContent();
    await title.evaluate((el, text) => (el.textContent = text), LONG_QUESTION);
    await expectFits(host, 'question', HOST_SIZES);
    await title.evaluate((el, text) => (el.textContent = text), original!);

    await answer(phone, 'right');
    await button(host, 'Salta il tempo').click();
    await expect(button(host, 'Prossima domanda')).toBeVisible();
    await expectFits(host, 'reveal', HOST_SIZES);
    await expect(host.getByRole('heading', { name: 'Classifica' })).toBeVisible();
    await expectFits(host, 'leaderboard', HOST_SIZES);

    for (let i = 2; i <= 5; i++) {
      await button(host, 'Prossima domanda').click();
      await expect(host.getByText(`Domanda ${i}/5`)).toBeVisible();
      await button(host, 'Salta il tempo').click();
    }
    await button(host, 'Vai al podio').click();
    await expectFits(host, 'podium', HOST_SIZES);
  });
}

test('player match screens fit in both orientations', async ({ game }) => {
  const host = await game.openHost();
  const phone = await game.join(host, 'Zia Giuseppina');
  await startMatch(host);
  await expect(answers(phone)).toHaveCount(4);

  const original = await phone.getByRole('heading', { level: 1 }).textContent();
  const setTexts = (question: string, options: string[]) =>
    phone.evaluate(
      ([q, ...o]) => {
        document.querySelector('h1')!.textContent = q;
        document.querySelectorAll('button[aria-pressed] > span:last-child').forEach((el, i) => (el.textContent = o[i]));
      },
      [question, ...options],
    );
  const options = await answers(phone).locator('span:last-child').allTextContents();
  await setTexts(LONG_QUESTION, LONG_OPTIONS);
  await expectFits(phone, 'question', [...PORTRAIT, ...ROTATED]);
  await setTexts(original!, options);

  await answer(phone, 'right');
  await expect(phone.getByRole('heading', { name: 'Risposta esatta!' })).toBeVisible();
  await expectFits(phone, 'feedback', [...PORTRAIT, ...ROTATED]);

  for (let i = 2; i <= 5; i++) {
    await button(host, 'Prossima domanda').click();
    await expect(host.getByText(`Domanda ${i}/5`)).toBeVisible();
    await button(host, 'Salta il tempo').click();
  }
  await button(host, 'Vai al podio').click();
  await expect(phone.getByText('Posizione finale')).toBeVisible();
  await expectFits(phone, 'final', [...PORTRAIT, ...ROTATED]);
});

// Shows the longest words the bank allows.
const stretchLink = (page: Page) =>
  page.evaluate(() => {
    const [before, after] = document.querySelectorAll('[data-word]');
    before.textContent = 'Halloween';
    after.textContent = 'Scherzetto';
    const tiles = document.querySelector('p[role=img][aria-label^="Parola"]')!;
    while (tiles.children.length < 10) tiles.append(tiles.lastElementChild!.cloneNode(true));
  });

for (const presenter of [false, true]) {
  test(`catena host screens fit, presenter ${presenter ? 'on' : 'off'}`, async ({ game }) => {
    const host = await game.openHost();
    if (presenter) await button(host, 'Presentatore: OFF').click();
    const phone = await game.join(host, 'Zia Giuseppina');
    await expectFits(host, 'lobby', [[1024, 700], [1280, 600], [1366, 650], [1920, 1080]]);
    await host.setViewportSize({ width: 1366, height: 650 });
    await startCatena(host);
    await expect(host.getByRole('listitem').first()).toBeVisible();
    await stretchLink(host);
    await expectFits(host, 'link', HOST_SIZES);

    await hiddenWord(phone);
    await button(host, 'Salta').click();
    await expect(button(host, 'Avanti')).toBeVisible();
    for (const size of HOST_SIZES.slice(0, 3)) await expectFits(host, 'reveal', [size]);
  });
}

test('catena player screens fit, even above an open keyboard', async ({ game }) => {
  const host = await game.openHost();
  const phone = await game.join(host, 'Zia Giuseppina');
  await startCatena(host);
  await stretchLink(phone);
  await expectFits(phone, 'link', [...PORTRAIT, ...ROTATED]);

  // What is left of the screen above the keyboard, which browsers under test cannot open.
  await phone.getByLabel('La tua parola').focus();
  for (const [width, height] of [[320, 340], [375, 330], [390, 330], [667, 150], [844, 160]]) {
    await phone.setViewportSize({ width, height });
    const [input, send] = [phone.getByLabel('La tua parola'), button(phone, 'Invia')];
    for (const control of [phone.locator('[data-word=before]'), phone.locator('[data-word=after]'), input, send]) {
      const box = (await control.boundingBox())!;
      expect(box.y, `${width}x${height}`).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, `${width}x${height}`).toBeLessThanOrEqual(height);
    }
    for (const control of [input, send]) expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  }
});
