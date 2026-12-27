import type { Request } from '@playwright/test';
import { answer, answers, button, expect, readCode, startMatch, test } from './fixtures';

test('a reload keeps the seat, the open question and the locked answer', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await game.join(host, 'Bruno');
  await startMatch(host);

  await anna.reload();
  await expect(answers(anna)).toHaveCount(4);
  await expect(answers(anna).first()).toBeEnabled();

  await answer(anna, 'right');
  const chosen = anna.locator('button[aria-pressed="true"]');
  const text = await chosen.textContent();
  await expect(host.getByText('Risposte: 1/2')).toBeVisible();
  await anna.reload();
  await expect(chosen).toHaveText(text!);
  await expect(chosen).toBeDisabled();
  await expect(anna.getByRole('status')).toHaveText('Risposta inviata — in attesa…');
});

test('the host screen comes back in the middle of a question', async ({ game }) => {
  const host = await game.openHost();
  await game.join(host, 'Anna');
  await startMatch(host);
  const question = await host.getByRole('heading', { level: 1 }).textContent();
  await host.reload();
  await expect(host.getByRole('heading', { level: 1 })).toHaveText(question!);
});

test('a lost connection recovers without rejoining', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await anna.goto('about:blank');
  await expect(host.getByText('non in linea')).toBeVisible();
  await anna.goto(`${game.server.url}/play`);
  await expect(anna.getByText('In linea')).toBeVisible();
  await expect(host.getByText('non in linea')).toBeHidden();
});

// WebKit bug 308073: after standby, every new WebSocket stays at CONNECTING while HTTP still works.
function hangWebSockets() {
  class Stuck extends EventTarget {
    readyState = 0;
    close() {}
  }
  Object.defineProperty(window, 'WebSocket', { value: Stuck });
}

test('a phone whose WebSocket hangs still joins, plays and comes back', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna', hangWebSockets);
  await game.join(host, 'Bruno');
  await startMatch(host);
  await answer(anna, 'right');
  await expect(host.getByText('Risposte: 1/2')).toBeVisible();
  await anna.reload();
  await expect(anna.getByRole('status')).toHaveText('Risposta inviata — in attesa…');
});

// On a slow line many messages come in one go, and the reply to a phone that comes back is the oldest of them.
test('a phone that comes back does not return to the question of a match that is over', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna', hangWebSockets);
  const bruno = await game.join(host, 'Bruno');
  await startMatch(host);
  await expect(answers(anna).first()).toBeEnabled();

  let requests = 0;
  let arrive = () => {};
  const line = new Promise<void>((resolve) => (arrive = resolve));
  const isListening = (request: Request) => request.method() === 'GET' && request.url().includes('transport=polling');
  await anna.route(/transport=polling/, async (route) => {
    if (isListening(route.request())) {
      requests++;
      await line;
    }
    await route.continue();
  });
  await answer(bruno, 'right');
  await expect.poll(() => requests).toBe(1);

  const asked = anna.waitForResponse((r) => r.request().postData()?.includes('player:resume') ?? false);
  await anna.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await asked;
  await button(host, 'Termina').click();
  await expect(button(host, 'Inizia partita')).toBeVisible();
  const together = anna.waitForResponse((r) => isListening(r.request()));
  arrive();
  expect(await (await together).text()).toMatch(/"playerId".*"room:state".*"room:state"/s);

  await expect(anna.getByText('Gioco scelto')).toBeVisible();
  await startMatch(host);
  await answer(anna, 'right');
  await expect(host.getByText('Risposte: 1/2')).toBeVisible();
});

test('after a server restart the host gets a new room and players can rejoin', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  const oldCode = await readCode(host);
  await game.server.stop();
  await expect(anna.getByText('Riconnessione…')).toBeVisible();
  await expect(host.getByText('Connessione al server in corso…')).toBeVisible();

  await game.server.start();
  await expect(anna.getByRole('alert')).toContainText('non è più disponibile');
  await expect.poll(() => readCode(host)).not.toBe(oldCode);
  await expect(anna.getByLabel('Il tuo nome')).toHaveValue('Anna');
  await anna.getByLabel('Codice stanza').fill(await readCode(host));
  await button(anna, 'Entra in gioco').click();
  await expect(host.getByText('Giocatori 1')).toBeVisible();
});
