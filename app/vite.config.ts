// Aliases here must match "paths" in tsconfig.json. One alias per package, public entry only.
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = (name: string): string =>
  fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url));

const ISOLATION_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
} as const;

export const aliases = {
  '@3da/core': pkg('core'),
  '@3da/sketch': pkg('sketch'),
  '@3da/kernel': pkg('kernel'),
  '@3da/io': pkg('io'),
  '@3da/render': pkg('render'),
  '@3da/input': pkg('input'),
  '@3da/ui': pkg('ui'),
};

export default defineConfig({
  resolve: { alias: aliases },
  worker: { format: 'es' },
  server: { headers: ISOLATION_HEADERS },
  preview: { headers: ISOLATION_HEADERS },
  build: {
    target: 'es2023',
    sourcemap: true,
    rolldownOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        spike: fileURLToPath(new URL('./spike.html', import.meta.url)),
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt', // never reload under the user mid-edit; ask first
      injectRegister: false, // registered explicitly in packages/app via virtual:pwa-register
      manifest: {
        name: '3DAnywhere',
        short_name: '3DAnywhere',
        description: 'Mobile-first 3D CAD for inner screen and desktop.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#141619', // graphite (guess, from the mockup kit)
        theme_color: '#141619',
        icons: [
          {
            src: 'icons/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        // Keep main app precache light by excluding the large OCCT WASM and spike page.
        globPatterns: ['**/*.{js,css,html,svg,png,wasm}'],
        globIgnores: ['**/replicad*.wasm', 'spike.html'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallbackDenylist: [/^\/spike(?:\.html)?(?:\/|$)/, /^\/api\//],
      },
    }),
  ],
});
