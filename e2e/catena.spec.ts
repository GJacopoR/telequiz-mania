import { button, expect, guess, hiddenWord, startCatena, startMatch, test } from './fixtures';

test('a full catena match, then a quiz in the same room', async ({ game }) => {
  const host = await game.openHost();
  await expect(button(host, /Prossimamente/)).toHaveCount(3);
  const anna = await game.join(host, 'Anna');
  const bruno = await game.join(host, 'Bruno');
  await startCatena(host);

  const podium = host.getByRole('heading', { name: 'Podio finale' });
  const nextChain = button(host, 'Prossima catena');
  let links = 0;
  while (!(await podium.isVisible())) {
    const word = await hiddenWord(anna);
    await guess(anna, word.toUpperCase());
    await expect(anna.getByRole('status')).toContainText('Indovinato!');
    await expect(host.getByText('Indovinato: 1/2')).toBeVisible();
    await guess(bruno, 'sbagliata');
    await expect(bruno.getByRole('status')).toContainText('“sbagliata” non è la parola giusta');
    await expect(bruno.getByLabel('La tua parola')).toBeFocused();
    await button(host, 'Salta').click();

    await expect(anna.getByRole('heading', { name: `${word}!` })).toBeVisible();
    await expect(bruno.getByRole('heading', { name: `Era ${word}` })).toBeVisible();
    await expect(host.getByText('Indovinata da 1')).toBeVisible();
    await button(host, 'Avanti').click();
    links++;

    await expect(button(host, 'Salta').or(nextChain).or(podium)).toBeVisible();
    if (await nextChain.isVisible()) {
      await expect(host.getByRole('listitem').first()).toContainText('Anna');
      await nextChain.click();
    }
    await expect(button(host, 'Salta').or(podium)).toBeVisible();
    if (!(await podium.isVisible())) await expect(anna.getByLabel('La tua parola')).toBeVisible();
  }
  expect(links).toBeGreaterThanOrEqual(4);
  await expect(anna.getByText('1° su 2')).toBeVisible();

  await button(host, 'Torna alla lobby').click();
  await button(host, 'Quiz a risposta multipla').click();
  await startMatch(host);
  await expect(anna.getByText('Scegli la risposta').first()).toBeAttached();
});

test('the link is solved and advances by itself when everyone is right', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await startCatena(host);
  const before = await anna.locator('[data-word=before]').textContent();
  const after = await anna.locator('[data-word=after]').textContent();
  await guess(anna, await hiddenWord(anna));
  await expect(host.getByText('Indovinata da 1')).toBeVisible();
  await expect(anna.locator('[data-word=before]')).toHaveText(after!);
  expect(before).not.toBe(after);
});

test('hints show one more letter everywhere and can be asked once', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await startCatena(host);
  while ((await hiddenWord(anna)).length < 5) {
    await button(host, /^Termina/).click();
    await startCatena(host);
    await expect(anna.getByLabel('La tua parola')).toBeVisible();
  }
  const word = await hiddenWord(anna);
  const tiles = (shown: number) => `Parola di ${word.length} lettere che inizia per ${word.slice(0, shown).toUpperCase()}`;
  await expect(anna.getByRole('img', { name: tiles(1), exact: true })).toBeVisible();
  await button(host, 'Aiuto').click();
  await expect(anna.getByRole('img', { name: tiles(2), exact: true })).toBeVisible();
  await expect(host.getByRole('img', { name: tiles(2), exact: true })).toBeVisible();
  await expect(button(host, 'Aiuto')).toBeDisabled();
});

test('a reload keeps the solved word, or the open link', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  const bruno = await game.join(host, 'Bruno');
  await startCatena(host);
  const word = await hiddenWord(anna);
  await guess(anna, word);
  await expect(anna.getByRole('status')).toContainText('Indovinato!');
  await anna.reload();
  await expect(anna.getByRole('img', { name: word.toUpperCase(), exact: true })).toBeVisible();
  await bruno.reload();
  await guess(bruno, word);
  await expect(bruno.getByRole('heading', { name: `${word}!` })).toBeVisible();
});

test('the guess input does not trigger zoom or autocorrect on phones', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await startCatena(host);
  const input = anna.getByLabel('La tua parola');
  expect(await input.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  await expect(input).toHaveAttribute('autocorrect', 'off');
  await expect(input).toHaveAttribute('autocapitalize', 'none');
  await expect(input).toHaveAttribute('enterkeyhint', 'send');
});
