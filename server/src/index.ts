import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import express from 'express';
import { Blacklist } from './blacklist';
import { History } from './history';
import { getLanAddresses } from './lan';
import { SavedRoom } from './saved-room';
import { attachSocketServer } from './socket';

const PORT = Number(process.env.PORT) || 3000;
const isDev = process.argv.includes('--dev');
const dataDir = process.env.DATA_DIR ?? join(import.meta.dirname, '../data');
const clientDir = join(import.meta.dirname, '../../client');

const app = express();
const httpServer = createServer(app);

const getJoinUrl = (code: string) => {
  const [ip] = getLanAddresses();
  return ip ? `http://${ip}:${PORT}/play?room=${code}` : null;
};
const savedRoom = new SavedRoom(join(dataDir, 'tournament.json'));
const history = new History(join(dataDir, 'history.json'));
// Kept with the content, so that a report can be committed and shared.
const blacklist = new Blacklist(process.env.BLACKLIST ?? join(import.meta.dirname, '../content/blacklist.json'));
const dist = join(clientDir, 'dist');
// Clients built from other code reload when they reach the lobby. BUILD_ID stands in for it in the browser tests.
const build = isDev ? null : (process.env.BUILD_ID ?? JSON.parse(readFileSync(join(dist, 'version.json'), 'utf8')).build);
const { room } = attachSocketServer(httpServer, getJoinUrl, savedRoom, history, blacklist, build);

if (isDev) {
  // Removes a service worker left on this origin by a previous production run.
  app.get('/sw.js', (_req, res) => {
    res.type('js').send(`
      self.addEventListener('install', () => self.skipWaiting());
      self.addEventListener('activate', (event) => event.waitUntil((async () => {
        await self.registration.unregister();
        for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url);
      })()));
    `);
  });
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    root: clientDir,
    server: { middlewareMode: true, hmr: { server: httpServer } },
  });
  app.use(vite.middlewares);
} else {
  // File names in assets contain a content hash, so browsers can keep them forever.
  app.use('/assets', express.static(join(dist, 'assets'), { immutable: true, maxAge: '1y' }));
  app.use(express.static(dist));
  app.get(['/host', '/play', '/crediti'], (_req, res) => res.sendFile(join(dist, 'index.html')));
}

httpServer.on('error', (error: NodeJS.ErrnoException) => {
  console.error(error.code === 'EADDRINUSE' ? `La porta ${PORT} è occupata. Scegline un'altra con PORT=3001` : error);
  process.exit(1);
});

httpServer.listen(PORT, '0.0.0.0', () => {
  const [ip, ...others] = getLanAddresses();
  console.log(`\n  Telequiz Mania, stanza ${room.code}${room.toSnapshot() ? ' (torneo ripreso)' : ''}`);
  console.log(`  Host (TV):  http://localhost:${PORT}/host`);
  console.log(ip ? `  Telefoni:   http://${ip}:${PORT}/play` : '  Nessuna rete locale trovata. Usa LAN_IP=... per indicarla.');
  if (others.length) console.log(`  Altri IP:   ${others.join(', ')} (usa LAN_IP=... per cambiare)`);
  console.log();
});
