// ESLint flat config STUB (ESLint 10). NOT run or verified yet: step 0 must prove the boundary
// rules with a deliberate-violation fixture test before anyone trusts them (see TESTING.md).
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import boundaries from 'eslint-plugin-boundaries';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Where raw device APIs are allowed. Everywhere else they are errors.
const INPUT_ZONES = [
  'packages/input/**/*.{ts,tsx}',
  'packages/ui/src/shell/**/*.{ts,tsx}',
  'e2e/drivers/**/*.ts',
];

const BANNED_DEVICE_SYNTAX = [
  {
    selector: "MemberExpression[property.name='pointerType']",
    message:
      'pointerType is only allowed in packages/input and packages/ui/src/shell. Use ToolEvent meanings.',
  },
  {
    selector: 'Identifier[name=/^(innerWidth|innerHeight|outerWidth|outerHeight)$/]',
    message: 'Window size is only allowed in packages/input and packages/ui/src/shell.',
  },
  {
    selector:
      "CallExpression[callee.property.name='matchMedia'], CallExpression[callee.name='matchMedia']",
    message: 'matchMedia is only allowed in packages/input and packages/ui/src/shell.',
  },
  {
    selector: "MemberExpression[property.name='userAgent']",
    message: 'No user-agent sniffing. Behavior comes from input device profiles.',
  },
  {
    selector: 'Literal[value=/^(touch|mouse)(start|move|end|cancel|down|up)$/]',
    message: 'Raw touch and mouse events are banned. The input layer uses Pointer Events only.',
  },
];

const BANNED_EVERYWHERE = [
  {
    selector: "MemberExpression[object.name='window'][property.name=/^__/]",
    message: 'No window.__ globals. Pass dependencies explicitly.',
  },
  {
    selector:
      'CallExpression[callee.property.name=/^(getElementById|querySelector|querySelectorAll)$/]',
    message: 'Do not find elements by id or selector. Use React props and refs.',
  },
];

const DEEP_IMPORT_PATTERNS = [
  { group: ['@3da/*/*'], message: 'Import the package root (@3da/<name>) only.' },
  {
    group: ['**/packages/*/src/**'],
    message: 'Do not reach into another package. Use @3da/<name>.',
  },
];

