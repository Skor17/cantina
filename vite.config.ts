import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

const buildDate = new Date().toISOString().slice(0, 10);

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(`v${pkg.version} · ${buildDate}`),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // "prompt": la app nueva se instala sola pero recién se aplica cuando la persona toca "Actualizar".
      // Nunca recarga la página en medio de un pedido.
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'pwa-64x64.png', 'apple-touch-icon-180x180.png', 'grupo-uno-logo.webp'],
      manifest: {
        name: 'Cantina Poli · Grupo Uno',
        short_name: 'Cantina Poli',
        description: 'Pedidos, cocina y cobros de la cantina (Grupo Uno)',
        lang: 'es-AR',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#fbf6ec',
        theme_color: '#183a42',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // toda la app queda guardada en el celular: abre aunque no haya señal
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webp,woff2,webmanifest}'],
        navigateFallback: 'index.html',
        // las páginas de Firebase (/__/auth/… del ingreso con Google) las sirve Firebase Hosting, no la app
        navigateFallbackDenylist: [/^\/__\//],
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
  build: {
    // Firebase y React en archivos aparte: cambian poco, así cada actualización de la app baja solo lo nuevo
    chunkSizeWarningLimit: 800,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'firebase', test: /node_modules[\\/](@firebase|firebase)[\\/]/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
