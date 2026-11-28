// Vitest config STUB. Unit and golden tests run in Node; UI component tests use jsdom per file.
import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'node', // use "// @vitest-environment jsdom" at the top of a UI test file
      include: ['packages/**/*.test.{ts,tsx}', 'tools/**/*.test.ts'],
      exclude: ['node_modules', 'dist', 'e2e/**'],
      passWithNoTests: true,
      coverage: {
        provider: 'v8',
        include: ['packages/**/src/**'],
        exclude: ['**/*.test.*', '**/fake/**'],
      },
    },
  }),
);
