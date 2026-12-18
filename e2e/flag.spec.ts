import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { answer, button, expect, startCatena, startMatch, test } from './fixtures';

test('the host flags a wrong question, and can take it back', async ({ game }) => {
  const host = await game.openHost();
  const anna = await game.join(host, 'Anna');
  await startMatch(host);
  const flag = button(host, 'Segnala un errore');
  await flag.click();
  await expect(button(host, 'Segnalata come errata')).toHaveAttribute('aria-pressed', 'true');
  const list = () => JSON.parse(readFileSync(join(game.server.dataDir, 'blacklist.json'), 'utf8'));
  expect(list().quiz).toHaveLength(1);

  await answer(anna, 'right');
  await expect(button(host, 'Prossima domanda')).toBeVisible();
  await button(host, 'Segnalata come errata').click();
  await expect(button(host, 'Segnala un errore')).toBeVisible();
  expect(list().quiz).toEqual([]);

  await button(host, 'Prossima domanda').click();
  await expect(host.getByText('Domanda 2/5')).toBeVisible();
  await expect(button(host, 'Segnala un errore')).toBeVisible();
});

test('chains can be flagged too', async ({ game }) => {
  const host = await game.openHost();
  await game.join(host, 'Anna');
  await startCatena(host);
  await button(host, 'Segnala un errore').click();
  await expect(button(host, 'Segnalata come errata')).toBeVisible();
});
