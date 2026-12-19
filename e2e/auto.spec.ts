import { answer, button, expect, REVEAL_TIMEOUT, startMatch, test } from './fixtures';

test('automatic mode goes on without clicks until it is switched off', async ({ game }) => {
  // Two reveals that may last 12 seconds each, with a curiosity, and ten seconds of waiting.
  test.setTimeout(70_000);
  const host = await game.openHost();
  await expect(button(host, 'Automatico: OFF')).toBeVisible();
  await button(host, 'Automatico: OFF').click();
  const anna = await game.join(host, 'Anna');
  await startMatch(host);

  await answer(anna, 'right');
  await expect(host.getByRole('heading', { name: 'Classifica' })).toBeVisible({ timeout: REVEAL_TIMEOUT });
  await host.reload();
  await expect(button(host, 'Automatico: ON')).toBeVisible();
  await expect(host.getByText('Domanda 2/5')).toBeVisible({ timeout: 11_000 });

  await button(host, 'Automatico: ON').click();
  await answer(anna, 'right');
  await expect(host.getByRole('heading', { name: 'Classifica' })).toBeVisible({ timeout: REVEAL_TIMEOUT });
  await host.waitForTimeout(10_000);
  await expect(host.getByRole('heading', { name: 'Classifica' })).toBeVisible({ timeout: REVEAL_TIMEOUT });
  await button(host, 'Prossima domanda').click();
  await expect(host.getByText('Domanda 3/5')).toBeVisible();
});

test('a player who leaves the podium stays on it, and gets the points back', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  const bruno = await game.join(host, 'Bruno');
  await startMatch(host);
  for (let i = 1; i <= 5; i++) {
    await answer(anna, 'right');
    await answer(bruno, i === 1 ? 'right' : 'wrong');
    await button(host, i === 5 ? 'Vai al podio' : 'Prossima domanda').click();
  }
  const podium = host.getByRole('list').first();
  await expect(podium).toContainText('Anna');
  const before = await podium.textContent();

  await button(anna, 'Esci dalla stanza').click();
  await expect(anna.getByLabel('Il tuo nome')).toBeVisible();
  await expect(podium).toHaveText(before!);
  const carla = await game.openPhone(anna.url().replace(/^https?:\/\/[^/]+/, ''));
  await carla.getByLabel('Il tuo nome').fill('Carla');
  await button(carla, 'Entra in gioco').click();
  await expect(carla.getByRole('heading', { name: 'Ci sei!' })).toBeVisible();
  await expect(podium).toHaveText(before!);

  await button(anna, 'Entra in gioco').click();
  await expect(anna.getByText('1° su 2')).toBeVisible();
  await expect(podium).toHaveText(before!);
});
