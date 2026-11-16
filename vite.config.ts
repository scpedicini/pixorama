import { defineConfig } from 'vitest/config';

export default defineConfig({
  // A fixed, out-of-the-way port (5173 is shared with too many other projects).
  server: { port: 6132, strictPort: true },
  preview: { port: 6132, strictPort: true },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    testTimeout: 60_000,
  },
});
