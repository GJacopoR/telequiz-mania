import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from 'tailwindcss';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Every build gets its own id, which the server compares with the clients'.
const build = Date.now().toString(36);

export default defineConfig({
  define: { __BUILD_ID__: JSON.stringify(build) },
  plugins: [
    react(),
    {
      name: 'version',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build }) });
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
        globPatterns: ['**/*.{html,js,css,woff2}'],
        navigateFallbackDenylist: [/^\/socket\.io/],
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
