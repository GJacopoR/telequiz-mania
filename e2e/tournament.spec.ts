import type { Page } from '@playwright/test';
import type { Game } from './fixtures';
import { answer, answers, button, expect, guess, hiddenWord, joinTeam, readCode, test } from './fixtures';

const standings = (page: Page) => page.getByRole('heading', { name: 'Classifica del torneo' });

async function playQuiz(host: Page, winner: Page) {
  for (let i = 1; i <= 5; i++) {
    await expect(host.getByText(`Domanda ${i}/5`)).toBeVisible();
    await answer(winner, 'right');
    const skip = button(host, 'Salta il tempo');
    const next = button(host, i === 5 ? 'Vai al podio' : 'Prossima domanda');
    await expect(skip.or(next)).toBeVisible();
    if (await skip.isVisible()) await skip.click();
    await next.click();
  }
}

async function playCatena(host: Page, winner: Page) {
  for (let i = 1; i <= 5; i++) {
    await expect(host.getByRole('heading', { name: `Parola ${i}/5` })).toBeVisible();
    await guess(winner, await hiddenWord(winner));
    const skip = button(host, 'Salta');
    const next = button(host, 'Avanti');
    if (await skip.isVisible()) await skip.click();
    await next.click();
  }
}

async function setUp(game: Game) {
  const host = await game.openHost();
  await button(host, 'Torneo').click();
  return host;
}

test('the host builds the lineup', async ({ game }) => {
  const host = await setUp(game);
  const entries = host.getByRole('region', { name: 'Giochi del torneo' }).getByRole('listitem');
  await expect(button(host, /Cambia gioco/)).toHaveCount(3);
  await button(host, 'Gioco 2: La Catena di Parole. Cambia gioco').click();
  await expect(button(host, 'Gioco 2: Il Filo Comune. Cambia gioco')).toBeVisible();
  await button(host, 'Gioco 2: 3 parole. Cambia durata').click();
  await expect(button(host, 'Gioco 2: 5 parole. Cambia durata')).toBeVisible();
  await button(host, 'Gioco 2: Il Filo Comune. Cambia gioco').click();
  await expect(button(host, 'Gioco 2: Lettera dopo lettera. Cambia gioco')).toBeVisible();
  await expect(button(host, 'Gioco 2: 3 frasi. Cambia durata')).toBeVisible();
  await button(host, 'Gioco 2: Lettera dopo lettera. Cambia gioco').click();
  await expect(button(host, 'Gioco 2: Quiz a risposta multipla. Cambia gioco')).toBeVisible();
  await button(host, 'Gioco 2: 5 domande. Cambia durata').click();
  await expect(button(host, 'Gioco 2: 10 domande. Cambia durata')).toBeVisible();

  await button(host, 'Aggiungi gioco').click();
  await button(host, 'Aggiungi gioco').click();
  await expect(entries).toHaveCount(5);
  await expect(button(host, 'Aggiungi gioco')).toHaveCount(0);
  for (const left of [4, 3, 2]) {
    await button(host, 'Togli il gioco 1').click();
    await expect(button(host, /Cambia gioco/)).toHaveCount(left);
  }
  await expect(button(host, /^Togli/)).toHaveCount(0);

  const phone = await game.join(host, 'Anna');
  await expect(phone.getByText('2 giochi')).toBeVisible();
});

test('a solo tournament survives a killed server, then ends on the podium', async ({ game }) => {
  test.slow();
  const host = await setUp(game);
  await button(host, 'Togli il gioco 3').click();
  const anna = await game.join(host, 'Anna');
  const bruno = await game.join(host, 'Bruno');
  const code = await readCode(host);
  await button(host, 'Inizia torneo').click();

  await playQuiz(host, anna);
  await expect(anna.getByText('sta per arrivare la classifica del torneo')).toBeVisible();
  await expect(button(anna, 'Esci dalla stanza')).toHaveCount(0);
  await expect(host.getByRole('heading', { name: 'Fine gioco 1 di 2' })).toBeVisible();
  await button(host, 'Classifica del torneo').click();
  await expect(standings(host)).toBeVisible();
  await expect(host.getByText('Dopo 1 gioco di 2')).toBeVisible();
  await expect(host.getByRole('listitem').first()).toHaveText('1°Anna+1010');
  await expect(anna.getByText('Guadagni 10 punti. Tra poco il gioco 2 di 2!')).toBeVisible();

  await button(host, 'Prossimo gioco').click();
  await expect(host.getByRole('heading', { name: 'Parola 1/5' })).toBeVisible();
  await game.server.stop('SIGKILL');
  await expect(host.getByText('Connessione al server in corso…')).toBeVisible();
  await game.server.start();

  await expect(standings(host)).toBeVisible();
  await expect(host.getByRole('listitem').first()).toHaveText('1°Anna+1010');
  await expect(standings(anna)).toBeVisible();
  await expect(anna.getByText('10 punti', { exact: true })).toBeVisible();
  const late = await game.openPhone(`/play?room=${code}`);
  await late.getByLabel('Il tuo nome').fill('Carla');
  await button(late, 'Entra in gioco').click();
  await expect(late.getByRole('heading', { name: 'Ci sei!' })).toBeVisible();

  await button(host, 'Prossimo gioco').click();
  await playCatena(host, bruno);
  await button(host, 'Classifica del torneo').click();
  await expect(host.getByRole('heading', { name: 'Podio del torneo' })).toBeVisible();
  for (const phone of [anna, bruno]) {
    await expect(phone.getByRole('heading', { name: 'Torneo finito!' })).toBeVisible();
    await expect(phone.getByText('1° su 3')).toBeVisible();
  }

  await button(host, 'Torna alla lobby').click();
  await expect(button(host, 'Inizia torneo')).toBeVisible();
  await expect(anna.getByText('2 giochi')).toBeVisible();
});

test('a team tournament keeps both totals, and asks before ending early', async ({ game }) => {
  const host = await setUp(game);
  await button(host, 'Squadre').click();
  const anna = await game.join(host, 'Anna');
  await joinTeam(anna, 'Squadra Fucsia');
  const bruno = await game.join(host, 'Bruno');
  await joinTeam(bruno, 'Squadra Turchese');
  await button(host, 'Inizia torneo').click();
  await playQuiz(host, anna);
  await button(host, 'Classifica del torneo').click();

  const cards = host.getByRole('listitem').filter({ has: host.getByRole('heading', { level: 2 }) });
  await expect(cards.nth(0)).toContainText('Squadra Fucsia3');
  await expect(cards.nth(1)).toContainText('Squadra Turchese0');
  await expect(anna.getByText('In testa')).toBeVisible();
  await expect(anna.getByText('La squadra guadagna 3 punti.')).toBeVisible();
  await anna.reload();
  await expect(anna.getByText('In testa')).toBeVisible();

  host.once('dialog', (dialog) => dialog.dismiss());
  await button(host, 'Termina torneo').click();
  await expect(standings(host)).toBeVisible();
  host.once('dialog', (dialog) => dialog.accept());
  await button(host, 'Termina torneo').click();
  await expect(button(host, 'Inizia torneo')).toBeVisible();
  await expect(answers(anna)).toHaveCount(2);
});