export default defineConfig([
  globalIgnores([
    'dist',
    'coverage',
    'playwright-report',
    'test-results',
    'visual-results',
    'node_modules',
    '**/*.wasm',
    'tools/fixtures/**',
  ]),
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.json', './tsconfig.worker.json', './tsconfig.node.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['packages/**/*.{ts,tsx}', 'e2e/**/*.ts'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',

      // Size caps (ARCHITECTURE.md section 9). Guess: 500 lines per file, 80 per function.
      'max-lines': ['error', { max: 500, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 80, skipBlankLines: true, skipComments: true }],

      'no-restricted-syntax': ['error', ...BANNED_DEVICE_SYNTAX, ...BANNED_EVERYWHERE],

      // Other packages are reached through their public entry only (@3da/<name>), never deep paths.
      'no-restricted-imports': [
        'error',
        {
          patterns: DEEP_IMPORT_PATTERNS,
        },
      ],
    },
  },
  {
    // core is plain TypeScript: no React, no Three.js, no solver/kernel dependencies.
    files: ['packages/core/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: 'packages/core must remain plain TypeScript (no React).' },
            {
              name: 'react-dom',
              message: 'packages/core must remain plain TypeScript (no React DOM).',
            },
            { name: 'three', message: 'packages/core must remain plain TypeScript (no Three.js).' },
            {
              name: '@salusoft89/planegcs',
              message: 'packages/core must remain plain TypeScript (no solver library).',
            },
          ],
          patterns: [
            ...DEEP_IMPORT_PATTERNS,
            {
              group: ['react/*'],
              message: 'packages/core must remain plain TypeScript (no React).',
            },
            {
              group: ['react-dom/*'],
              message: 'packages/core must remain plain TypeScript (no React DOM).',
            },
            {
              group: ['three/*'],
              message: 'packages/core must remain plain TypeScript (no Three.js).',
            },
          ],
        },
      ],
    },
  },
  {
    // The raw-device zone: same rules except the device bans.
    files: INPUT_ZONES,
    rules: { 'no-restricted-syntax': ['error', ...BANNED_EVERYWHERE] },
  },
  {
    // Read-only URL-gated live test hook (`?3da-test=1`) and its test files may access `window.__3DA_TEST__` only.
    files: [
      'packages/app/src/testHarness.tsx',
      'packages/app/src/App.test.tsx',
      'e2e/journeys/live-test-hook.spec.ts',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...BANNED_DEVICE_SYNTAX,
        {
          selector: "MemberExpression[object.name='window'][property.name=/^__(?!3DA_TEST__$)/]",
          message: 'Only the read-only __3DA_TEST__ test hook global is allowed here.',
        },
        BANNED_EVERYWHERE[1],
      ],
    },
  },
  {
    // Architecture boundaries (eslint-plugin-boundaries 7.x, flat config).
    files: ['packages/**/*.{ts,tsx}'],
    plugins: { boundaries },
    settings: {
      'import/resolver': { typescript: { project: './tsconfig.json' } },
      'boundaries/elements': [
        { type: 'core', pattern: 'packages/core' },
        { type: 'compute', pattern: 'packages/compute' },
        { type: 'mesh', pattern: 'packages/mesh' },
        { type: 'sketch', pattern: 'packages/sketch' },
        { type: 'kernel', pattern: 'packages/kernel' },
        { type: 'io', pattern: 'packages/io' },
        { type: 'render', pattern: 'packages/render' },
        { type: 'input', pattern: 'packages/input' },
        { type: 'ui', pattern: 'packages/ui' },
        { type: 'app', pattern: 'packages/app' },
        // Reusable feature-neutral libraries (photo calibration for Measure Mode and Shaper Trace).
        // Listed before the generic feature pattern so they are their own element type.
        { type: 'shared-feature', pattern: 'packages/features/photo-calibration' },
        { type: 'feature', pattern: 'packages/features/*', capture: ['name'] },
      ],
    },
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            // core has no policy entry: it imports nothing from the other packages (default is disallow).
            {
              from: { element: { type: 'compute' } },
              allow: { to: { element: { types: ['core'] } } },
            },
            {
              from: { element: { type: 'mesh' } },
              allow: { to: { element: { types: ['core'] } } },
            },
            {
              from: { element: { type: 'sketch' } },
              allow: { to: { element: { types: ['core'] } } },
            },
            {
              from: { element: { type: 'kernel' } },
              allow: { to: { element: { types: ['core'] } } },
            },
            {
              from: { element: { type: 'io' } },
              allow: { to: { element: { types: ['core', 'kernel'] } } },
            },
            {
              from: { element: { type: 'render' } },
              allow: { to: { element: { types: ['core'] } } },
            },
            {
              from: { element: { type: 'input' } },
              allow: { to: { element: { types: ['core'] } } },
            },
            {
              from: { element: { type: 'ui' } },
              allow: { to: { element: { types: ['core', 'input'] } } },
            },
            // P3-B Feature Host API: features own their session hooks and consume viewport, picking,
            // and kernel ports through @3da/core. NEVER import another feature, kernel, render, input, or app directly.
            {
              from: { element: { type: 'feature' } },
              allow: {
                to: {
                  element: { types: ['core', 'compute', 'mesh', 'sketch', 'ui', 'shared-feature'] },
                },
              },
            },
            {
              from: { element: { type: 'shared-feature' } },
              allow: { to: { element: { types: ['core'] } } },
            },
            // Only the app wires everything together.
            {
              from: { element: { type: 'app' } },
              allow: {
                to: {
                  element: {
                    types: [
                      'core',
                      'compute',
                      'mesh',
                      'sketch',
                      'kernel',
                      'io',
                      'render',
                      'input',
                      'ui',
                      'feature',
                      'shared-feature',
                    ],
                  },
                },
              },
            },
          ],
        },
      ],
    },
  },
  {
    // Tests and e2e may import across packages.
    files: ['**/*.test.{ts,tsx}', 'e2e/**/*.ts', 'tools/**/*.ts'],
    rules: {
      'boundaries/dependencies': 'off',
      'max-lines-per-function': 'off',
      'max-lines': ['error', { max: 800, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: ['packages/app/src/sw.ts'],
    languageOptions: { globals: { ...globals.serviceworker } },
  },
  {
    files: ['tools/**/*.ts'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['*.config.{js,ts}'],
    languageOptions: { globals: { ...globals.node } },
    rules: { 'max-lines-per-function': 'off' },
  },
  {
    files: ['api/**/*.js'],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: {
      ...tseslint.configs.disableTypeChecked.languageOptions,
      globals: { ...globals.node },
    },
    rules: {
      ...tseslint.configs.disableTypeChecked.rules,
      'max-lines': ['error', { max: 500, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 80, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: ['eslint.config.js'],
    ...tseslint.configs.disableTypeChecked,
  },
]);
