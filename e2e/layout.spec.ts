import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import threads from '../server/src/bank/filo.json' with { type: 'json' };
import phrases from '../server/src/bank/lettere.json' with { type: 'json' };
import questions from '../server/src/bank/quiz.json' with { type: 'json' };
import { DESKTOP, expectFits, HOST_SIZES, PORTRAIT, ROTATED } from './fit';
import { answer, answers, boardOf, button, callLetter, chooseLength, chooseScoring, expect, guess, guessPhrase, hiddenWord, joinTeam, phraseOf, REVEAL_TIMEOUT, startCatena, startFilo, startLettere, startMatch, test, threadOf, turnOn } from './fixtures';

const LONG_QUESTION = 'In che anno l’Italia ha vinto i Mondiali di calcio nella finale di Berlino?';
const LONG_OPTIONS = ['Michelangelo Buonarroti', 'La magnitudo dei terremoti', 'Pinguini Tattici Nucleari', 'Le sorelle Materassi'];

for (const presenter of [false, true]) {
  test(`host match screens fit, presenter ${presenter ? 'on' : 'off'}`, { tag: '@layout' }, async ({ game }) => {
    const host = await game.openHost();
    if (presenter) await turnOn(host, 'Presentatore');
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

for (const format of ['Partita', 'Torneo']) {
  test(`a lobby of eight fits on a TV without scrolling, with every name in full, ${format}`, { tag: '@layout' }, async ({ game }) => {
    const host = await game.openHost();
    const names = ['Zia Giuseppina', 'Nonno Ettore', 'Marco', 'Chiara', 'MARIA MADDALEN', 'Alessandro', 'Francesca', 'Mammamiachemmo'];
    await Promise.all(names.map((name) => game.join(host, name)));
    await host.getByRole('button', { name: format, exact: true }).click();
    const hidden = () =>
      host.evaluate(() =>
        [...document.querySelectorAll('ul li')].flatMap((chip) => {
          const list = chip.closest('.overflow-y-auto')!.getBoundingClientRect();
          const [box, name] = [chip.getBoundingClientRect(), chip.querySelector('span span')!];
          const isCut = box.bottom > list.bottom + 1 || name.scrollWidth > name.clientWidth + 1 || name.getBoundingClientRect().height > box.height;
          return isCut ? [chip.textContent] : [];
        }),
      );
    for (const mode of ['Solo', 'Squadre']) {
      await button(host, mode).click();
      await expect(host.getByRole('listitem').filter({ has: button(host, /^Rimuovi/) })).toHaveCount(8);
      for (const [width, height] of [...DESKTOP, [1366, 650]]) {
        await expectFits(host, `${format} ${mode}, eight players`, [[width, height]]);
        expect(await hidden(), `${mode} ${width}x${height}`).toEqual([]);
      }
    }
  });
}

test('screens without a time limit fit', { tag: '@layout' }, async ({ game }) => {
  const host = await game.openHost();
  await expectFits(host, 'lobby', [[390, 720], ...DESKTOP]);
  await host.setViewportSize({ width: 1366, height: 650 });
  await turnOn(host, 'Presentatore');
  const phone = await game.join(host, 'Zia Giuseppina');
  await chooseLength(host, 20);
  await expect(phone.getByText('20 domande · Senza tempo')).toBeVisible();
  await expectFits(phone, 'lobby', [...PORTRAIT, ...ROTATED]);
  await startMatch(host, 20);
  await expect(answers(phone)).toHaveCount(4);
  for (const page of [host, phone]) await page.getByRole('heading', { level: 1 }).evaluate((el, text) => (el.textContent = text), LONG_QUESTION);
  await answers(phone).locator('span:last-child').evaluateAll((els, texts) => els.forEach((el, i) => (el.textContent = texts[i])), LONG_OPTIONS);
  await expectFits(host, 'question', [[390, 720], ...HOST_SIZES]);
  await expectFits(phone, 'question', [...PORTRAIT, ...ROTATED]);
});

test('the quiz with the longest answers fits on the smallest TV, with Telio, also at the reveal', { tag: '@layout' }, async ({ game }) => {
  // The ones that came closest to the edge of their box, among all the questions.
  const widest = ['curiosita-557', 'curiosita-069', 'animali-001', 'animali-008', 'scienza-094'];
  const others = questions.map((q) => q.id).filter((id) => !widest.includes(id));
  expect(others).toHaveLength(questions.length - widest.length);
  await game.server.stop();
  writeFileSync(join(game.server.dataDir, 'blacklist.json'), JSON.stringify({ quiz: others, catena: [], filo: [] }));
  await game.server.start();
  const host = await game.openHost();
  await turnOn(host, 'Presentatore');
  await game.join(host, 'Anna');
  await startMatch(host);
  for (let i = 1; i <= widest.length; i++) {
    await expect(host.getByText(`Domanda ${i}/5`)).toBeVisible();
    const text = (await host.getByRole('heading', { level: 1 }).textContent())!;
    await expectFits(host, text, ROTATED);
    await button(host, 'Salta il tempo').click();
    await expect(button(host, 'Salta il tempo')).toHaveCount(0);
    await expectFits(host, `reveal of ${text}`, ROTATED);
    // On a slow computer it has already moved on by itself.
    if (i < widest.length && (await button(host, 'Prossima domanda').isVisible())) await button(host, 'Prossima domanda').click();
  }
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
    if (presenter) await turnOn(host, 'Presentatore');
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
    await turnOn(host, 'Presentatore');
    await button(host, mode).click();
    await turnOn(host, 'Automatico');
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
    if (presenter) await turnOn(host, 'Presentatore');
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

test('catena team screens fit in a race', { tag: '@layout' }, async ({ game }) => {
  const host = await game.openHost();
  await chooseScoring(host, 'Vince il primo');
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

// The threads of the bank that fill the solution most: by all their phrases, by one phrase, by one clue.
const FULLEST = [
  (t: Thread) => t.clues.map((c) => c.text).join('').length,
  (t: Thread) => Math.max(...t.clues.map((c) => c.text.length)),
  (t: Thread) => Math.max(...t.clues.map((c) => c.word.length)),
].flatMap((size) => [...threads].sort((a, b) => size(b) - size(a)).slice(0, 3));
type Thread = (typeof threads)[number];

const showSolution = (page: Page, thread: Thread) =>
  page.evaluate(({ clues }) => {
    document.querySelectorAll('[data-clue]').forEach((row, i) => {
      row.children[0].textContent = clues[i].word;
      row.children[1].firstChild!.textContent = `${clues[i].text} `;
      row.children[1].lastElementChild!.textContent = `(${clues[i].type})`;
    });
  }, thread);

for (const presenter of [false, true]) {
  test(`filo host screens fit, presenter ${presenter ? 'on' : 'off'}`, { tag: '@layout' }, async ({ game }) => {
    const host = await game.openHost();
    if (presenter) await turnOn(host, 'Presentatore');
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
    const smallest = [568, 250];
    for (const thread of new Set(FULLEST)) {
      await showSolution(host, thread);
      await expectFits(host, `solution of ${thread.word}`, [smallest]);
    }
    await stretchThread(host, true);
    await expectFits(host, 'reveal', HOST_SIZES.filter(([width]) => width !== smallest[0]));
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

// What is left of the screen above the keyboard: some phones shrink the page, others leave it as tall as before.
const KEYBOARD = [[320, 340, 340], [375, 330, 330], [390, 330, 330], [390, 664, 330], [667, 150, 150], [844, 160, 160]];

test('filo shows the longest real clues one per row, on the TV and above the keyboard of a phone', { tag: '@layout' }, async ({ game }) => {
  const longest = ['paglia', 'balena', 'primavera'];
  const others = threads.filter((t) => !longest.includes(t.id)).map((t) => t.id);
  await game.server.stop();
  writeFileSync(join(game.server.dataDir, 'blacklist.json'), JSON.stringify({ quiz: [], catena: [], filo: others }));
  await game.server.start();
  const host = await game.openHost();
  const phone = await game.join(host, 'Zia Giuseppina');
  await startFilo(host, 3);

  for (let i = 1; i <= longest.length; i++) {
    await expect(host.getByRole('heading', { name: `Parola ${i}/3` })).toBeVisible();
    await expect(phone.locator('[data-clue]')).toHaveCount(1);
    const clues = (await threadOf(phone)).clues.map((c) => c.word);
    for (let shown = 2; shown <= 5; shown++) {
      await button(host, 'Aiuto').click();
      for (const page of [host, phone]) await expect(page.getByLabel('Indizi', { exact: true }).locator('[data-clue]')).toHaveText(clues.slice(0, shown));
    }
    await expectFits(host, 'five clues', [[390, 720], ...HOST_SIZES]);
    await expectFits(phone, 'five clues', [...PORTRAIT, ...ROTATED]);

    await phone.getByLabel('La tua parola').focus();
    for (const [width, height, visible] of KEYBOARD) {
      await phone.setViewportSize({ width, height });
      for (const control of [phone.locator('[data-clue]').last(), phone.getByLabel('La tua parola'), button(phone, 'Invia')]) {
        const box = (await control.boundingBox())!;
        expect(box.y, `${width}x${height}`).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height, `${width}x${height}`).toBeLessThanOrEqual(visible);
      }
    }

    await host.setViewportSize({ width: 1366, height: 650 });
    await phone.setViewportSize({ width: 390, height: 720 });
    await button(host, 'Salta').click();
    await expect(phone.getByLabel('Indizi', { exact: true }).locator('[data-clue]')).toHaveText(clues);
    await Promise.all([expectFits(host, 'reveal', HOST_SIZES), expectFits(phone, 'feedback', [[320, 460], [390, 720], ...ROTATED])]);
    await host.setViewportSize({ width: 1366, height: 650 });
    if (i < longest.length) await button(host, 'Avanti').click();
  }
});

test('filo team screens fit in a race', { tag: '@layout' }, async ({ game }) => {
  const host = await game.openHost();
  await chooseScoring(host, 'Vince il primo');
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

// The longest words, the longest kind, three full rows, and the punctuation.
const WIDEST = ['tempi-supplementari', 'la-treccia-di-raperonzolo', 'finche-c-e-vita-c-e-speranza', 'tale-padre-tale-figlio', 'la-scoperta-dell-acqua-calda'];

for (const presenter of [false, true]) {
  test(`lettere screens fit with the widest phrases, presenter ${presenter ? 'on' : 'off'}`, { tag: '@layout' }, async ({ game }) => {
    test.slow();
    // Telio is only on the TV: once is enough for the phones.
    const phoneSizes = presenter ? [] : [...PORTRAIT, ...ROTATED];
    const others = phrases.filter((p) => !WIDEST.includes(p.id)).map((p) => p.id);
    expect(others).toHaveLength(phrases.length - WIDEST.length);
    await game.server.stop();
    writeFileSync(join(game.server.dataDir, 'blacklist.json'), JSON.stringify({ quiz: [], catena: [], filo: [], lettere: others }));
    await game.server.start();
    const host = await game.openHost();
    if (presenter) await turnOn(host, 'Presentatore');
    const phone = await game.join(host, 'Zia Giuseppina');
    const other = await game.join(host, 'Marco');
    await startLettere(host);

    for (let i = 1; i <= WIDEST.length; i++) {
      await expect(host.getByRole('heading', { name: `Frase ${i}/5` })).toBeVisible();
      if (i === 1) {
        await callLetter(phone, 'R');
        await Promise.all([expectFits(host, 'call', [[844, 330], [1024, 700]]), expectFits(phone, 'called', [[320, 460], [568, 250]])]);
        await phone.setViewportSize({ width: 390, height: 720 });
        await host.setViewportSize({ width: 1366, height: 650 });
        await callLetter(other, 'S');
      } else await button(host, 'Salta').click();
      const text = await phraseOf(host);
      await guessPhrase(phone, 'una frase sbagliatissima');
      await expect(phone.getByText('Errori 1/12 · −100')).toBeVisible();
      await expect(boardOf(phone)).toBeVisible();
      await Promise.all([expectFits(host, `board of ${text}`, [[390, 720], ...HOST_SIZES]), expectFits(phone, `board of ${text}`, phoneSizes)]);

      await phone.getByLabel('La tua frase').focus();
      for (const [width, height, visible] of presenter ? [] : KEYBOARD) {
        await phone.setViewportSize({ width, height });
        for (const control of [boardOf(phone), phone.getByLabel('La tua frase'), button(phone, 'Invia')]) {
          const box = (await control.boundingBox())!;
          expect(box.y, `${width}x${height}`).toBeGreaterThanOrEqual(0);
          expect(box.y + box.height, `${width}x${height}`).toBeLessThanOrEqual(visible);
        }
      }
      await phone.setViewportSize({ width: 390, height: 720 });
      await host.setViewportSize({ width: 1366, height: 650 });
      await button(host, 'Salta').click();
      await expect(host.getByRole('img', { name: text.toUpperCase(), exact: true })).toBeVisible();
      await Promise.all([expectFits(host, `solution ${text}`, [[568, 250], [1024, 700]]), expectFits(phone, `feedback ${text}`, [[320, 460], [568, 250]])]);
      await phone.setViewportSize({ width: 390, height: 720 });
      await host.setViewportSize({ width: 1366, height: 650 });
      // On a slow computer it has already moved on by itself.
      if (i < WIDEST.length && (await button(host, 'Avanti').isVisible())) await button(host, 'Avanti').click();
    }
  });
}

test('lettere call pad fits in both orientations', { tag: '@layout' }, async ({ game }) => {
  const host = await game.openHost();
  const phone = await game.join(host, 'Zia Giuseppina');
  await game.join(host, 'Marco');
  await startLettere(host);
  await expectFits(phone, 'call', [...PORTRAIT, ...ROTATED]);
});

test('lettere team screens fit in a race', { tag: '@layout' }, async ({ game }) => {
  const host = await game.openHost();
  await chooseScoring(host, 'Vince il primo');
  await button(host, 'Squadre').click();
  const phone = await game.join(host, 'Zia Giuseppina');
  await joinTeam(phone, 'Squadra Turchese');
  const other = await game.join(host, 'Marco');
  await joinTeam(other, 'Squadra Fucsia');
  await startLettere(host);
  await button(host, 'Salta').click();
  await button(phone, 'Fermo!').click();
  await expect(phone.getByLabel('La tua frase')).toBeFocused();
  await expectFits(host, 'stopped', [[390, 720], ...HOST_SIZES]);
  await guessPhrase(phone, 'una frase sbagliatissima');
  await expect(phone.getByText(/^Errore: −100 punti/)).toBeVisible();
  await expectFits(phone, 'waiting', [...PORTRAIT, ...ROTATED]);
  await button(host, 'Salta').click();
  await expect(phone.getByText('Nessuna squadra ha indovinato')).toBeVisible();
  await expectFits(phone, 'feedback', [[320, 460], [390, 720], ...ROTATED]);
});

for (const { name, start, length } of [
  { name: 'quiz', start: startMatch, length: 15 },
  { name: 'untimed quiz', start: startMatch, length: 20 },
  { name: 'catena', start: startCatena, length: 15 },
  { name: 'filo', start: startFilo, length: 8 },
  { name: 'lettere', start: startLettere, length: 8 },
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

for (const { name, start, wordOf } of [
  { name: 'catena', start: startCatena, wordOf: hiddenWord },
  { name: 'filo', start: startFilo, wordOf: async (phone: Page) => (await threadOf(phone)).word },
]) {
  test(`${name} team feedback fits when everyone answers`, { tag: '@layout' }, async ({ game }) => {
    const host = await game.openHost();
    await button(host, 'Squadre').click();
    const phone = await game.join(host, 'Zia Giuseppina');
    await joinTeam(phone, 'Squadra Turchese');
    const other = await game.join(host, 'Marco');
    await joinTeam(other, 'Squadra Fucsia');
    await start(host);
    const hidden = await wordOf(phone);
    for (const [i, word] of ['prima', 'seconda'].entries()) {
      await guess(phone, word);
      await expect(phone.getByText(`Errori ${i + 1}/12`)).toBeVisible();
      // The server refuses faster guesses.
      await phone.waitForTimeout(600);
    }
    await guess(phone, hidden);
    await expect(phone.getByText('Indovinato!')).toBeVisible();
    await button(host, 'Salta').click();
    await expect(phone.getByText(/2 errori: −[12]00$/)).toBeVisible();
    await expect(other.getByText('Squadra: +0 pt')).toBeVisible();
    // The next word would come by itself: the screens stay as they are.
    for (const page of [phone, other]) await page.context().setOffline(true);
    await expectFits(phone, 'found', [...PORTRAIT, ...ROTATED]);
    await expectFits(other, 'missed', [[320, 460], [390, 720], ...ROTATED]);
  });
}

test('telio intro screens fit, with the longest opening', { tag: '@layout' }, async ({ game }) => {
  const host = await game.openHost();
  await chooseScoring(host, 'Vince il primo');
  await turnOn(host, 'Presentatore');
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
