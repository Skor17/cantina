import { defineConfig } from '@playwright/test';

// Tests de punta a punta contra la app compilada (con service worker, como en producción) y los
// emuladores de Firebase. Correr con: npm run test:e2e (levanta los emuladores, compila y sirve la app).
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 180_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    channel: 'msedge', // usa el Edge instalado: no hace falta descargar navegadores
    headless: true,
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run build:emulator && npm run preview:emulator',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
