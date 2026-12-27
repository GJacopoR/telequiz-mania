import type { Page } from '@playwright/test';
import { DESKTOP, expectFits, PORTRAIT, ROTATED } from './fit';
import { answer, answers, button, chooseScoring, expect, guess, hiddenWord, joinTeam, REVEAL_TIMEOUT, roomCode, startCatena, startFilo, startMatch, test, threadOf, turnOn, type Game } from './fixtures';

const speakSlowly = (host: Page, msPerChar: number) => host.evaluate((ms) => ((window as { speechMsPerChar?: number }).speechMsPerChar = ms), msPerChar);

async function twoTeams(game: Game, host: Page) {
  await button(host, 'Squadre').click();
  const phones = [];
  for (const [name, team] of [['Anna', 'Fucsia'], ['Aldo', 'Fucsia'], ['Bruno', 'Turchese']]) {
    const phone = await game.join(host, name);
    await joinTeam(phone, `Squadra ${team}`);
    phones.push(phone);
  }
  return phones;
}

test('the settings open from the lobby, say what they do, and close in every usual way', async ({ game }) => {
  const host = await game.openHost();
  const opener = button(host, /^Impostazioni/);
  await expect(opener).toHaveAccessibleName('Impostazioni. Telio spento · Rispondono tutti');
  const panel = host.getByRole('dialog', { name: 'Impostazioni' });
  // A double click opens it, and does not close it at once.
  await opener.dblclick();
  await host.waitForTimeout(400);
  await expect(panel).toBeVisible();
  const scoring = panel.getByRole('group', { name: 'Chi fa punti' });
  await expect(scoring.getByRole('button', { name: 'Rispondono tutti' })).toHaveAttribute('aria-pressed', 'true');
  await expect(panel).toContainText('A squadre vale la media.');
  await scoring.getByRole('button', { name: 'Vince il primo' }).click();
  await expect(panel).toContainText('La prima risposta giusta prende i punti');
  await expect(panel.getByRole('switch')).toHaveCount(4);
  await expect(panel.getByRole('switch', { name: 'Audio' })).toBeChecked();
  // Without the presenter there is nobody to wait for.
  await expect(panel.getByRole('switch', { name: 'Aspetta Telio' })).toBeDisabled();
  await expect(panel.getByRole('switch', { name: 'Aspetta Telio' })).toHaveAccessibleDescription(/Prima accendi il presentatore\.$/);
  for (const name of ['Presentatore', 'Aspetta Telio', 'Automatico']) {
    const control = panel.getByRole('switch', { name });
    await expect(control).not.toBeChecked();
    await control.click();
    await expect(control).toBeChecked();
  }
  // Turned off with the presenter, it finds the choice again when he comes back.
  await panel.getByRole('switch', { name: 'Presentatore' }).click();
  await expect(panel.getByRole('switch', { name: 'Aspetta Telio' })).toBeDisabled();
  await expect(panel.getByRole('switch', { name: 'Aspetta Telio' })).not.toBeChecked();
  await panel.getByRole('switch', { name: 'Presentatore' }).click();
  await expect(panel.getByRole('switch', { name: 'Aspetta Telio' })).toBeChecked();
  // Beside the lobby, which stays in sight.
  const [box, code] = [await panel.boundingBox(), await roomCode(host).boundingBox()];
  expect(box!.x).toBeGreaterThan(code!.x + code!.width);
  await expectFits(host, 'settings', [...DESKTOP, ...PORTRAIT]);
  // On a phone on its side the lobby scrolls, and the panel stays over it.
  for (const [width, height] of ROTATED) {
    await host.setViewportSize({ width, height });
    await expect(panel).toBeInViewport({ ratio: 1 });
    await button(host, 'Fatto').click({ trial: true });
  }
  await host.setViewportSize({ width: 1366, height: 650 });

  await host.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(opener).toHaveAccessibleName('Impostazioni. Telio acceso · Vince il primo');
  await expectFits(host, 'lobby with settings', DESKTOP);
  await button(host, 'Torneo').click();
  await expectFits(host, 'tournament lobby with settings', DESKTOP);
  await host.setViewportSize({ width: 1366, height: 650 });
  await opener.click();
  await host.mouse.click(5, 300);
  await expect(panel).toHaveCount(0);

  // They belong to the room: a reload finds them again.
  await host.reload();
  await expect(opener).toContainText('Vince il primo');
  await opener.click();
  await expect(panel.getByRole('switch', { name: 'Aspetta Telio' })).toBeChecked();
});

