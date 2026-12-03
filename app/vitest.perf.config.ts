// Vitest config for the perf harness fixtures (npm run perf:fixtures). Not part of `npm test`.
import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      include: ['e2e/perf/**/*.perf.test.ts'],
      testTimeout: 300_000,
    },
  }),
);
