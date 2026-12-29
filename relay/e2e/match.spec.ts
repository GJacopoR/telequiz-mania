import type { Page } from '@playwright/test';
import { answer, answers, boardOf, button, callLetter, chooseScoring, correctIndex, expectSameQuestion, guess, guessPhrase, hiddenWord, phraseOf, readCode, startCatena, startFilo, startLettere, startMatch, threadOf } from '../../e2e/fixtures';
import { createSealer, toBytes } from '../../client/src/relay/crypto';
import { expect, expectInSync, note, quizOf, roomOf, stateOf, test } from './stage';

for (const [round, questions] of [5, 5, 10].entries()) {
  test(`a whole quiz of ${questions} questions with two phones, round ${round + 1}`, async ({ stage }) => {
    const { host, anna, bruno } = await stage.party();
    const before = [host, anna, bruno].map((d) => d.sent.length);
    await startMatch(host.page, questions);
    let expectedAnna = 0;
    for (let i = 1; i <= questions; i++) {
      for (const { page } of [anna, bruno]) await expect(answers(page)).toHaveCount(4);
      const right = await correctIndex(anna.page);
      await Promise.all([answer(anna.page, 'right'), answer(bruno.page, i % 2 ? 'wrong' : 'right')]);
      await expect.poll(async () => (await quizOf(host.page)).step, { intervals: [50] }).toBe('reveal');
      const { game, players } = (await roomOf(host.page)) as any;
      // The results follow the order in which the phones joined, and here they join together.
      const resultOf = (nickname: string) => game.results.find((r: any) => r.playerId === players.find((p: any) => p.nickname === nickname).id);
      expect(game.correctIndex).toBe(right);
      // No answer is lost, and each one is the one that was tapped.
      expect(['Anna Prova', 'Bruno Prova'].map((name) => resultOf(name).choice)).toEqual([right, i % 2 ? (right + 1) % 4 : right]);
      expectedAnna += resultOf('Anna Prova').points;
      await expectInSync(host.page, [anna.page, bruno.page]);
      await button(host.page, i === questions ? 'Vai al podio' : 'Prossima domanda').click();
    }
    await expect.poll(async () => (await quizOf(host.page)).step).toBe('finished');
    await expectInSync(host.page, [anna.page, bruno.page]);
    expect((await quizOf(host.page)).standings[0]).toMatchObject({ nickname: 'Anna Prova', score: expectedAnna, rank: 1 });

    const times = (await Promise.all([anna, bruno].map(({ page }) => page.evaluate(() => JSON.parse(localStorage['telequiz:relayReport']) as any[]))))
      .flat()
      .filter((e) => e.kind === 'ack' && e.event === 'player:answer')
      .map((e) => e.ms)
      .sort((a, b) => a - b);
    expect(times).toHaveLength(questions * 2);
    const frames = [host, anna, bruno].map((d, i) => d.sent.length - before[i]);
    note(`quiz da ${questions}: ${times.length} risposte, metà entro ${times[times.length / 2]} ms, massimo ${times.at(-1)} ms (rete interna del Mac)`);
    note(`quiz da ${questions}: messaggi al relay ${frames.reduce((a, b) => a + b)} (host ${frames[0]})`);
  });
}

