import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['scripts/**/*.snap.ts'], testTimeout: 120_000 } });
