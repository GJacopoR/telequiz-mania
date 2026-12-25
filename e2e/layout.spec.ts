import type { Page } from '@playwright/test';
import { DESKTOP, expectFits, HOST_SIZES, PORTRAIT, ROTATED } from './fit';
import { answer, answers, button, expect, joinTeam, REVEAL_TIMEOUT, startCatena, startFilo, startMatch, test } from './fixtures';

const LONG_QUESTION = 'In che anno l’Italia ha vinto i Mondiali di calcio nella finale di Berlino?';
const LONG_OPTIONS = ['Michelangelo Buonarroti', 'La magnitudo dei terremoti', 'Pinguini Tattici Nucleari', 'Le sorelle Materassi'];

for (const presenter of [false, true]) {
  test(`host match screens fit, presenter ${presenter ? 'on' : 'off'}`, { tag: '@layout' }, async ({ game }) => {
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
    await expect(host.getByRole('heading', { name: 'Classifica' })).toBeVisible({ timeout: REVEAL_TIMEOUT });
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

test('screens without a time limit fit', { tag: '@layout' }, async ({ game }) => {
  const host = await game.openHost();
  await expectFits(host, 'lobby', [[390, 720], ...DESKTOP]);
  await host.setViewportSize({ width: 1366, height: 650 });
  await button(host, 'Presentatore: OFF').click();
  const phone = await game.join(host, 'Zia Giuseppina');
  await button(host, '20 domande · Senza tempo').click();
  await expect(phone.getByText('20 domande · Senza tempo')).toBeVisible();
  await expectFits(phone, 'lobby', [...PORTRAIT, ...ROTATED]);
  await startMatch(host, 20);
  await expect(answers(phone)).toHaveCount(4);
  for (const page of [host, phone]) await page.getByRole('heading', { level: 1 }).evaluate((el, text) => (el.textContent = text), LONG_QUESTION);
  await answers(phone).locator('span:last-child').evaluateAll((els, texts) => els.forEach((el, i) => (el.textContent = texts[i])), LONG_OPTIONS);
  await expectFits(host, 'question', [[390, 720], ...HOST_SIZES]);
  await expectFits(phone, 'question', [...PORTRAIT, ...ROTATED]);
});

test('player match screens fit in both orientations', { tag: '@layout' }, async ({ game }) => {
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
  test(`team host screens fit, presenter ${presenter ? 'on' : 'off'}`, { tag: '@layout' }, async ({ game }) => {
    // Many fit checks, and a reveal that lasts 12 seconds when it has a curiosity.
    test.slow();
    const host = await game.openHost();
    if (presenter) await button(host, 'Presentatore: OFF').click();
    await button(host, 'Squadre').click();
    const phone = await game.join(host, 'Zia Giuseppina');
    await joinTeam(phone, 'Squadra Fucsia');
    for (const name of ['Nonno Ettore', 'Marco', 'Chiara']) await game.join(host, name);
    await expectFits(host, 'lobby', DESKTOP);
    await startMatch(host);
    await expectFits(host, 'question', [[390, 720], ...HOST_SIZES]);
    await answer(phone, 'right');
    await button(host, 'Salta il tempo').click();
    await expect(button(host, 'Prossima domanda')).toBeVisible();
    await expectFits(host, 'reveal', HOST_SIZES);
    await expect(host.getByRole('heading', { name: 'Classifica' })).toBeVisible({ timeout: REVEAL_TIMEOUT });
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

test('team player screens fit in both orientations', { tag: '@layout' }, async ({ game }) => {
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

for (const mode of ['Solo', 'Squadre']) {
  test(`tournament screens fit, ${mode}`, { tag: '@layout' }, async ({ game }) => {
    test.slow();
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
  test(`catena host screens fit, presenter ${presenter ? 'on' : 'off'}`, { tag: '@layout' }, async ({ game }) => {
    const host = await game.openHost();
    if (presenter) await button(host, 'Presentatore: OFF').click();
    await game.join(host, 'Zia Giuseppina');
    await expectFits(host, 'lobby', DESKTOP);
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

test('catena team screens fit', { tag: '@layout' }, async ({ game }) => {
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

test('catena player screens fit, even above an open keyboard', { tag: '@layout' }, async ({ game }) => {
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

// The longest clue and phrase in the bank, on every card, and a hidden word of ten wide letters.
const stretchThread = (page: Page, isReveal = false) =>
  page.evaluate((reveal) => {
    for (const card of document.querySelectorAll('[data-clue]')) {
      const [word, phrase] = card.children.length ? [...card.children] : [card];
      word.textContent = 'Spaventapasseri';
      if (reveal && phrase) phrase.firstChild!.textContent = 'i pulcini, la squadra di calcio dei più piccoli ';
    }
    const slots = [...document.querySelectorAll('p[role=img]')].find((el) => el.getClientRects().length > 0)!;
    while (slots.children.length > 10) slots.lastElementChild!.remove();
    while (slots.children.length < 10) slots.append(slots.lastElementChild!.cloneNode(true));
    for (const slot of slots.children) slot.textContent = 'M';
  }, isReveal);

for (const presenter of [false, true]) {
  test(`filo host screens fit, presenter ${presenter ? 'on' : 'off'}`, { tag: '@layout' }, async ({ game }) => {
    const host = await game.openHost();
    if (presenter) await button(host, 'Presentatore: OFF').click();
    await game.join(host, 'Zia Giuseppina');
    await startFilo(host);
    await stretchThread(host);
    await expectFits(host, 'first clue', HOST_SIZES);
    await host.setViewportSize({ width: 1366, height: 650 });
    for (let i = 0; i < 4; i++) await button(host, 'Aiuto').click();
    await expect(host.locator('[data-clue]')).toHaveCount(5);
    await stretchThread(host);
    await expectFits(host, 'five clues', HOST_SIZES);

    await button(host, 'Salta').click();
    await expect(button(host, 'Avanti')).toBeVisible();
    await stretchThread(host, true);
    await expectFits(host, 'reveal', HOST_SIZES);
    await expect(button(host, 'Avanti'), 'the reveal ended before every size was checked').toBeVisible();
  });
}

test('filo player screens fit, even above an open keyboard', { tag: '@layout' }, async ({ game }) => {
  const host = await game.openHost();
  const phone = await game.join(host, 'Zia Giuseppina');
  await game.join(host, 'Marco');
  await startFilo(host);
  for (let i = 0; i < 4; i++) await button(host, 'Aiuto').click();
  await expect(phone.locator('[data-clue]')).toHaveCount(5);
  await phone.getByLabel('La tua parola').fill('sbagliatissimamente');
  await button(phone, 'Invia').click();
  await expect(phone.getByText('Errori 1/12')).toBeVisible();
  await stretchThread(phone);
  await expectFits(phone, 'five clues', [...PORTRAIT, ...ROTATED]);

  // What is left of the screen above the keyboard, which browsers under test cannot open.
  await phone.getByLabel('La tua parola').focus();
  for (const [width, height] of [[320, 340], [375, 330], [390, 330], [667, 150], [844, 160]]) {
    await phone.setViewportSize({ width, height });
    const [input, send] = [phone.getByLabel('La tua parola'), button(phone, 'Invia')];
    for (const control of [phone.locator('[data-clue]').last(), phone.getByRole('img', { name: /lettere/ }), input, send]) {
      const box = (await control.boundingBox())!;
      expect(box.y, `${width}x${height}`).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, `${width}x${height}`).toBeLessThanOrEqual(height);
    }
  }

  await phone.setViewportSize({ width: 390, height: 720 });
  await button(host, 'Salta').click();
  await expect(phone.getByRole('heading', { name: /^Era / })).toBeVisible();
  await expectFits(phone, 'feedback', [[320, 460], [390, 720], ...ROTATED]);
});

test('filo team screens fit', { tag: '@layout' }, async ({ game }) => {
  const host = await game.openHost();
  await button(host, 'Squadre').click();
  const phone = await game.join(host, 'Zia Giuseppina');
  await joinTeam(phone, 'Squadra Turchese');
  const other = await game.join(host, 'Marco');
  await joinTeam(other, 'Squadra Fucsia');
  await startFilo(host);
  for (const word of ['precipitevolissimevolmente', 'straordinariamente', 'sbagliatissimamente']) {
    await phone.getByLabel('La tua parola').fill(word);
    await button(phone, 'Invia').click();
    await expect(phone.getByText(`Già provate: ${word}`)).toBeVisible();
    // The server refuses faster guesses.
    await phone.waitForTimeout(500);
  }
  await stretchThread(phone);
  await stretchThread(host);
  await expectFits(phone, 'clue', [...PORTRAIT, ...ROTATED]);
  await expectFits(host, 'clue', [[390, 720], ...HOST_SIZES]);

  await button(host, 'Salta').click();
  await expect(phone.getByText('Nessuna squadra ha indovinato')).toBeVisible();
  await expectFits(phone, 'feedback', [[320, 460], [390, 720], ...ROTATED]);
});

for (const { name, start, length } of [
  { name: 'quiz', start: startMatch, length: 15 },
  { name: 'untimed quiz', start: startMatch, length: 20 },
  { name: 'catena', start: startCatena, length: 15 },
  { name: 'filo', start: startFilo, length: 8 },
]) {
  test(`${name} host header fits on the last turn, with many players`, { tag: '@layout' }, async ({ game }) => {
    const host = await game.openHost();
    await game.join(host, 'Zia Giuseppina');
    await start(host, length);
    const counters = host.locator('header .text-gold');
    const longest = [`${length}/${length}`, '88/88'];
    await counters.evaluateAll((els, texts) => els.forEach((el, i) => (el.textContent = texts[i])), longest);
    await expectFits(host, 'last turn', HOST_SIZES);
    await expect(counters, 'the header changed before every size was checked').toHaveText(longest);
  });
}

test('telio intro screens fit, with the longest opening', { tag: '@layout' }, async ({ game }) => {
  const host = await game.openHost();
  await button(host, 'Presentatore: OFF').click();
  await button(host, 'Torneo').click();
  for (let i = 0; i < 2; i++) await button(host, 'Aggiungi gioco').click();
  await button(host, 'Squadre').click();
  const phone = await game.join(host, 'Zia Giuseppina');
  await joinTeam(phone, 'Squadra Fucsia');
  const other = await game.join(host, 'Marco');
  await joinTeam(other, 'Squadra Turchese');
  await host.evaluate(() => ((window as { speechMsPerChar?: number }).speechMsPerChar = 1_000));
  await button(host, 'Inizia torneo').click();
  await expect(host.getByText(/in cinque giochi/)).toBeVisible();
  await expectFits(host, 'opening', [[390, 720], ...HOST_SIZES]);
  await expect(phone.getByRole('heading', { name: 'Telio presenta la sfida' })).toBeVisible();
  await expectFits(phone, 'opening', [...PORTRAIT, ...ROTATED]);
});
