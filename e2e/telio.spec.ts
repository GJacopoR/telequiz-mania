import type { Page } from '@playwright/test';
import { answer, answers, button, expect, REVEAL_TIMEOUT, startMatch, test, turnOn } from './fixtures';

const speakSlowly = (host: Page, msPerChar: number) => host.evaluate((ms) => ((window as { speechMsPerChar?: number }).speechMsPerChar = ms), msPerChar);

const turnOnTelio = (host: Page) => turnOn(host, 'Presentatore');

test('Telio opens every match before any timer, can be skipped, and explains each game once', async ({ game }) => {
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
  await expect(host.getByRole('heading', { name: 'Rieccoci!' })).toBeVisible();
  await expect(host.getByText(/Stavolta si gioca al Filo Comune: cinque indizi/)).toBeVisible();
  await button(host, 'Salta').click();
  await expect(host.getByRole('heading', { name: 'Parola 1/5' })).toBeVisible();

  await button(host, 'Termina partita').click();
  await button(host, 'Inizia partita').click();
  await expect(host.getByRole('heading', { name: 'Rieccoci!' })).toBeVisible();
  await expect(host.getByText(/Si gioca al Filo Comune: meno indizi vi servono, meglio è! Pronti\? Via!$/)).toBeVisible();
  await button(host, 'Salta').click();
  await expect(host.getByRole('heading', { name: 'Parola 1/5' })).toBeVisible();
});

test('after a match, Telio also presents one in teams, a tournament and each of its games', async ({ game }) => {
  const host = await game.openHost();
  await turnOnTelio(host);
  const anna = await game.join(host, 'Anna');
  await game.join(host, 'Bruno');
  await startMatch(host);
  await button(host, 'Termina partita').click();

  await speakSlowly(host, 1_000);
  await button(host, 'Squadre').click();
  await button(host, 'Inizia partita').click();
  await expect(host.getByText(/A squadre: Fucsia contro Turchese! Si gioca al Quiz: /)).toBeVisible();
  await button(host, 'Salta').click();
  await button(host, 'Termina partita').click();

  await button(host, 'Torneo').click();
  await button(host, 'Inizia torneo').click();
  await expect(host.getByRole('heading', { name: 'Benvenuti al torneo!' })).toBeVisible();
  await expect(host.getByText(/Fucsia contro Turchese! È l’ora del torneo, in tre giochi: /)).toBeVisible();
  await button(host, 'Salta').click();
  for (let i = 1; i <= 5; i++) {
    await expect(host.getByText(`Domanda ${i}/5`)).toBeVisible();
    await button(host, 'Salta il tempo').click();
    await button(host, i < 5 ? 'Prossima domanda' : 'Vai al podio').click();
  }
  await button(host, 'Classifica del torneo').click();
  await button(host, 'Prossimo gioco').click();
  await expect(host.getByRole('heading', { name: 'Gioco 2: La Catena di Parole' })).toBeVisible();
  await expect(anna.getByRole('heading', { name: 'Telio spiega La Catena di Parole' })).toBeVisible();
});

test('in a tournament Telio presents the lineup, then the rules of the first game, by himself in auto mode', async ({ game }) => {
  const host = await game.openHost();
  await turnOnTelio(host);
  await button(host, 'Torneo').click();
  await turnOn(host, 'Automatico');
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
  await button(host, 'Inizia partita').click();
  await expect(host.getByText('Domanda 1/10')).toBeVisible();

  await button(host, 'Presentatore: OFF').click();
  await button(host, 'Termina partita').click();
  await speakSlowly(host, 1_000);
  await button(host, 'Inizia partita').click();
  await expect(host.getByRole('heading', { name: 'Benvenuti!' })).toBeVisible();
  await button(host, 'Presentatore: ON').click();
  await expect(host.getByText('Domanda 1/10')).toBeVisible();
  await expect(answers(anna)).toHaveCount(4);

  await button(host, 'Presentatore: OFF').click();
  await button(host, 'Termina partita').click();
  await button(host, 'La Catena di Parole').click();
  await button(host, 'Inizia partita').click();
  await expect(host.getByText(/Stavolta si gioca alla Catena di Parole: /)).toBeVisible();
  await button(host, 'Salta').click();
  await expect(host.getByRole('heading', { name: 'Parola 1/10' })).toBeVisible();
});

test('an automatic screen gets longer only when Telio is on to tell a joke', async ({ game }) => {
  const host = await game.openHost();
  let requests = 0;
  host.on('websocket', (socket) => socket.on('framesent', ({ payload }) => String(payload).includes('host:extendAuto') && requests++));
  await host.reload();
  const anna = await game.join(host, 'Anna');
  await turnOn(host, 'Automatico');
  await button(host, 'Inizia partita').click();
  const leaderboard = host.getByRole('heading', { name: 'Classifica' });

  await answer(anna, 'right');
  await expect(leaderboard).toBeVisible({ timeout: REVEAL_TIMEOUT });
  await host.waitForTimeout(500);
  expect(requests).toBe(0);

  await button(host, 'Presentatore: OFF').click();
  await button(host, 'Prossima domanda').click();
  await expect(host.getByText('Domanda 2/10')).toBeVisible();
  await answer(anna, 'right');
  await expect(leaderboard).toBeVisible({ timeout: REVEAL_TIMEOUT });
  await expect.poll(() => requests).toBe(1);
});

for (const { mode, leaders } of [
  { mode: 'Solo', leaders: 'In testa Anna.' },
  { mode: 'Squadre', leaders: 'In testa la Squadra Fucsia. Al secondo posto la Squadra Turchese.' },
]) {
  test(`the voice gets places and names of the standings, and the points only at the podium, ${mode}`, async ({ game }) => {
    const host = await game.openHost();
    await turnOnTelio(host);
    await button(host, mode).click();
    await button(host, 'Torneo').click();
    const anna = await game.join(host, 'Anna');
    const bruno = await game.join(host, 'Bruno');
    await button(host, 'Inizia torneo').click();
    await expect(host.getByText('Domanda 1/5')).toBeVisible({ timeout: 15_000 });
    const lastSpoken = () => host.evaluate(() => (window as unknown as { spoken: string[] }).spoken.at(-1)!);

    await answer(anna, 'right');
    await answer(bruno, 'wrong');
    await expect(host.getByRole('heading', { name: 'Classifica' })).toBeVisible({ timeout: REVEAL_TIMEOUT });
    await expect(host.getByRole('listitem').filter({ hasText: 'Anna' }).first()).toContainText(/1[0-5]\d\d/);
    await expect.poll(lastSpoken).toContain(leaders);
    expect(await lastSpoken()).not.toMatch(/\d|punt[io]/);

    for (let i = 2; i <= 5; i++) {
      await button(host, 'Prossima domanda').click();
      await expect(host.getByText(`Domanda ${i}/5`)).toBeVisible();
      await button(host, 'Salta il tempo').click();
    }
    await button(host, 'Vai al podio').click();
    await expect.poll(lastSpoken).toMatch(/^Partita finita! Vince .*1[0-5]\d\d punti/);

    await button(host, 'Classifica del torneo').click();
    await expect.poll(lastSpoken).toContain(`Classifica del torneo. ${leaders}`);
    expect(await lastSpoken()).toMatch(/Prossimo gioco: La Catena di Parole\.$/);
    expect(await lastSpoken()).not.toMatch(/\d|punt[io]/);
  });
}