test('20 questions without a time limit, hosted by a page, up to the podium', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  await startMatch(host.page, 20);
  await expect(host.page.getByText('Senza tempo: si va avanti quando avete risposto tutti')).toBeVisible();
  await expect(bruno.page.getByText('Senza tempo: rispondi con calma')).toBeVisible();

  // Longer than a normal question lasts. Meanwhile a phone that has answered loses its line, and its answer stays.
  await answer(anna.page, 'right');
  await expect.poll(async () => (await quizOf(host.page)).answeredIds).toHaveLength(1);
  anna.wire.cut();
  await host.page.waitForTimeout(21_000);
  expect(await quizOf(host.page)).toMatchObject({ step: 'question', index: 0, isTimed: false, endsAt: null });
  anna.wire.restore();
  await expectInSync(host.page, [anna.page, bruno.page], 30_000);
  await answer(bruno.page, 'right');
  await expect.poll(async () => (await quizOf(host.page)).results?.map((r: any) => r.points)).toEqual([1, 1]);
  await button(host.page, 'Prossima domanda').click();

  // Nobody answers, and the host closes the question.
  await expect(host.page.getByText('Domanda 2/20')).toBeVisible();
  await button(host.page, 'Chiudi domanda').click();
  await expect(anna.page.getByRole('heading', { name: 'Nessuna risposta' })).toBeVisible();
  await button(host.page, 'Prossima domanda').click();

  for (let i = 3; i <= 20; i++) {
    await expect(host.page.getByText(`Domanda ${i}/20`)).toBeVisible();
    await expectSameQuestion(host.page, [anna.page, bruno.page]);
    await Promise.all([answer(anna.page, 'right'), answer(bruno.page, i % 2 ? 'wrong' : 'right')]);
    await button(host.page, i === 20 ? 'Vai al podio' : 'Prossima domanda').click();
  }
  await expect.poll(async () => (await quizOf(host.page)).step).toBe('finished');
  await expectInSync(host.page, [anna.page, bruno.page]);
  expect((await quizOf(anna.page)).standings.map((s: any) => [s.nickname, s.score, s.rank])).toEqual([['Anna Prova', 19, 1], ['Bruno Prova', 10, 2]]);
});

