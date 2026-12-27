import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import app from '../package.json' with { type: 'json' };
import quiz from '../server/src/bank/quiz.json' with { type: 'json' };
import { answer, button, expect, startMatch, test } from './fixtures';
import { expectFits, HOST_SIZES, PORTRAIT, ROTATED } from './fit';

test('every curiosity follows its answer on the TV and on phones', async ({ game }) => {
  test.slow();
  // Every question has been played except those with a curiosity, so they come first.
  const played = quiz.filter((q) => !('curiosita' in q)).map((q) => q.id);
  writeFileSync(join(game.server.dataDir, 'history.json'), JSON.stringify({ quiz: played, catena: [] }));
  await game.server.stop();
  await game.server.start();

  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await startMatch(host);
  let shown = 0;
  for (let i = 1; i <= 5; i++) {
    await answer(anna, 'right');
    await expect(button(host, i === 5 ? 'Vai al podio' : 'Prossima domanda')).toBeVisible();
    const curiosity = host.locator('[data-curiosity]');
    if (await curiosity.isVisible()) {
      shown++;
      const text = (await curiosity.textContent())!.replace('Lo sapevi? ', '');
      await expect(anna.getByText(text)).toBeVisible();
      // The longest curiosity and the longest options the content rules allow.
      await host.evaluate(() => {
        document.querySelector('[data-curiosity]')!.lastChild!.textContent = `${'Una curiosità lunga '.repeat(7)}.`.slice(0, 140);
        for (const option of document.querySelectorAll('ol > li span.break-words')) option.textContent = 'Una risposta molto lunghissima';
      });
      await expectFits(host, 'reveal with a curiosity', HOST_SIZES);
      await expectFits(anna, 'feedback with a curiosity', [...PORTRAIT, ...ROTATED]);
      await host.setViewportSize({ width: 1366, height: 650 });
    }
    // On a slow machine the last reveal can end during the checks, and the podium has no such button.
    if (i < 5) await button(host, 'Prossima domanda').click();
  }
  expect(shown).toBe(5);
});

test('the credits page lists the sources and their licenses, and says which version this is', async ({ game }) => {
  const page = await game.openPhone('/crediti');
  await expect(page.getByRole('heading', { name: 'Crediti' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Wikipedia in italiano' })).toHaveAttribute('href', 'https://it.wikipedia.org');
  await expect(page.getByRole('link', { name: 'Wikipedia in inglese' })).toHaveAttribute('href', 'https://en.wikipedia.org');
  await expect(page.getByText(/Condividi allo stesso modo 4\.0/)).toHaveCount(2);
  await expect(page.getByText(`Telequiz Mania, versione ${app.version}`)).toBeVisible();
  const landing = await game.openPhone('/');
  await landing.getByRole('link', { name: 'Crediti e fonti delle domande' }).click();
  await expect(landing).toHaveURL(/\/crediti$/);
});
