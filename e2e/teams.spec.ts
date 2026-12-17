import { answer, answers, button, expect, joinTeam, readCode, startMatch, test } from './fixtures';

test('a full team match, from choosing a team to the MVP', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  const bruno = await game.join(host, 'Bruno');
  const carla = await game.join(host, 'Carla');
  await expect(anna.getByRole('group', { name: 'Scegli la squadra' })).toHaveCount(0);

  await button(host, 'Squadre').click();
  await expect(button(host, /La Catena di Parole/)).toBeDisabled();
  await expect(host.getByText('Presto a squadre')).toBeVisible();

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
  await expect(button(host, /La Catena di Parole/)).toBeEnabled();
  await startMatch(host);
  await expect(anna.getByText('0 pt')).toBeVisible();
});
