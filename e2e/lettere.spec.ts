import type { Page } from '@playwright/test';
import { boardOf, button, callLetter, chooseScoring, expect, guessPhrase, joinTeam, phraseOf, startLettere, test, turnOn } from './fixtures';

const boardText = async (page: Page) => (await boardOf(page).getAttribute('aria-label'))!.replace('Tabellone: ', '');
const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);

test('a full match: everyone calls a letter, the board fills up, and the prize goes down', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  const bruno = await game.join(host, 'Bruno');
  await expect(anna.getByText('Gioco scelto')).toBeVisible();
  await startLettere(host, 3);

  await expect(host.getByText('Chiamate una consonante dal telefono!')).toBeVisible();
  await expect(host.getByText('Chiamate: 0/2')).toBeVisible();
  for (const page of [host, anna]) expect(await boardText(page)).toMatch(/^[_ ’,]+$/);
  await callLetter(anna, 'R');
  await expect(button(anna, 'R')).toHaveAttribute('aria-pressed', 'true');
  await expect(anna.getByRole('status')).toHaveText(/^R (non c’è\. Nessuna penalità!|c’è (una volta|\d volte): \+\d+ punti!)$/);
  await expect(anna.getByRole('button', { name: 'S', exact: true })).toBeDisabled();
  const called = (await anna.getByRole('status').textContent())!;
  const bonus = Number(/\+(\d+)/.exec(called)?.[1] ?? 0);
  await expect(host.getByText('Chiamate: 1/2')).toBeVisible();
  await callLetter(bruno, 'Q');

  // Everyone has called, so the board opens at once.
  await expect(anna.getByLabel('La tua frase')).toBeVisible();
  const phrase = await phraseOf(host);
  expect([...(await boardText(host))].filter((c) => c === 'R').length).toBe(bonus / 50);
  await expect.poll(async () => (await boardText(anna)) === (await boardText(host))).toBe(true);
  const before = Number(await host.locator('[data-prize]').textContent());
  // Letters come by themselves.
  await expect.poll(async () => Number(await host.locator('[data-prize]').textContent()), { timeout: 5_000 }).toBeLessThan(before);

  await guessPhrase(anna, 'non è questa di sicuro');
  await expect(anna.getByRole('status')).toHaveText('“non è questa di sicuro” non è giusta: −100 punti.');
  await anna.waitForTimeout(500);
  await guessPhrase(anna, phrase.toUpperCase());
  await expect(anna.getByRole('status')).toContainText('Indovinato!');
  await expect(anna.getByRole('img', { name: phrase.toUpperCase(), exact: true })).toBeVisible();
  await expect(host.getByText('Indovinato: 1/2')).toBeVisible();
  await button(host, 'Salta').click();

  await expect(host.getByRole('img', { name: phrase.toUpperCase(), exact: true })).toBeVisible();
  await expect(host.getByText('Indovinata da 1')).toBeVisible();
  await expect(anna.getByRole('heading', { name: `${capitalize(phrase)}!` })).toBeVisible();
  await expect(anna.getByText(`${bonus > 0 ? `R: +${bonus} · ` : ''}1 errore: −100`)).toBeVisible();
  await expect(bruno.getByRole('heading', { name: `«${capitalize(phrase)}»` })).toBeVisible();

  for (let i = 2; i <= 3; i++) {
    await expect(host.getByRole('heading', { name: `Frase ${i}/3` })).toBeVisible({ timeout: 9_000 });
    await button(host, 'Salta').click();
    await expect(anna.getByLabel('La tua frase')).toHaveValue('');
    await button(host, 'Salta').click();
  }
  await button(host, 'Avanti').click();
  await expect(host.getByRole('heading', { name: 'Podio finale' })).toBeVisible();
});

