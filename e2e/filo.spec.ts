import type { Page } from '@playwright/test';
import { button, expect, guess, startFilo, test, threadOf } from './fixtures';

const slots = (page: Page) => page.getByRole('img', { name: /^Parola nascosta$|lettere/ });

test('a full match: one clue at a time, the length from the third, the first letter with the fifth, then the five phrases', async ({ game }) => {
  const host = await game.openHost();
  await expect(button(host, 'Il Filo Comune')).toBeVisible();
  const anna = await game.join(host, 'Anna');
  const bruno = await game.join(host, 'Bruno');
  await startFilo(host, 3);

  const thread = await threadOf(anna);
  const { word, clues } = thread;
  await expect(anna.locator('[data-clue]')).toHaveText([clues[0].word]);
  await expect(host.locator('[data-clue]')).toHaveText([clues[0].word]);
  await expect(slots(host)).toHaveAccessibleName('Parola nascosta');

  await button(host, 'Aiuto').click();
  await expect(anna.locator('[data-clue]')).toHaveCount(2);
  await button(host, 'Aiuto').click();
  for (const page of [host, anna]) await expect(slots(page)).toHaveAccessibleName(`${word.length} lettere`);
  await button(host, 'Aiuto').click();
  await button(host, 'Aiuto').click();
  for (const page of [host, anna]) {
    await expect(page.locator('[data-clue]')).toHaveText(clues.map((c) => c.word));
    await expect(slots(page)).toHaveAccessibleName(`${word.length} lettere, inizia per ${word[0].toUpperCase()}`);
  }
  await expect(button(host, 'Aiuto')).toBeDisabled();

  await guess(anna, 'sbagliatissima');
  await expect(anna.getByRole('status')).toHaveText('“sbagliatissima” non è giusta: il primo errore non costa punti.');
  await expect(anna.getByText('Errori 1/12', { exact: true })).toBeVisible();
  await anna.waitForTimeout(500);
  await guess(anna, 'risbagliata');
  await expect(anna.getByRole('status')).toHaveText('“risbagliata” non è giusta: −100 punti.');
  await expect(anna.getByText('Errori 2/12 · −100', { exact: true })).toBeVisible();
  // The server refuses faster guesses.
  await anna.waitForTimeout(500);
  await guess(anna, word.toUpperCase());
  await expect(anna.getByRole('status')).toContainText('Indovinato!');
  await expect(host.getByText('Indovinato: 1/2')).toBeVisible();
  await button(host, 'Salta').click();

  await expect(anna.getByRole('heading', { name: `${word}!` })).toBeVisible();
  await expect(anna.getByText('+300 pt')).toBeVisible();
  await expect(anna.getByText('con 5 indizi · 2 errori: −100')).toBeVisible();
  await expect(bruno.getByRole('heading', { name: `Era ${word}` })).toBeVisible();
  await expect(host.getByRole('img', { name: word.toUpperCase(), exact: true })).toBeVisible();
  for (const clue of clues) await expect(host.getByText(`${clue.text} (${clue.type})`)).toBeVisible();

  for (let i = 2; i <= 3; i++) {
    await button(host, 'Avanti').click();
    await expect(host.getByRole('heading', { name: `Parola ${i}/3` })).toBeVisible();
    await button(host, 'Salta').click();
  }
  await button(host, 'Avanti').click();
  await expect(host.getByRole('heading', { name: 'Podio finale' })).toBeVisible();
});

test('12 wrong guesses block the input until the next word', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await game.join(host, 'Bruno');
  await startFilo(host);
  for (let i = 0; i < 12; i++) {
    await guess(anna, `sbagliata${'x'.repeat(i)}`);
    await expect(anna.getByText(`Errori ${i + 1}/12`)).toBeVisible();
    await anna.waitForTimeout(500);
  }
  await expect(anna.getByLabel('La tua parola')).toBeDisabled();
  await expect(anna.getByText('Tentativi finiti!')).toBeVisible();
  await button(host, 'Salta').click();
  await button(host, 'Avanti').click();
  await expect(anna.getByLabel('La tua parola')).toBeEnabled();
});

test('the next word starts by itself when everyone is right', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await startFilo(host);
  await guess(anna, (await threadOf(anna)).word);
  await expect(host.getByRole('heading', { name: 'Parola 2/5' })).toBeVisible({ timeout: 12_000 });
});

test('the guess input does not trigger zoom or autocorrect on phones', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await startFilo(host);
  const input = anna.getByLabel('La tua parola');
  await expect(input).toHaveAttribute('autocorrect', 'off');
  await expect(input).toHaveAttribute('autocapitalize', 'none');
  expect(await input.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
});