test('the settings also open during a match, stay open from one screen to the next, and never pause it', async ({ game }) => {
  const host = await game.openHost();
  await turnOn(host, 'Presentatore');
  const anna = await game.join(host, 'Anna');
  await speakSlowly(host, 1_000);
  await button(host, 'Inizia partita').click();
  await expect(host.getByRole('heading', { name: 'Benvenuti!' })).toBeVisible();

  const opener = button(host, /^Impostazioni/);
  const panel = host.getByRole('dialog', { name: 'Impostazioni' });
  await opener.click();
  await expect(panel).toBeVisible();
  // Without him the opening is over, and the panel is still there.
  await panel.getByRole('switch', { name: 'Presentatore' }).click();
  await expect(host.getByText('Domanda 1/10')).toBeVisible();
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('switch', { name: 'Aspetta Telio' })).toBeDisabled();
  for (const choice of ['Rispondono tutti', 'Vince il primo']) await expect(button(panel, choice)).toBeDisabled();
  await expect(panel).toContainText('Si sceglie nella home, prima di cominciare.');

  await panel.getByRole('switch', { name: 'Presentatore' }).click();
  await panel.getByRole('switch', { name: 'Aspetta Telio' }).click();
  await expect(panel.getByRole('switch', { name: 'Aspetta Telio' })).toBeChecked();
  await panel.getByRole('switch', { name: 'Automatico' }).click();
  await answer(anna, 'right');
  await expect(host.getByRole('heading', { name: 'Classifica' })).toBeVisible({ timeout: REVEAL_TIMEOUT });
  await expect(panel).toBeVisible();
  await button(host, 'Fatto').click();
  await expect(panel).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(button(host, 'Automatico: ON')).toBeVisible();
  await expect(host.getByText('Telio sta leggendo: tra poco si risponde')).toBeVisible({ timeout: 15_000 });
  await opener.click();
  await panel.getByRole('switch', { name: 'Aspetta Telio' }).click();
  await expect(answers(anna).first()).toBeEnabled();

  // On a phone as the host, in both directions.
  await button(host, 'Fatto').click();
  for (const [width, height] of [...ROTATED, ...PORTRAIT]) {
    await host.setViewportSize({ width, height });
    await opener.click();
    await expect(panel).toBeInViewport({ ratio: 0.99 });
    await button(host, 'Fatto').click();
    await expect(button(host, /^Termina/)).toBeInViewport({ ratio: 0.99 });
  }
});