test('a race: "Fermo!" stops the board for everyone, and a mistake gives way to the others', async ({ game }) => {
  const host = await game.openHost();
  await chooseScoring(host, 'Vince il primo');
  const anna = await game.join(host, 'Anna');
  const bruno = await game.join(host, 'Bruno');
  await startLettere(host, 3);
  await button(host, 'Salta').click();
  const phrase = await phraseOf(host);

  await button(anna, 'Fermo!').click();
  // Already in the box when the tap ends, or an iPhone would not open its keyboard.
  await expect(anna.getByLabel('La tua frase')).toBeFocused();
  await expect(host.getByText('Fermi tutti: risponde Anna!')).toBeVisible();
  await expect(bruno.getByText('Risponde Anna…')).toBeVisible();
  await expect(button(bruno, 'Fermo!')).toBeDisabled();
  await expect(button(host, 'Aiuto')).toBeDisabled();
  const stopped = await boardText(host);
  await host.waitForTimeout(2_500);
  expect(await boardText(host)).toBe(stopped);

  await guessPhrase(anna, 'non è questa di sicuro');
  await expect(anna.getByText(/^Errore: −100 punti\. Puoi riprovare tra (2 lettere|una lettera)\.$/)).toBeVisible();
  await expect(button(anna, 'Fermo!')).toBeDisabled();
  await expect(button(anna, 'Fermo!')).toBeEnabled({ timeout: 6_000 });

  await button(bruno, 'Fermo!').click();
  await guessPhrase(bruno, phrase);
  await expect(host.getByText('Primo: Bruno')).toBeVisible();
  await expect(bruno.getByText('L’hai indovinata tu!')).toBeVisible();
  await expect(anna.getByText('L’ha indovinata Bruno!')).toBeVisible();
});

test('a race: whoever stops the board and writes nothing loses the turn', async ({ game }) => {
  const host = await game.openHost();
  await chooseScoring(host, 'Vince il primo');
  await button(host, 'Squadre').click();
  const [anna, aldo, bruno] = [await game.join(host, 'Anna'), await game.join(host, 'Aldo'), await game.join(host, 'Bruno')];
  for (const phone of [anna, aldo]) await joinTeam(phone, 'Squadra Fucsia');
  await joinTeam(bruno, 'Squadra Turchese');
  await startLettere(host, 3);
  await button(host, 'Salta').click();
  await button(anna, 'Fermo!').click();
  await expect(aldo.getByText('Risponde Anna, per la tua squadra…')).toBeVisible();
  await expect(anna.getByText(/^Errore: −100 punti/)).toBeVisible({ timeout: 13_000 });
  await expect(anna.getByLabel('La tua frase')).toHaveCount(0);
  await expect(button(aldo, 'Fermo!')).toBeDisabled();
  await expect(button(bruno, 'Fermo!')).toBeEnabled();
  await expect(host.locator('header [data-team=a]')).toContainText('1');
});

test('Telio asks for a letter, says who stopped the board, and then the phrase', async ({ game }) => {
  const host = await game.openHost();
  await chooseScoring(host, 'Vince il primo');
  await turnOn(host, 'Presentatore');
  const anna = await game.join(host, 'Anna');
  await startLettere(host, 3);
  const said = () => host.evaluate(() => (window as unknown as { spoken: string[] }).spoken);
  await expect.poll(said).toContainEqual(expect.stringMatching(/lettere\. Chiamate una consonante!$/));
  await callLetter(anna, 'R');
  const phrase = await phraseOf(host);
  await button(anna, 'Fermo!').click();
  await expect.poll(said).toContainEqual(expect.stringMatching(/ Risponde Anna\.$/));
  await guessPhrase(anna, phrase);
  await expect.poll(said).toContainEqual(`${phrase}! La prende Anna!`);
});

test('a phone that reloads finds its letter, and then the board', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await game.join(host, 'Bruno');
  await startLettere(host, 3);
  await callLetter(anna, 'R');
  await anna.reload();
  await expect(anna.getByRole('button', { name: 'R', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(anna.getByRole('status').filter({ hasText: /^R / })).toBeVisible();
  await button(host, 'Salta').click();
  await expect(anna.getByLabel('La tua frase')).toBeVisible();
  await guessPhrase(anna, await phraseOf(host));
  await expect(anna.getByRole('status').filter({ hasText: 'Indovinato!' })).toBeVisible();
});
