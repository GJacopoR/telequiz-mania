import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { answer, button, expect, guess, hiddenWord, readCode, startCatena, startFilo, startMatch, test, threadOf } from './fixtures';

// The PC mode must stay as it was before the online host (beta), which shares its pages and its rules.

const BUILD = join(import.meta.dirname, '../client/dist');

test('the lobby asks for the home Wi-Fi, and never mentions the online host', async ({ game }) => {
  const host = await game.openHost();
  const { host: address } = new URL(game.server.url);
  await expect(host.getByText('Stesso Wi-Fi della TV, oppure vai su')).toContainText(`${address}/play`);
  await expect(button(host, 'Copia il link')).toHaveCount(0);
  await expect(host.getByText('Beta')).toHaveCount(0);
  await expect(host.getByText('Internet')).toHaveCount(0);

  const home = await game.openPhone('/');
  await expect(home.getByRole('link', { name: /Schermo Host/ })).toBeVisible();
  await expect(home.getByText('Beta')).toHaveCount(0);

  // The store holds the player's token: only the trial environment shows it to the tests.
  const phone = await game.join(host, 'Anna');
  for (const page of [host, phone]) expect(await page.evaluate(() => 'telequiz' in window)).toBe(false);
  await expect(phone.locator('[data-diagnostics]')).toHaveCount(0);
});

test('the build carries nothing of the online host', () => {
  const files = ['index.html', 'sw.js', ...readdirSync(join(BUILD, 'assets')).filter((f) => f.endsWith('.js')).map((f) => join('assets', f))];
  expect(files.length).toBeGreaterThan(4);
  for (const file of files) {
    const text = readFileSync(join(BUILD, file), 'utf8');
    expect(text.match(/\/relay\/|telequiz:relay|AES-GCM|Serve Internet|isSaving/)?.[0], file).toBeUndefined();
  }
});

// Online only the Quiz does this. On the PC the match is in the server, and no game notices.
test('La Catena goes on when the TV reloads in the middle of a word', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await game.join(host, 'Bruno');
  const code = await readCode(host);
  await startCatena(host);
  const word = await hiddenWord(anna);
  const shown = await host.locator('[data-word]').allTextContents();
  await host.reload();
  await expect(host.getByRole('heading', { name: 'Parola 1/5' })).toBeVisible();
  await expect(host.locator('[data-word]')).toHaveText(shown);
  expect(await hiddenWord(anna)).toBe(word);
  await guess(anna, word);
  await expect(host.getByText('Indovinato: 1/2')).toBeVisible();
  await button(host, /^Termina/).click();
  expect(await readCode(host)).toBe(code);
});

test('Il Filo Comune goes on when the TV reloads in the middle of a word', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await game.join(host, 'Bruno');
  await startFilo(host);
  const thread = await threadOf(host);
  await host.reload();
  await expect(host.getByRole('heading', { name: 'Parola 1/5' })).toBeVisible();
  expect((await threadOf(host)).id).toBe(thread.id);
  await guess(anna, thread.word);
  await expect(host.getByText('Indovinato: 1/2')).toBeVisible();
});

test('a quiz writes only the questions already played on the PC', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await startMatch(host);
  await answer(anna, 'right');
  await expect(button(host, 'Prossima domanda')).toBeVisible();
  // No save of the match, which only the online host keeps.
  expect(readdirSync(game.server.dataDir)).toEqual(['history.json']);
});