test('teams where everyone answers: a fast player leaves time to the others, in catena and in filo', async ({ game }) => {
  const host = await game.openHost();
  const [anna, aldo, bruno] = await twoTeams(game, host);
  await startCatena(host);
  await expect(host.locator('[data-team=a]')).toHaveText('Fucsia 0/2');

  await guess(bruno, await hiddenWord(bruno));
  await expect(bruno.getByText('Indovinato! In attesa degli altri…')).toBeVisible();
  await expect(host.locator('[data-team=b]')).toHaveText('Turchese 1/1');
  await guess(anna, 'sbagliata');
  await expect(anna.getByText('Errori 1/12')).toBeVisible();
  await expect(anna.getByText('Già provate')).toHaveCount(0);
  await expect(aldo.getByText('Errori')).toHaveCount(0);
  // Half a second between two guesses of the same player.
  await anna.waitForTimeout(600);
  await guess(anna, await hiddenWord(anna));
  await expect(host.locator('[data-team=a]')).toHaveText('Fucsia 1/2');
  await guess(aldo, await hiddenWord(aldo));

  await expect(anna.getByText(/^Squadra: \+1[1-4]\d\d pt$/)).toBeVisible();
  await expect(anna.getByText('1 errore: −100')).toBeVisible();
  await expect(aldo.getByText('Nessun errore!')).toBeVisible();
  await expect(host.locator('[data-team=a]')).toHaveText(/^Fucsia \+1[1-4]\d\d$/);
  await expect(host.locator('[data-team=b]')).toHaveText(/^Turchese \+1[34]\d\d$/);

  await button(host, 'Termina partita').click();
  await startFilo(host, 3);
  const { word } = await threadOf(anna);
  await guess(anna, word);
  await guess(bruno, word);
  await expect(host.locator('[data-team=a]')).toHaveText('Fucsia 1/2');
  await button(host, 'Salta').click();
  // Aldo did not find it, so the team gets half.
  await expect(anna.getByText('Squadra: +500 pt')).toBeVisible();
  await expect(anna.getByText('con 1 indizio')).toBeVisible();
  await expect(aldo.getByRole('heading', { name: `Era ${word}` })).toBeVisible();
  await expect(aldo.getByText('Squadra: +500 pt')).toBeVisible();
  await expect(bruno.getByText('Squadra: +1000 pt')).toBeVisible();
});

test('a quiz race: a wrong answer leaves out one player, the first right one closes the question', async ({ game }) => {
  const host = await game.openHost();
  await chooseScoring(host, 'Vince il primo');
  const [anna, aldo, bruno] = await twoTeams(game, host);
  await expect(anna.getByText('10 domande · Vince il primo')).toBeVisible();
  await startMatch(host);

  await expect(anna.getByRole('status')).toHaveText('Vince il primo che indovina!');
  await answer(anna, 'wrong');
  await expect(host.locator('[data-team=a]')).toHaveText('Fucsia 1/2');
  await expect(anna.getByRole('status')).toHaveText('Risposta inviata — in attesa…');
  await answer(aldo, 'right');
  await expect(host.locator('[data-team=a]')).toHaveText(/^Fucsia \+1[34]\d\d$/);
  await expect(host.locator('[data-team=b]')).toHaveText('Turchese +0');
  await expect(aldo.getByRole('heading', { name: 'Risposta esatta!' })).toBeVisible();
  await expect(anna.getByRole('heading', { name: 'Risposta errata' })).toBeVisible();
  await expect(anna.getByText(/^Squadra: \+1[34]\d\d pt$/)).toBeVisible();
  await expect(bruno.getByRole('heading', { name: 'Troppo tardi!' })).toBeVisible();
  await expect(bruno.getByText('Punto alla Squadra Fucsia')).toBeVisible();

  await button(host, 'Prossima domanda').click();
  await expect(host.getByText('Domanda 2/5')).toBeVisible();
  await answer(aldo, 'right');
  // A teammate who had no time to answer shares the points all the same.
  await expect(anna.getByText('L’ha indovinata Aldo!')).toBeVisible();
});

