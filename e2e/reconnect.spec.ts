import type { Page, Request } from '@playwright/test';
import { answer, answers, button, expect, expectLetters, expectSameQuestion, guess, readCode, startMatch, startWithWordOf, test } from './fixtures';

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

const isListening = (request: Request) => request.method() === 'GET' && request.url().includes('transport=polling');

// On a slow line many messages come in one go. From the next news on, what the room says waits, and then arrives all together.
// What the phone says still goes through.
async function holdLine(phone: Page, bringNews: () => Promise<void>) {
  let requests = 0;
  let open = () => {};
  const line = new Promise<void>((resolve) => (open = resolve));
  await phone.route(/transport=polling/, async (route) => {
    if (isListening(route.request())) {
      requests++;
      await line;
    }
    await route.continue();
  });
  // The request already on its way comes back with these.
  await bringNews();
  await expect.poll(() => requests).toBe(1);
  // Returns everything that arrived together.
  return async () => {
    const together = phone.waitForResponse((r) => isListening(r.request()));
    open();
    return (await together).text();
  };
}

const sent = (phone: Page, event: string) => phone.waitForResponse((r) => r.request().postData()?.includes(event) ?? false);

// The reply to a phone that comes back is the oldest of the messages.
test('a phone that comes back does not return to the question of a match that is over', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna', hangWebSockets);
  const bruno = await game.join(host, 'Bruno');
  await startMatch(host);
  await expect(answers(anna).first()).toBeEnabled();
  const arrive = await holdLine(anna, () => answer(bruno, 'right'));

  const asked = sent(anna, 'player:resume');
  await anna.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await asked;
  await button(host, 'Termina').click();
  await expect(button(host, 'Inizia partita')).toBeVisible();
  expect(await arrive()).toMatch(/"playerId".*"room:state".*"room:state"/s);

  await expect(anna.getByText('Gioco scelto')).toBeVisible();
  await startMatch(host);
  await answer(anna, 'right');
  await expect(host.getByText('Risposte: 1/2')).toBeVisible();
});

test('an answer confirmed together with the next question does not lock it', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna', hangWebSockets);
  const bruno = await game.join(host, 'Bruno');
  await startMatch(host);
  await expect(answers(anna).first()).toBeEnabled();
  const arrive = await holdLine(anna, () => answer(bruno, 'right'));

  await answer(anna, 'right');
  await button(host, 'Prossima domanda').click();
  await expect(host.getByText('Domanda 2/5')).toBeVisible();
  expect(await arrive()).toMatch(/"choice".*"room:state".*"room:state"/s);

  await expectSameQuestion(host, [anna]);
  await expect(anna.getByRole('status')).toHaveText('Scegli la risposta');
  await answer(anna, 'right');
  await expect(host.getByText('Risposte: 1/2')).toBeVisible();
});

test('a guess confirmed together with a hint does not take the new letter away', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna', hangWebSockets);
  const bruno = await game.join(host, 'Bruno');
  const word = await startWithWordOf(host, anna, 6);
  const arrive = await holdLine(anna, () => guess(bruno, 'sbagliata'));

  const asked = sent(anna, 'player:guess');
  await guess(anna, 'sbagliata');
  await asked;
  await button(host, 'Aiuto').click();
  await expectLetters(host, word.slice(0, 2));
  expect(await arrive()).toMatch(/"outcome".*"player:own"/s);

  await expect(anna.getByText('Errori 1/12')).toBeVisible();
  await expectLetters(anna, word.slice(0, 3));
});

test('a tap on the question of a match that is over does not count in the next one', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna', hangWebSockets);
  const bruno = await game.join(host, 'Bruno');
  await startMatch(host);
  await expect(answers(anna).first()).toBeEnabled();
  const arrive = await holdLine(anna, () => answer(bruno, 'right'));

  await button(host, 'Termina').click();
  await startMatch(host);
  // Nothing tells this phone that the question has changed.
  const tapped = sent(anna, 'player:answer');
  await answers(anna).first().click();
  await tapped;
  // The first answer that counts is the one of Bruno.
  await answer(bruno, 'right');
  await expect(host.getByText('Risposte: 1/2')).toBeVisible();
  await arrive();

  await expectSameQuestion(host, [anna]);
  await expect(anna.getByRole('status')).toHaveText('Scegli la risposta');
  await answer(anna, 'right');
  await expect(button(host, 'Prossima domanda')).toBeVisible();
});

test('a phone that joins while the match starts sees the first question', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.openPhone('/play', hangWebSockets);
  const code = await readCode(host);
  await anna.getByLabel('Il tuo nome').fill('Anna');
  const join = async (room: string) => {
    await anna.getByLabel('Codice stanza').fill(room);
    await button(anna, 'Entra in gioco').click();
  };
  const arrive = await holdLine(anna, async () => {
    await join(code === 'BBBB' ? 'CCCC' : 'BBBB');
    await expect(anna.getByRole('alert')).toContainText('Stanza non trovata');
  });

  await join(code);
  await expect(host.getByText('Giocatori 1')).toBeVisible();
  await startMatch(host);
  expect(await arrive()).toMatch(/"playerToken".*"room:state".*"room:state"/s);
  await expectSameQuestion(host, [anna]);
  await expect(answers(anna)).toHaveCount(4);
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
