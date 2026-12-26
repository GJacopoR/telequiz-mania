import { answer, answers, button, chooseSetting, expect, guess, hiddenWord, joinTeam, readCode, startFilo, startMatch, startWithWordOf, test, threadOf } from './fixtures';

test('a full team match, from choosing a team to the MVP', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  const bruno = await game.join(host, 'Bruno');
  const carla = await game.join(host, 'Carla');
  await expect(anna.getByRole('group', { name: 'Scegli la squadra' })).toHaveCount(0);

  await button(host, 'Squadre').click();

  for (const phone of [anna, bruno, carla]) await joinTeam(phone, 'Squadra Fucsia');
  await expect(host.getByRole('region', { name: 'Squadra Fucsia' }).getByRole('listitem')).toHaveCount(3);
  await expect(button(host, 'Inizia partita')).toBeDisabled();
  await expect(host.getByText('Serve almeno un giocatore in linea per squadra.')).toBeVisible();
  await joinTeam(carla, 'Squadra Turchese');
  await startMatch(host);

  for (let i = 1; i <= 5; i++) {
    await answer(anna, 'right');
    await expect(host.locator('[data-team=a]')).toHaveText('Fucsia 1/2');
    await expect(host.locator('[data-team=b]')).toHaveText('Turchese 0/1');
    await answer(bruno, 'wrong');
    await answer(carla, 'wrong');
    await expect(anna.getByRole('heading', { name: 'Risposta esatta!' })).toBeVisible();
    await expect(bruno.getByText(/^Squadra: \+[67]\d\d pt$/)).toBeVisible();
    await expect(carla.getByText('Squadra: +0 pt')).toBeVisible();
    await expect(host.locator('[data-team=a]')).toHaveText(/^Fucsia \+[67]\d\d$/);
    await button(host, i === 5 ? 'Vai al podio' : 'Prossima domanda').click();
    if (i < 5) await expect(host.getByText(`Domanda ${i + 1}/5`)).toBeVisible();
  }

  await expect(host.getByRole('heading', { name: 'Podio finale' })).toBeVisible();
  await expect(host.getByRole('heading', { name: 'MVP' }).locator('..')).toContainText('Anna');
  await expect(anna.getByText('Avete vinto!')).toBeVisible();
  await expect(anna.getByText(/^MVP della partita/)).toBeVisible();
  await expect(bruno.getByText('Avete vinto!')).toBeVisible();
  await expect(bruno.getByText('I tuoi punti: 0')).toBeVisible();
  await expect(carla.getByText('Secondo posto')).toBeVisible();
});

test('a player keeps the team after a reload, and a late one joins the smaller team', async ({ game }) => {
  const host = await game.openHost();
  await button(host, 'Squadre').click();
  const anna = await game.join(host, 'Anna');
  await joinTeam(anna, 'Squadra Turchese');
  const bruno = await game.join(host, 'Bruno');
  await joinTeam(bruno, 'Squadra Fucsia');
  const carla = await game.join(host, 'Carla');
  await joinTeam(carla, 'Squadra Turchese');
  const code = await readCode(host);
  await startMatch(host);

  await anna.reload();
  await expect(answers(anna)).toHaveCount(4);
  await expect(anna.locator('[data-team=b]')).toHaveText('Turchese 0');

  const dino = await game.openPhone(`/play?room=${code}`);
  await dino.getByLabel('Il tuo nome').fill('Dino');
  await button(dino, 'Entra in gioco').click();
  await expect(dino.locator('[data-team=a]')).toHaveText('Fucsia 0');
});

test('going back to solo removes the teams', async ({ game }) => {
  const host = await game.openHost();
  await button(host, 'Squadre').click();
  const anna = await game.join(host, 'Anna');
  await expect(button(anna, /Squadra/)).toHaveCount(2);
  await button(host, 'Solo').click();
  await expect(button(anna, /Squadra/)).toHaveCount(0);
  await startMatch(host);
  await expect(anna.getByText('0 pt')).toBeVisible();
});