test('nothing readable crosses the relay, or stays on its disk', async ({ stage }) => {
  const { host, link, anna, bruno } = await stage.party();
  const code = await readCode(host.page);
  await startMatch(host.page);
  const { text, options } = (await quizOf(anna.page)).question;
  await answer(anna.page, 'right');
  await answer(bruno.page, 'wrong');
  await expect.poll(async () => (await quizOf(host.page)).step).toBe('reveal');
  await host.page.reload();
  await expectInSync(host.page, [anna.page, bruno.page]);

  const devices = [host, anna, bruno];
  const frames = devices.flatMap((d) => [...d.sent, ...d.received]);
  // The key, and where a page says to go: browsers leave out what follows the #, but the tool shows it.
  const requests = devices.flatMap((d) => d.requests).map((r) => r.replace(/#k=[\w-]+/, ''));
  const { key, secret, room } = await host.page.evaluate(() => JSON.parse(localStorage['telequiz:relayHost']));
  const tokens = await Promise.all([anna, bruno].map(async ({ page }) => (await stateOf(page)).playerToken!));
  const ids = (await roomOf(host.page)).players.map((p) => p.id);
  const secrets = ['Anna Prova', 'Bruno', 'Prova', text, ...options, key, secret, ...tokens, ...ids, 'player:join', 'room:state', 'correctIndex'];
  // A few letters in a row, as in the answer "Up", come up by chance in sealed text. A short word is looked for between quotes,
  // as it would be in readable messages: sealed text has none.
  const foundIn = (place: string) => secrets.filter((s) => (/^[\w-]{1,4}$/.test(s) ? new RegExp(`"${s}\\\\*"`).test(place) : place.includes(s)));
  for (const place of [frames.join('\n'), stage.relay.stored(), stage.relay.output, requests.filter((r) => r.startsWith('WS')).join('\n')]) {
    expect(place.length).toBeGreaterThan(0);
    expect(foundIn(place)).toEqual([]);
  }
  expect([key, secret, ...tokens, 'Anna'].filter((s) => requests.join('\n').includes(s))).toEqual([]);
  // Letters of the code could come up by chance in sealed text, so it is looked for as a word.
  expect(frames.join('\n')).not.toMatch(new RegExp(`\\b${code}\\b`));
  // The disk keeps a hash of the host's token, not the token.
  const token = JSON.parse(host.sent.find((f) => f.includes('claim'))!).token;
  expect(stage.relay.stored()).not.toContain(token);
  expect(stage.relay.stored()).toContain('owner');

  // The search works: with the key, the same frames do say all this.
  const down = await createSealer(toBytes(key), `${room} down`);
  const opened = await Promise.all(anna.received.map((f) => JSON.parse(f === 'pong' ? '{}' : f)).filter((f) => f.d).map((f) => down.open(f.d)));
  const readable = JSON.stringify(opened);
  expect(foundIn(readable)).toEqual(expect.arrayContaining(['Anna Prova', 'Bruno', 'Prova', text, ...options, ...ids, 'room:state', 'correctIndex']));
  expect(link).toContain(`#k=${key}`);
  note(`in chiaro: niente in ${frames.length} messaggi, ${requests.length} richieste e ${Math.round(stage.relay.stored().length / 1024)} KB su disco; controprova con la chiave riuscita`);
});

// As the lobby says. The Quiz is in one-page.spec.ts.
for (const [title, selectedGame, start, wordOf] of [
  ['La Catena', 'catena', startCatena, hiddenWord],
  ['Il Filo Comune', 'filo', startFilo, async (page: Page) => (await threadOf(page)).word],
] as const) {
  test(`${title} works through the relay, and a reload brings everyone back to the lobby`, async ({ stage }) => {
    const { host, anna, bruno } = await stage.party();
    await start(host.page);
    await expect(anna.page.getByLabel('La tua parola')).toBeVisible();
    const word = await wordOf(anna.page);
    for (const { page } of [anna, bruno]) await guess(page, word);
    await expect.poll(async () => (await roomOf(host.page)).game?.step).toBe('reveal');
    await host.page.reload();
    await expectInSync(host.page, [anna.page, bruno.page]);
    expect(await roomOf(anna.page)).toMatchObject({ phase: 'lobby', selectedGame });
  });
}

test('Lettera dopo lettera works through the relay: the letters called, the board stopped by one phone, and the phrase', async ({ stage }) => {
  const { host, anna, bruno } = await stage.party();
  await chooseScoring(host.page, 'Vince il primo');
  await startLettere(host.page);
  await callLetter(anna.page, 'R');
  await callLetter(bruno.page, 'S');
  await expect(boardOf(host.page)).toBeVisible();
  const phrase = await phraseOf(host.page);
  await button(anna.page, 'Fermo!').click();
  await expect(anna.page.getByLabel('La tua frase')).toBeFocused();
  await expect(bruno.page.getByText('Risponde Anna Prova…')).toBeVisible();
  await guessPhrase(anna.page, phrase);
  await expect(anna.page.getByText('L’hai indovinata tu!')).toBeVisible();
  await expect(bruno.page.getByText('L’ha indovinata Anna Prova!')).toBeVisible();
  await host.page.reload();
  await expectInSync(host.page, [anna.page, bruno.page]);
  expect(await roomOf(anna.page)).toMatchObject({ phase: 'lobby', selectedGame: 'lettere' });
});

for (const [title, start] of [['La Catena', startCatena], ['Il Filo Comune', startFilo]] as const) {
  test(`${title}: a word stays in the field when the room changes while it is typed`, async ({ stage }) => {
    const { host, anna, bruno } = await stage.party();
    await start(host.page);
    for (const { page } of [anna, bruno]) {
      const field = page.getByLabel('La tua parola');
      await expect(field).toBeVisible();
      // The new state of the room lands in the same instant as the letter, before the page has read it.
      await page.evaluate(() => {
        const store = window.telequiz as unknown as { setState(change: object): void };
        document.addEventListener('input', () => store.setState({ room: { ...window.telequiz.getState().room } }), true);
      });
      await field.pressSequentially('sbagliata');
      await expect(field).toHaveValue('sbagliata');
      await button(page, 'Invia').click();
      await expect(page.getByRole('status')).toContainText('“sbagliata” non è giusta');
      await expect(field).toHaveValue('');
      await expect(field).toBeFocused();
    }
  });
}
