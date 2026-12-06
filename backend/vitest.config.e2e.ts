import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Cola de difusiones propia y única por archivo (C1).
    setupFiles: ['./test/support/queue-name.setup.ts'],
    // El reloj de difusiones no corre solo en ninguna prueba: solo cuando la prueba llama a `runDue`.
    env: { BROADCASTS_CLOCK_ENABLED: 'false' },
  },
});
