import { defineConfig } from 'vitest/config';

// Tests de las reglas de seguridad: corren contra el emulador de Firestore (npm run test:rules).
export default defineConfig({
  test: {
    include: ['tests/rules/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20_000,
    hookTimeout: 30_000,
    fileParallelism: false,
  },
});
