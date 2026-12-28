import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from 'tailwindcss';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Every build gets its own id, which the server compares with the clients'.
const build = Date.now().toString(36);

// The one people read, in the credits.
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

// Set only by the `relay:build` scripts, to staging or production: the same pages, for the online host.
const relayEnv = process.env.VITE_RELAY_ENV;

// Where this build is written: a command can choose another folder.
let outDir = '';
const hashOf = (file: string) => `sha384-${createHash('sha384').update(readFileSync(join(outDir, file))).digest('base64')}`;

export default defineConfig({
  mode: relayEnv && 'relay',
  define: { __BUILD_ID__: JSON.stringify(build), __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    {
      name: 'version',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build }) });
      },
      writeBundle({ dir }) {
        outDir = dir!;
      },
    },
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      devOptions: { enabled: false },
      manifest: {
        id: '/',
        name: 'Telequiz Mania',
        short_name: 'Telequiz',
        description: 'Il telequiz di famiglia: la TV fa da studio, i telefoni da pulsantiera.',
        lang: 'it',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#6a2ce8',
        background_color: '#6a2ce8',
        icons: [
          { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The plugin sets these only for its own way to register. Without them a new version waits until every page is closed.
        skipWaiting: true,
        clientsClaim: true,
        globPatterns: ['**/*.{html,js,css,woff2}'],
        // While a deploy reaches every place, Cloudflare can answer with the page for a script that is not there yet.
        // With its hash the browser refuses the wrong file, and tries again later.
        manifestTransforms: [
          async (entries) => ({
            manifest: entries.map((entry) => (entry.url.startsWith('assets/') ? { ...entry, integrity: hashOf(entry.url) } : entry)),
          }),
        ],
        navigateFallbackDenylist: [/^\/socket\.io/, ...(relayEnv ? [/^\/relay\//] : [])],
      },
    }),
  ],
  css: {
    postcss: {
      plugins: [tailwindcss({ config: fileURLToPath(new URL('./tailwind.config.js', import.meta.url)) })],
    },
  },
  build: { target: ['es2020', 'safari14', 'chrome80'] },
});
