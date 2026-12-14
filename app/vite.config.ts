// Aliases here must match "paths" in tsconfig.json. One alias per package, public entry only.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/** Largest single file the service worker precaches; the OCCT WASM (~23 MB) must fit. */
const PRECACHE_MAX_FILE_BYTES = 40 * 1024 * 1024;

const pkg = (name: string): string =>
  fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url));

const ISOLATION_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
} as const;

const leanOcctJs = fileURLToPath(new URL('./public/lean-occt/replicad_single.js', import.meta.url));

export const aliases = {
  '@3da/core': pkg('core'),
  '@3da/compute': pkg('compute'),
  '@3da/mesh': pkg('mesh'),
  '@3da/sketch': pkg('sketch'),
  '@3da/kernel': pkg('kernel'),
  '@3da/io': pkg('io'),
  '@3da/render': pkg('render'),
  '@3da/input': pkg('input'),
  '@3da/ui': pkg('ui'),
  ...(process.env.LEAN_OCCT === '1' && existsSync(leanOcctJs)
    ? { 'replicad-opencascadejs': leanOcctJs }
    : {}),
};

const BARREL_TREESHAKE = {
  // Pure re-export barrels so dynamic imports and workers tree-shake unused package exports cleanly.
  moduleSideEffects: [
    {
      test: /[\\/]packages[\\/](?:(?:core|io|ui|render|kernel|sketch|compute|mesh)[\\/]src|app[\\/]src[\\/]modes|features[\\/][^\\/]+[\\/]src)[\\/](?:(?:popups|model|files|outliner|view-cube|numberpad|shell)[\\/])?index\.ts$/,
      sideEffects: false,
    },
    {
      test: /[\\/]packages[\\/]core[\\/]src[\\/](?:document[\\/]|tools[\\/]|math[\\/]|commands[\\/]immer\.ts)/,
      sideEffects: false,
    },
  ],
};

export default defineConfig({
  resolve: { alias: aliases },
  worker: { format: 'es', rolldownOptions: { treeshake: BARREL_TREESHAKE } },
  server: { headers: ISOLATION_HEADERS },
  preview: { headers: ISOLATION_HEADERS },
  build: {
    target: 'es2023',
    // Omit .js.map files from production builds to keep deployment storage small; opt in via BUILD_SOURCEMAP=1.
    sourcemap: process.env.BUILD_SOURCEMAP === '1',
    rolldownOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        spike: fileURLToPath(new URL('./spike.html', import.meta.url)),
      },
      treeshake: BARREL_TREESHAKE,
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
        background_color: '#1b1e21', // graphite (main UI v2)
        theme_color: '#1b1e21',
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
        // Offline-first: precache the FULL engine (OCCT replicad WASM ~23 MB, planegcs WASM,
        // kernel worker) so one online visit is enough to model offline. Precache is atomic
        // (the worker only installs, and "offline ready" only fires, once every file is cached)
        // and versioned by the hashed file names, so an update swaps the engine as one unit.
        // `npm run budget` fails the build if a WASM or worker file is missing from sw.js.
        globPatterns: ['**/*.{js,css,html,svg,png,wasm}'],
        globIgnores: ['spike.html', 'assets/testHarness-*.js', 'lean-occt/**'],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/testHarness-[^/]+\.js$/,
            handler: 'CacheFirst',
            options: { cacheName: 'test-harness-runtime' },
          },
        ],
        maximumFileSizeToCacheInBytes: PRECACHE_MAX_FILE_BYTES,
        navigateFallbackDenylist: [/^\/spike(?:\.html)?(?:\/|$)/, /^\/api\//],
      },
    }),
  ],
});
