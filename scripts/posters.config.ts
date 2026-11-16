import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['scripts/posters.build.ts'], testTimeout: 120_000 } });
