import type { Page } from '@playwright/test';
import { answer, answers, button, expect, REVEAL_TIMEOUT, test } from './fixtures';

const speakSlowly = (host: Page, msPerChar: number) => host.evaluate((ms) => ((window as { speechMsPerChar?: number }).speechMsPerChar = ms), msPerChar);

async function turnOnTelio(host: Page) {
  await button(host, 'Presentatore: OFF').click();
  await expect(button(host, 'Presentatore: ON')).toBeVisible();
}

test('Telio opens the session before any timer, can be skipped, and does not come back on a rematch', async ({ game }) => {
  const host = await game.openHost();
  await turnOnTelio(host);
  const anna = await game.join(host, 'Anna');
  await speakSlowly(host, 1_000);
  await button(host, 'Inizia partita').click();

  await expect(host.getByRole('heading', { name: 'Benvenuti!' })).toBeVisible();
  await expect(host.getByText(/^Ciao a tutti, benvenuti a Telequiz Mania! Sono Telio/)).toBeVisible();
  await expect(anna.getByRole('heading', { name: 'Telio presenta la sfida' })).toBeVisible();
  await host.waitForTimeout(1_500);
  await expect(host.getByText('Domanda 1/10')).toHaveCount(0);
  await expect(answers(anna)).toHaveCount(0);

  await button(host, 'Salta').click();
  await expect(host.getByText('Domanda 1/10')).toBeVisible();
  await expect(answers(anna)).toHaveCount(4);
  await expect(host.getByRole('timer')).toHaveText(/^(20|19)$/);

  await button(host, 'Termina partita').click();
  await button(host, 'Il Filo Comune').click();
  await button(host, 'Inizia partita').click();
  await expect(host.getByRole('heading', { name: 'Il Filo Comune' })).toBeVisible();
  await expect(host.getByText(/^Si cambia gioco: il Filo Comune\. /)).toBeVisible();
  await button(host, 'Salta').click();
  await expect(host.getByRole('heading', { name: 'Parola 1/5' })).toBeVisible();

  await button(host, 'Termina partita').click();
  await button(host, 'Inizia partita').click();
  await expect(host.getByRole('heading', { name: 'Parola 1/5' })).toBeVisible();
});

test('in a tournament Telio presents the lineup, then the rules of the first game, by himself in auto mode', async ({ game }) => {
  const host = await game.openHost();
  await turnOnTelio(host);
  await button(host, 'Torneo').click();
  await button(host, 'Automatico: OFF').click();
  await game.join(host, 'Anna');
  await speakSlowly(host, 15);
  await button(host, 'Inizia torneo').click();

  await expect(host.getByRole('heading', { name: 'Benvenuti al torneo!' })).toBeVisible();
  await expect(host.getByText(/in tre giochi: il Quiz, la Catena e ancora il Quiz\./)).toBeVisible();
  await expect(host.getByRole('heading', { name: 'Gioco 1: Quiz a risposta multipla' })).toBeVisible({ timeout: 15_000 });
  await expect(host.getByText('Domanda 1/5')).toBeVisible({ timeout: 10_000 });
});

test('a device on an old version updates in the lobby, never in the middle of a match', async ({ game }) => {
  const host = await game.openHost();
  await button(host, 'Torneo').click();
  const anna = await game.join(host, 'Anna');
  await button(host, 'Inizia torneo').click();
  await expect(host.getByText('Domanda 1/5')).toBeVisible();

  const loads = { host: 0, anna: 0 };
  host.on('load', () => loads.host++);
  anna.on('load', () => loads.anna++);
  await game.server.stop('SIGKILL');
  await game.server.start('nuova');
  await expect(host.getByRole('heading', { name: 'Classifica del torneo' })).toBeVisible();
  await expect(anna.getByRole('heading', { name: 'Classifica del torneo' })).toBeVisible();
  await host.waitForTimeout(2_000);
  expect(loads).toEqual({ host: 0, anna: 0 });

  // A page opened during the match does not know that yet, and has to wait for the room.
  await Promise.all([host.reload(), anna.reload()]);
  await expect(host.getByRole('heading', { name: 'Classifica del torneo' })).toBeVisible();
  await expect(anna.getByRole('heading', { name: 'Classifica del torneo' })).toBeVisible();
  await host.waitForTimeout(2_000);
  expect(loads).toEqual({ host: 1, anna: 1 });

  host.once('dialog', (dialog) => dialog.accept());
  await button(host, 'Termina torneo').click();
  await expect.poll(() => loads).toEqual({ host: 2, anna: 2 });
  await expect(button(host, 'Inizia torneo')).toBeVisible();
  await expect(anna.getByText('Gioco scelto')).toBeVisible();
  await host.waitForTimeout(2_000);
  expect(loads).toEqual({ host: 2, anna: 2 });
});

test('the Presentatore can be turned on and off at any time in the session', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await turnOnTelio(host);
  await button(host, 'Presentatore: ON').click();
  await button(host, 'Inizia partita').click();
  await expect(host.getByText('Domanda 1/10')).toBeVisible();

  await turnOnTelio(host);
  await button(host, 'Termina partita').click();
  await speakSlowly(host, 1_000);
  await button(host, 'Inizia partita').click();
  await expect(host.getByRole('heading', { name: 'Benvenuti!' })).toBeVisible();
  await button(host, 'Presentatore: ON').click();
  await expect(host.getByText('Domanda 1/10')).toBeVisible();
  await expect(answers(anna)).toHaveCount(4);

  await turnOnTelio(host);
  await button(host, 'Termina partita').click();
  await button(host, 'La Catena di Parole').click();
  await button(host, 'Inizia partita').click();
  await expect(host.getByText(/^Si cambia gioco: la Catena di Parole\. /)).toBeVisible();
  await button(host, 'Salta').click();
  await expect(host.getByRole('heading', { name: 'Parola 1/10' })).toBeVisible();
});

test('an automatic screen gets longer only when Telio is on to tell a joke', async ({ game }) => {
  const host = await game.openHost();
  let requests = 0;
  host.on('websocket', (socket) => socket.on('framesent', ({ payload }) => String(payload).includes('host:extendAuto') && requests++));
  await host.reload();
  const anna = await game.join(host, 'Anna');
  await button(host, 'Automatico: OFF').click();
  await button(host, 'Inizia partita').click();
  const leaderboard = host.getByRole('heading', { name: 'Classifica' });

  await answer(anna, 'right');
  await expect(leaderboard).toBeVisible({ timeout: REVEAL_TIMEOUT });
  await host.waitForTimeout(500);
  expect(requests).toBe(0);

  await turnOnTelio(host);
  await button(host, 'Prossima domanda').click();
  await expect(host.getByText('Domanda 2/10')).toBeVisible();
  await answer(anna, 'right');
  await expect(leaderboard).toBeVisible({ timeout: REVEAL_TIMEOUT });
  await expect.poll(() => requests).toBe(1);
});
