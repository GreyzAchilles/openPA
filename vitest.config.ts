import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      '@openpa/core': fileURLToPath(new URL('./packages/core/src/index.ts', import.meta.url)),
      '@openpa/adapters': fileURLToPath(new URL('./packages/adapters/src/index.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'packages/*/test/**/*.test.ts'],
    testTimeout: 20000,
  },
});