test('a catena race between teams: shared errors, a race for each word, a short reveal', async ({ game }) => {
  const host = await game.openHost();
  await chooseSetting(host, 'Chi fa punti', 'Vince il primo');
  await button(host, 'Squadre').click();
  const anna = await game.join(host, 'Anna');
  await joinTeam(anna, 'Squadra Fucsia');
  const aldo = await game.join(host, 'Aldo');
  await joinTeam(aldo, 'Squadra Fucsia');
  const bruno = await game.join(host, 'Bruno');
  await joinTeam(bruno, 'Squadra Turchese');
  const word = await startWithWordOf(host, anna, 6);

  await guess(anna, 'sbagliata');
  for (const phone of [anna, aldo]) {
    await expect(phone.getByText('Già provate: sbagliata')).toBeVisible();
    await expect(phone.getByText('Errori 1/12')).toBeVisible();
    await expect(phone.getByRole('img', { name: `Inizia per ${word.slice(0, 2).toUpperCase()}`, exact: true })).toBeVisible();
  }
  await expect(host.locator('[data-team=a]')).toHaveText('Fucsia 1');
  await expect(bruno.getByText('Già provate')).toHaveCount(0);
  await expect(bruno.getByRole('img', { name: `Inizia per ${word[0].toUpperCase()}`, exact: true })).toBeVisible();

  await guess(aldo, 'SBAGLIATA');
  await expect(aldo.getByText('l’avete già provata')).toBeVisible();

  await guess(bruno, word);
  await expect(bruno.getByText('L’hai indovinata tu!')).toBeVisible();
  await expect(anna.getByText('Punto alla Squadra Turchese')).toBeVisible();
  await expect(host.locator('[data-team=b]')).toHaveText(/^Turchese \+1[34]\d\d$/);
  await expect(host.getByRole('heading', { name: 'Parola 2/5' })).toBeVisible({ timeout: 5_500 });

  await guess(anna, await hiddenWord(anna));
  await expect(aldo.getByText('L’ha indovinata Anna!')).toBeVisible();
  for (let i = 3; i <= 5; i++) {
    await button(host, 'Avanti').click();
    await expect(host.getByRole('heading', { name: `Parola ${i}/5` })).toBeVisible();
    await guess(bruno, await hiddenWord(bruno));
    await expect(bruno.getByText('L’hai indovinata tu!')).toBeVisible();
  }
  await button(host, 'Avanti').click();
  await expect(host.getByRole('heading', { name: 'MVP' }).locator('..')).toContainText('Bruno');
  await expect(bruno.getByText('Avete vinto!')).toBeVisible();
});

test('a filo race between teams: tried words for teammates only, a race for each word', async ({ game }) => {
  const host = await game.openHost();
  await chooseSetting(host, 'Chi fa punti', 'Vince il primo');
  await button(host, 'Squadre').click();
  const anna = await game.join(host, 'Anna');
  await joinTeam(anna, 'Squadra Fucsia');
  const aldo = await game.join(host, 'Aldo');
  await joinTeam(aldo, 'Squadra Fucsia');
  const bruno = await game.join(host, 'Bruno');
  await joinTeam(bruno, 'Squadra Turchese');
  await startFilo(host, 3);
  const { word } = await threadOf(anna);

  await guess(anna, 'sbagliata');
  for (const phone of [anna, aldo]) {
    await expect(phone.getByText('Già provate: sbagliata')).toBeVisible();
    await expect(phone.getByText('Errori 1/12')).toBeVisible();
  }
  await expect(host.locator('[data-team=a]')).toHaveText('Fucsia 1');
  await expect(bruno.getByText('Già provate')).toHaveCount(0);

  await guess(bruno, word);
  await expect(bruno.getByText('L’hai indovinata tu!')).toBeVisible();
  await expect(anna.getByText('Punto alla Squadra Turchese')).toBeVisible();
  await expect(host.locator('[data-team=b]')).toHaveText('Turchese +1000');
  for (const clue of (await threadOf(host)).clues) await expect(host.getByText(`(${clue.type})`).first()).toBeVisible();
});
