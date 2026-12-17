import { button, expect, expectLetters, guess, hiddenWord, startCatena, startMatch, startWithWordOf, test } from './fixtures';

test('a full catena match, then a quiz in the same room', async ({ game }) => {
  const host = await game.openHost();
  await expect(button(host, /Prossimamente/)).toHaveCount(3);
  const anna = await game.join(host, 'Anna');
  const bruno = await game.join(host, 'Bruno');
  await startCatena(host);

  for (let i = 1; i <= 5; i++) {
    await expect(host.getByRole('heading', { name: `Parola ${i}/5` })).toBeVisible();
    await expect(anna.getByLabel('La tua parola')).toBeVisible();
    const word = await hiddenWord(anna);
    await guess(anna, word.toUpperCase());
    await expect(anna.getByRole('status')).toContainText('Indovinato!');
    await expect(host.getByText('Indovinato: 1/2')).toBeVisible();
    await button(host, 'Salta').click();

    await expect(anna.getByRole('heading', { name: `${word}!` })).toBeVisible();
    await expect(anna.getByText('Nessun errore!')).toBeVisible();
    await expect(bruno.getByRole('heading', { name: `Era ${word}` })).toBeVisible();
    await expect(host.getByRole('img', { name: word.toUpperCase(), exact: true })).toBeVisible();
    await expect(host.getByText(/\((parola composta|modo di dire|categoria|frase)\)/)).toHaveCount(2);
    await button(host, 'Avanti').click();
  }
  await expect(host.getByRole('heading', { name: 'Podio finale' })).toBeVisible();
  await expect(anna.getByText('1° su 2')).toBeVisible();

  await button(host, 'Torna alla lobby').click();
  await button(host, 'Quiz a risposta multipla').click();
  await startMatch(host);
  await expect(anna.getByText('Scegli la risposta').first()).toBeAttached();
});

test('wrong guesses give letters only to that player, and cost points', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  const bruno = await game.join(host, 'Bruno');
  const word = await startWithWordOf(host, anna, 6);
  await expectLetters(anna, word.slice(0, 1));

  await guess(anna, 'sbagliata');
  await expect(anna.getByRole('status')).toHaveText('“sbagliata” non è giusta: −100 punti, una lettera in più.');
  await expectLetters(anna, word.slice(0, 2));
  await expect(anna.getByText('Errori 1/12 · −100')).toBeVisible();
  await expect(anna.getByLabel('La tua parola')).toBeFocused();

  await guess(anna, ' SBAGLIATA ');
  await expect(anna.getByRole('status')).toContainText('l’hai già provata');
  await expect(anna.getByText('Errori 1/12 · −100')).toBeVisible();

  await expectLetters(bruno, word.slice(0, 1));
  await expectLetters(host, word.slice(0, 1));

  await button(host, 'Aiuto').click();
  await expectLetters(host, word.slice(0, 2));
  await expectLetters(bruno, word.slice(0, 2));
  await expectLetters(anna, word.slice(0, 3));
  await expect(anna.getByText('Errori 1/12 · −100')).toBeVisible();

  await anna.reload();
  await expectLetters(anna, word.slice(0, 3));
  await guess(anna, word);
  await button(host, 'Salta').click();
  await expect(anna.getByText('1 errore: −100')).toBeVisible();
});

test('"Aiuto" stops at the letter limit', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await startCatena(host);
  const word = await hiddenWord(anna);
  const limit = Math.floor(word.length * 0.75);
  for (let shown = 2; shown <= limit; shown++) {
    await button(host, 'Aiuto').click();
    await expectLetters(host, word.slice(0, shown));
  }
  await button(host, 'Aiuto').click();
  await expect(button(host, 'Aiuto')).toBeDisabled();
  await expectLetters(host, word.slice(0, limit));
});

test('12 wrong guesses block the input until the next word', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  const bruno = await game.join(host, 'Bruno');
  await startCatena(host);
  const input = anna.getByLabel('La tua parola');
  for (let i = 1; i <= 12; i++) {
    await anna.waitForTimeout(500);
    await guess(anna, `no${'x'.repeat(i)}`);
    await expect(anna.getByText(`Errori ${i}/12`)).toBeVisible();
    if (i === 10) await expect(anna.getByRole('status')).toContainText('Restano 2 tentativi.');
  }
  await expect(input).toBeDisabled();
  await expect(button(anna, 'Invia')).toBeDisabled();
  await expect(anna.getByRole('status')).toHaveText('Tentativi finiti! Aspetta la soluzione.');
  await expect(bruno.getByLabel('La tua parola')).toBeEnabled();
  await anna.reload();
  await expect(input).toBeDisabled();

  await button(host, 'Salta').click();
  await button(host, 'Avanti').click();
  await expect(input).toBeEnabled();
  await expect(anna.getByText(/Errori/)).toBeHidden();
});

test('the next word starts by itself when everyone is right', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await startCatena(host);
  await guess(anna, await hiddenWord(anna));
  await expect(host.getByText('Indovinata da 1')).toBeVisible();
  await expect(host.getByRole('heading', { name: 'Parola 2/5' })).toBeVisible();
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
