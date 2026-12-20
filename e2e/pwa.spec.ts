import { expect, test } from './fixtures';

test('the manifest is complete and every icon loads', async ({ game, request }) => {
  const { url } = game.server;
  const manifest = await (await request.get(`${url}/manifest.webmanifest`)).json();
  expect(manifest).toMatchObject({
    name: 'Telequiz Mania',
    short_name: 'Telequiz',
    lang: 'it',
    start_url: '/',
    display: 'standalone',
    orientation: 'any',
  });
  expect(manifest.theme_color).toMatch(/^#/);
  expect(manifest.background_color).toMatch(/^#/);
  expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);

  for (const src of [...manifest.icons.map((i: { src: string }) => i.src), '/apple-touch-icon.png', '/favicon.ico']) {
    const response = await request.get(url + src);
    expect(response.status(), src).toBe(200);
    expect(response.headers()['content-type'], src).toMatch(/^image\//);
  }
});

test('the service worker caches the app shell and never Socket.IO', async ({ game, browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'Playwright only supports service workers in Chromium');
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${game.server.url}/host`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.getByRole('img', { name: /^Codice stanza/ })).toBeVisible();

  const cached = await page.evaluate(async () => {
    const caches_ = await Promise.all((await caches.keys()).map((key) => caches.open(key)));
    const requests = await Promise.all(caches_.map((cache) => cache.keys()));
    return requests.flat().map((r) => new URL(r.url).pathname);
  });
  expect(cached).toContain('/index.html');
  expect(cached.filter((path) => path.startsWith('/socket.io'))).toEqual([]);

  const navigation = await page.goto(`${game.server.url}/socket.io/?EIO=4&transport=polling`);
  expect(navigation!.fromServiceWorker()).toBe(false);
  await game.server.stop();
  await page.goto(`${game.server.url}/`);
  await expect(page.getByRole('link', { name: /Gioca da Smartphone/ })).toBeVisible();
});
