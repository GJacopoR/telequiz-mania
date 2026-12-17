import type { Page } from '@playwright/test';
import { answer, answers, button, expect, joinTeam, startCatena, startMatch, test } from './fixtures';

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
    for (const el of document.querySelectorAll('p')) {
      const isHidden = el.clientWidth <= 1;
      if (!isHidden && el.scrollWidth > el.clientWidth + 1) problems.push(`text "${el.textContent!.slice(0, 30)}" is wider than its box`);
    }
    for (const tile of document.querySelectorAll('p[role=img] > span')) {
      if (tile.scrollWidth > tile.clientWidth + 1) problems.push(`letter "${tile.textContent}" spills out of its tile`);
    }
    const status = [...document.querySelectorAll('header [role=timer], header [data-team]')];
    for (const el of status) {
      const a = el.getBoundingClientRect();
      for (const button of document.querySelectorAll('header button')) {
        const b = button.getBoundingClientRect();
        const isCovered = a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        if (isCovered) problems.push(`"${el.textContent}" is under "${button.getAttribute('aria-label') ?? button.textContent}"`);
      }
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

for (const presenter of [false, true]) {
  test(`team host screens fit, presenter ${presenter ? 'on' : 'off'}`, async ({ game }) => {
    const host = await game.openHost();
    if (presenter) await button(host, 'Presentatore: OFF').click();
    await button(host, 'Squadre').click();
    const phone = await game.join(host, 'Zia Giuseppina');
    await joinTeam(phone, 'Squadra Fucsia');
    for (const name of ['Nonno Ettore', 'Marco', 'Chiara']) await game.join(host, name);
    await expectFits(host, 'lobby', [[1024, 700], [1280, 600], [1366, 650], [1920, 1080]]);
    await startMatch(host);
    await expectFits(host, 'question', [[390, 720], ...HOST_SIZES]);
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
    await expect(host.getByRole('heading', { name: 'MVP' })).toBeVisible();
    await expectFits(host, 'podium', HOST_SIZES);
    await host.setViewportSize({ width: 390, height: 720 });
    for (const name of ['Torna alla lobby', 'Gioca ancora']) await button(host, name).click({ trial: true });
  });
}

test('team player screens fit in both orientations', async ({ game }) => {
  const host = await game.openHost();
  await button(host, 'Squadre').click();
  const phone = await game.join(host, 'Zia Giuseppina');
  await joinTeam(phone, 'Squadra Turchese');
  const other = await game.join(host, 'Marco');
  await joinTeam(other, 'Squadra Fucsia');
  await expectFits(phone, 'team choice', [...PORTRAIT, ...ROTATED]);
  await phone.setViewportSize({ width: 320, height: 460 });
  await expect(button(phone, 'Squadra Fucsia')).toBeInViewport({ ratio: 0.95 });

  await startMatch(host);
  await expect(answers(phone)).toHaveCount(4);
  await expectFits(phone, 'question', [...PORTRAIT, ...ROTATED]);
  await answer(phone, 'right');
  await answer(other, 'wrong');
  await expect(phone.getByText(/^Squadra: \+/)).toBeVisible();
  await expectFits(phone, 'feedback', [...PORTRAIT, ...ROTATED]);

  for (let i = 2; i <= 5; i++) {
    await button(host, 'Prossima domanda').click();
    await expect(host.getByText(`Domanda ${i}/5`)).toBeVisible();
    await button(host, 'Salta il tempo').click();
  }
  await button(host, 'Vai al podio').click();
  await expect(phone.getByText('Avete vinto!')).toBeVisible();
  await expectFits(phone, 'final', [...PORTRAIT, ...ROTATED]);
});

const DESKTOP = [[1024, 700], [1280, 600], [1366, 650], [1920, 1080]];

for (const mode of ['Solo', 'Squadre']) {
  test(`tournament screens fit, ${mode}`, async ({ game }) => {
    test.setTimeout(90_000);
    const host = await game.openHost();
    await button(host, 'Presentatore: OFF').click();
    await button(host, mode).click();
    await button(host, 'Automatico: OFF').click();
    await expectFits(host, 'lobby', DESKTOP);
    await button(host, 'Torneo').click();
    const phone = await game.join(host, 'Zia Giuseppina');
    for (const name of ['Nonno Ettore', 'Marco', 'Chiara']) await game.join(host, name);
    await expectFits(host, 'lineup of 3', DESKTOP);
    for (let i = 0; i < 2; i++) await button(host, 'Aggiungi gioco').click();
    await expect(button(host, /Cambia gioco/)).toHaveCount(5);
    await expectFits(host, 'lineup of 5', [[390, 720], ...DESKTOP]);
    await expectFits(phone, 'waiting', [...PORTRAIT, ...ROTATED]);
    await host.setViewportSize({ width: 1366, height: 650 });
    for (let i = 5; i > 2; i--) {
      await button(host, `Togli il gioco ${i - 1}`).click();
      await expect(button(host, /Cambia gioco/)).toHaveCount(i - 1);
    }
    await button(host, 'Inizia torneo').click();

    for (const step of ['standings', 'final']) {
      for (let i = 1; i <= 5; i++) {
        await expect(host.getByText(`${i}/5`, { exact: true })).toBeVisible();
        if (step === 'standings') await answer(phone, 'right');
        await button(host, /^Salta/).click();
        await button(host, /^(Prossima domanda|Vai al podio|Avanti)$/).click();
      }
      await expectFits(host, `game podium before ${step}`, HOST_SIZES);
      await expectFits(phone, `game podium before ${step}`, [...PORTRAIT, ...ROTATED]);
      await button(host, 'Classifica del torneo').click();
      await expect(button(host, /^(Prossimo gioco|Nuovo torneo)$/)).toBeVisible();
      await expectFits(host, step, [[390, 720], ...HOST_SIZES]);
      await expectFits(phone, step, [...PORTRAIT, ...ROTATED]);
      await host.setViewportSize({ width: 1366, height: 650 });
      if (step === 'standings') await button(host, 'Prossimo gioco').click();
    }
  });
}

// Shows the longest words the bank allows, with the widest letters.
const stretchWord = (page: Page, letters: number) =>
  page.evaluate((count) => {
    const [before, after] = document.querySelectorAll('[data-word]');
    before.textContent = 'Compleanno';
    after.textContent = 'Cappuccetto';
    const tiles = [...document.querySelectorAll('p[role=img]')].find((el) => el.getClientRects().length > 0)!;
    while (tiles.children.length > count) tiles.lastElementChild!.remove();
    while (tiles.children.length < count) tiles.append(tiles.lastElementChild!.cloneNode(true));
    for (const tile of tiles.children) tile.textContent = 'M';
  }, letters);

for (const presenter of [false, true]) {
  test(`catena host screens fit, presenter ${presenter ? 'on' : 'off'}`, async ({ game }) => {
    const host = await game.openHost();
    if (presenter) await button(host, 'Presentatore: OFF').click();
    await game.join(host, 'Zia Giuseppina');
    await expectFits(host, 'lobby', [[1024, 700], [1280, 600], [1366, 650], [1920, 1080]]);
    await host.setViewportSize({ width: 1366, height: 650 });
    await startCatena(host);
    await expectFits(host, 'word with one letter', HOST_SIZES);
    await stretchWord(host, 7);
    await expectFits(host, 'word with all letters', HOST_SIZES);

    await button(host, 'Salta').click();
    await expect(button(host, 'Avanti')).toBeVisible();
    await host.evaluate(() => {
      for (const el of document.querySelectorAll('p[class*=animate-pop]')) {
        el.firstChild!.textContent = 'la goccia che fa traboccare il vaso ';
        el.lastElementChild!.textContent = '(parola composta)';
      }
    });
    await stretchWord(host, 10);
    await expectFits(host, 'reveal', HOST_SIZES);
    await expect(button(host, 'Avanti'), 'the reveal ended before every size was checked').toBeVisible();
  });
}

test('catena team screens fit', async ({ game }) => {
  const host = await game.openHost();
  await button(host, 'Squadre').click();
  const phone = await game.join(host, 'Zia Giuseppina');
  await joinTeam(phone, 'Squadra Turchese');
  const other = await game.join(host, 'Marco');
  await joinTeam(other, 'Squadra Fucsia');
  await startCatena(host);
  for (const word of ['precipitevolissimevolmente', 'straordinariamente', 'sbagliatissimamente']) {
    await phone.getByLabel('La tua parola').fill(word);
    await button(phone, 'Invia').click();
    await expect(phone.getByText(`Già provate: ${word}`)).toBeVisible();
    // The server refuses faster guesses.
    await phone.waitForTimeout(500);
  }
  await stretchWord(phone, 7);
  await stretchWord(host, 7);
  await expectFits(phone, 'word', [...PORTRAIT, ...ROTATED]);
  await expectFits(host, 'word', [[390, 720], ...HOST_SIZES]);

  await button(host, 'Salta').click();
  await expect(phone.getByText('Nessuna squadra ha indovinato')).toBeVisible();
  await expectFits(phone, 'feedback', [[320, 460], [390, 720], ...ROTATED]);
});

test('catena player screens fit, even above an open keyboard', async ({ game }) => {
  const host = await game.openHost();
  const phone = await game.join(host, 'Zia Giuseppina');
  await startCatena(host);
  await expect(phone.getByLabel('La tua parola')).toBeVisible();
  await phone.getByLabel('La tua parola').fill('sbagliatissimamente');
  await button(phone, 'Invia').click();
  await expect(phone.getByText('Errori 1/12')).toBeVisible();
  await stretchWord(phone, 7);
  await expectFits(phone, 'word', [...PORTRAIT, ...ROTATED]);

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
