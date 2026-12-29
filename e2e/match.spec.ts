import { answer, answers, button, expect, expectSameQuestion, readCode, REVEAL_TIMEOUT, startMatch, test, turnOn } from './fixtures';

test('a full match, from the lobby to a second game', async ({ game }) => {
  const host = await game.openHost();
  await expect(button(host, 'Inizia partita')).toBeDisabled();
  await expect(host.getByRole('region', { name: 'Scegli il gioco' }).getByRole('button')).toHaveText(['Quiz a risposta multipla', 'La Catena di Parole', 'Il Filo Comune', 'Lettera dopo lettera']);

  const anna = await game.join(host, 'Anna');
  const bruno = await game.join(host, 'Bruno');
  await expect(host.getByText('Giocatori 2')).toBeVisible();
  await startMatch(host);

  for (let i = 1; i <= 5; i++) {
    const question = await host.getByRole('heading', { level: 1 }).textContent();
    await expect(anna.getByRole('heading', { level: 1 })).toHaveText(question!);

    await answer(anna, 'right');
    await expect(anna.getByRole('status')).toHaveText('Risposta inviata — in attesa…');
    await expect(host.getByText('Risposte: 1/2')).toBeVisible();
    await answer(bruno, 'wrong');

    await expect(anna.getByRole('heading', { name: 'Risposta esatta!' })).toBeVisible();
    await expect(bruno.getByRole('heading', { name: 'Risposta errata' })).toBeVisible();
    await expect(host.getByText('1 risposta esatta')).toBeVisible();

    if (i === 1) {
      await expect(host.getByRole('heading', { name: 'Classifica' })).toBeVisible({ timeout: REVEAL_TIMEOUT });
      await expect(host.getByRole('listitem').first()).toContainText('Anna');
    }
    await button(host, i === 5 ? 'Vai al podio' : 'Prossima domanda').click();
    if (i < 5) await expect(host.getByText(`Domanda ${i + 1}/5`)).toBeVisible();
  }

  await expect(host.getByRole('heading', { name: 'Podio finale' })).toBeVisible();
  await expect(anna.getByText('1° su 2')).toBeVisible();
  await expect(bruno.getByText('2° su 2')).toBeVisible();
  await expect(bruno.getByText('0 punti')).toBeVisible();

  await button(host, 'Gioca ancora').click();
  await expect(answers(anna)).toHaveCount(4);
  await expect(anna.getByText('0 pt')).toBeVisible();
  await button(host, /^Termina/).click();
  await expect(anna.getByText('Gioco scelto')).toBeVisible();
});

test('the question ends by itself when the time runs out', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await startMatch(host);
  await expect(anna.getByRole('heading', { name: 'Tempo scaduto' })).toBeVisible({ timeout: 22_000 });
});

test('20 questions without a time limit, up to the podium', async ({ game }) => {
  // One question stays open longer than a normal one lasts.
  test.slow();
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  const bruno = await game.join(host, 'Bruno');
  await button(host, '20 domande · Senza tempo').click();
  await expect(anna.getByText('20 domande · Senza tempo')).toBeVisible();
  await startMatch(host, 20);
  await expect(host.getByText('Senza tempo: si va avanti quando avete risposto tutti')).toBeVisible();
  await expect(anna.getByText('Senza tempo: rispondi con calma')).toBeVisible();
  for (const page of [host, anna]) await expect(page.getByRole('timer')).toHaveCount(0);

  await answer(anna, 'right');
  await host.waitForTimeout(21_000);
  await expect(host.getByText('Risposte: 1/2')).toBeVisible();
  await answer(bruno, 'right');
  for (const phone of [anna, bruno]) await expect(phone.getByText('+1 pt')).toBeVisible();
  await button(host, 'Prossima domanda').click();

  // Nobody answers, and the host closes the question.
  await expect(host.getByText('Domanda 2/20')).toBeVisible();
  await expect(answers(anna)).toHaveCount(4);
  await button(host, 'Chiudi domanda').click();
  await expect(anna.getByRole('heading', { name: 'Nessuna risposta' })).toBeVisible();
  await button(host, 'Prossima domanda').click();

  for (let i = 3; i <= 20; i++) {
    await expect(host.getByText(`Domanda ${i}/20`)).toBeVisible();
    await expectSameQuestion(host, [anna, bruno]);
    await Promise.all([answer(anna, i % 2 ? 'right' : 'wrong'), answer(bruno, i % 2 ? 'wrong' : 'right')]);
    await button(host, i === 20 ? 'Vai al podio' : 'Prossima domanda').click();
  }
  await expect(host.getByRole('heading', { name: 'Podio finale' })).toBeVisible();
  for (const phone of [anna, bruno]) {
    await expect(phone.getByText('1° su 2')).toBeVisible();
    await expect(phone.getByText('10 punti')).toBeVisible();
  }
});

test('joining reports wrong codes and names already taken', async ({ game }) => {
  const host = await game.openHost();
  await game.join(host, 'Anna');
  const phone = await game.openPhone('/play?room=AAAA');
  await phone.getByLabel('Il tuo nome').fill('anna');
  await button(phone, 'Entra in gioco').click();
  await expect(phone.getByRole('alert')).toContainText('Stanza non trovata');
  await phone.getByLabel('Codice stanza').fill((await readCode(host)).toLowerCase());
  await button(phone, 'Entra in gioco').click();
  await expect(phone.getByRole('alert')).toContainText('già in gioco');
});

test('a removed player is told and can come back', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await button(host, 'Rimuovi Anna').click();
  await expect(anna.getByRole('alert')).toContainText('L’host ti ha tolto dalla stanza');
  await button(anna, 'Entra in gioco').click();
  await expect(host.getByText('Giocatori 1')).toBeVisible();
});

test('sound and presenter choices survive a reload', async ({ game }) => {
  const host = await game.openHost();
  await expect(button(host, /^Impostazioni/)).toContainText('Telio spento');
  await turnOn(host, 'Presentatore');
  await host.reload();
  await expect(button(host, /^Impostazioni/)).toContainText('Telio acceso');

  await game.join(host, 'Anna');
  await startMatch(host);
  await expect(host.getByRole('img', { name: 'Telio, il presentatore' })).toBeVisible();

  const sound = button(host, /^(Audio|Attiva audio)/);
  await expect(sound).toHaveAccessibleName('Audio: ON');
  await sound.click();
  await host.reload();
  await expect(sound).toHaveAccessibleName('Audio: OFF');
});