test('a race without teams, in all three games', async ({ game }) => {
  const host = await game.openHost();
  await chooseScoring(host, 'Vince il primo');
  const anna = await game.join(host, 'Anna');
  const bruno = await game.join(host, 'Zia Giuseppina');
  await startMatch(host);
  await answer(bruno, 'right');
  await expect(host.getByText('Primo: Zia Giuseppina')).toBeVisible();
  await expect(anna.getByRole('heading', { name: 'Troppo tardi!' })).toBeVisible();
  await expect(anna.getByText('L’ha indovinata Zia Giuseppina!')).toBeVisible();
  await expectFits(host, 'who was first', [...DESKTOP, ...ROTATED]);
  await expectFits(anna, 'too late', [...PORTRAIT, ...ROTATED]);
  await host.setViewportSize({ width: 1366, height: 650 });

  await button(host, 'Termina partita').click();
  await startCatena(host);
  await guess(anna, await hiddenWord(anna));
  await expect(anna.getByText('L’hai indovinata tu!')).toBeVisible();
  await expect(bruno.getByText('L’ha indovinata Anna!')).toBeVisible();
  await expect(host.getByText('Primo: Anna')).toBeVisible();

  await button(host, 'Termina partita').click();
  await startFilo(host, 3);
  await guess(bruno, (await threadOf(bruno)).word);
  await expect(anna.getByText('L’ha indovinata Zia Giuseppina!')).toBeVisible();
  await expectFits(host, 'who was first in filo', [...DESKTOP, ...ROTATED]);
});

test('with "Aspetta Telio" nobody can answer until he has read the question, or the host skips him', async ({ game }) => {
  const host = await game.openHost();
  await turnOn(host, 'Presentatore');
  await turnOn(host, 'Aspetta Telio');
  const anna = await game.join(host, 'Anna');
  await button(host, 'Inizia partita').click();
  await button(host, 'Salta').click({ timeout: 2_000 }).catch(() => {});
  await expect(host.getByText('Domanda 1/10')).toBeVisible();
  // The fake voice says the first one at once. The next one takes its time.
  await expect(host.getByRole('timer')).toBeVisible();
  await speakSlowly(host, 60);
  await button(host, 'Salta il tempo').click();
  await button(host, 'Prossima domanda').click();
  await expect(host.getByText('Domanda 2/10')).toBeVisible();

  await expect(host.getByText('Telio sta leggendo: tra poco si risponde')).toBeVisible();
  await expect(host.getByRole('timer')).toHaveCount(0);
  const top = () => host.locator('ol').evaluate((list) => Math.round(list.getBoundingClientRect().top / 10));
  const before = await top();
  await expect(anna.getByRole('status')).toHaveText('Telio sta leggendo…');
  await expect(answers(anna)).toHaveCount(4);
  for (const option of await answers(anna).all()) await expect(option).toBeDisabled();
  await expect(host.getByRole('timer')).toHaveText(/^(20|19)$/, { timeout: 12_000 });
  // Nothing jumps on the TV when the timer comes.
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
  await expect(anna.getByRole('status')).toHaveText('Scegli la risposta');
  await answer(anna, 'right');
  await expect(anna.getByText(/^\+1[45]\d\d pt$/)).toBeVisible();

  await speakSlowly(host, 1_000);
  // A double click on any of these buttons does the work of one.
  await button(host, 'Prossima domanda').dblclick();
  await host.waitForTimeout(300);
  await expect(host.getByText('Telio sta leggendo: tra poco si risponde')).toBeVisible();
  await expectFits(host, 'reading', [...DESKTOP, ...ROTATED]);
  await expectFits(anna, 'reading on the phone', [...PORTRAIT, ...ROTATED]);
  await host.setViewportSize({ width: 1366, height: 650 });
  await button(host, 'Salta lettura').dblclick();
  await expect(answers(anna).first()).toBeEnabled();
  await expect(host.getByRole('timer')).toBeVisible();

  // Without his voice there is nothing to wait for.
  await button(host, 'Salta il tempo').click();
  await host.setViewportSize({ width: 844, height: 330 });
  await button(host, 'Prossima domanda').dblclick();
  await host.waitForTimeout(300);
  await expect(host.getByText('Telio sta leggendo: tra poco si risponde')).toBeVisible();
  // On a phone only the settings have room for this button.
  await expect(button(host, 'Presentatore: ON')).toHaveCount(0);
  await button(host, /^Impostazioni/).click();
  await host.getByRole('switch', { name: 'Presentatore' }).click();
  await expect(answers(anna).first()).toBeEnabled();
  await expect(host.getByRole('timer')).toBeVisible();
});
