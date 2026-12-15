import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

const toolsDir = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(toolsDir, '..');
const fixturesDir = path.resolve(toolsDir, 'fixtures', 'lint');

let eslint: ESLint;

async function lintTextAt(
  code: string,
  virtualRelPath: string,
): Promise<ESLint.LintResult['messages']> {
  const results = await eslint.lintText(code, {
    filePath: path.resolve(appDir, virtualRelPath),
  });
  return results[0]?.messages ?? [];
}

async function lintFixture(
  fixtureName: string,
  virtualRelPath: string,
): Promise<ESLint.LintResult['messages']> {
  const code = fs.readFileSync(path.join(fixturesDir, fixtureName), 'utf8');
  return lintTextAt(code, virtualRelPath);
}

describe('ESLint boundary, ban, and size-cap rules', () => {
  beforeAll(() => {
    // typescript-eslint switches to single-run mode when CI=true and then lints the file on
    // disk instead of the fixture text, so keep the normal (multi-run) mode in this test.
    eslint = new ESLint({
      cwd: appDir,
      overrideConfig: {
        languageOptions: { parserOptions: { disallowAutomaticSingleRunInference: true } },
      },
    });
  });

  it('enforces all ESLint boundary, ban, and 500-line size-cap rules while allowing valid input zones', async () => {
    const ignored = await eslint.isPathIgnored(path.join(fixturesDir, 'deep-import.ts'));
    expect(ignored).toBe(true);

    const featFeat = await lintFixture(
      'feature-imports-feature.ts',
      'packages/features/sketch/src/index.ts',
    );
    expect(featFeat.some((m) => m.severity === 2 && m.ruleId === 'boundaries/dependencies')).toBe(
      true,
    );

    const featKernel = await lintFixture(
      'feature-imports-kernel.ts',
      'packages/features/sketch/src/index.ts',
    );
    expect(featKernel.some((m) => m.severity === 2 && m.ruleId === 'boundaries/dependencies')).toBe(
      true,
    );

    const coreReact = await lintFixture('core-imports-react.ts', 'packages/core/src/index.ts');
    expect(
      coreReact.some(
        (m) =>
          m.severity === 2 &&
          m.ruleId === 'no-restricted-imports' &&
          m.message.includes('no React'),
      ),
    ).toBe(true);

    const deepImport = await lintFixture('deep-import.ts', 'packages/sketch/src/index.ts');
    expect(
      deepImport.some(
        (m) =>
          m.severity === 2 &&
          m.ruleId === 'no-restricted-imports' &&
          m.message.includes('@3da/<name>'),
      ),
    ).toBe(true);

    const ptrType = await lintFixture(
      'banned-pointer-type.ts',
      'packages/features/sketch/src/index.ts',
    );
    expect(
      ptrType.some(
        (m) =>
          m.severity === 2 &&
          m.ruleId === 'no-restricted-syntax' &&
          m.message.includes('pointerType'),
      ),
    ).toBe(true);

    const matchMedia = await lintFixture('banned-match-media.ts', 'packages/ui/src/index.ts');
    expect(
      matchMedia.some(
        (m) =>
          m.severity === 2 &&
          m.ruleId === 'no-restricted-syntax' &&
          m.message.includes('matchMedia'),
      ),
    ).toBe(true);

    const uiMessages = await lintFixture('banned-get-element-by-id.ts', 'packages/ui/src/index.ts');
    expect(
      uiMessages.some(
        (m) =>
          m.severity === 2 && m.ruleId === 'no-restricted-syntax' && m.message.includes('selector'),
      ),
    ).toBe(true);

    const inputMessages = await lintFixture(
      'banned-get-element-by-id.ts',
      'packages/input/src/index.ts',
    );
    expect(
      inputMessages.some(
        (m) =>
          m.severity === 2 && m.ruleId === 'no-restricted-syntax' && m.message.includes('selector'),
      ),
    ).toBe(true);

    const sizeCap = await lintFixture('over-file-size-cap.ts', 'packages/core/src/index.ts');
    expect(sizeCap.some((m) => m.severity === 2 && m.ruleId === 'max-lines')).toBe(true);

    const featureCoreMessages = await lintTextAt(
      "import '@3da/core';\n",
      'packages/features/sketch/src/index.ts',
    );
    expect(
      featureCoreMessages.filter(
        (m) => m.ruleId === 'boundaries/dependencies' || m.ruleId === 'no-restricted-imports',
      ),
    ).toHaveLength(0);

    const inputPointerMessages = await lintFixture(
      'banned-pointer-type.ts',
      'packages/input/src/index.ts',
    );
    expect(inputPointerMessages.filter((m) => m.ruleId === 'no-restricted-syntax')).toHaveLength(0);

    const shellPointerMessages = await lintFixture(
      'banned-pointer-type.ts',
      'packages/ui/src/shell/index.ts',
    );
    expect(shellPointerMessages.filter((m) => m.ruleId === 'no-restricted-syntax')).toHaveLength(0);

    const shellMediaMessages = await lintFixture(
      'banned-match-media.ts',
      'packages/ui/src/shell/index.ts',
    );
    expect(shellMediaMessages.filter((m) => m.ruleId === 'no-restricted-syntax')).toHaveLength(0);

    // P3-B Feature Host API: feature-owned session hooks consume @3da/core ports and @3da/ui,
    // while still failing when reaching into @3da/render, @3da/kernel, @3da/input, or packages/app.
    const featureHostOk = await lintTextAt(
      "import type { FeatureHostContext, ModelSelectionRef, WorldSolidMesh } from '@3da/core';\nimport type { LeftRailPartAction } from '@3da/ui';\nexport type { FeatureHostContext, LeftRailPartAction, ModelSelectionRef, WorldSolidMesh };\n",
      'packages/features/boolean/src/index.ts',
    );
    expect(
      featureHostOk.filter(
        (m) => m.ruleId === 'boundaries/dependencies' || m.ruleId === 'no-restricted-imports',
      ),
    ).toHaveLength(0);

    const featureHostRenderViolation = await lintTextAt(
      "import '@3da/render';\n",
      'packages/features/boolean/src/index.ts',
    );
    expect(
      featureHostRenderViolation.some(
        (m) => m.severity === 2 && m.ruleId === 'boundaries/dependencies',
      ),
    ).toBe(true);

    const featureHostAppViolation = await lintTextAt(
      "import '../../../app/src/runtime';\n",
      'packages/features/boolean/src/index.ts',
    );
    expect(
      featureHostAppViolation.some(
        (m) => m.severity === 2 && m.ruleId === 'boundaries/dependencies',
      ),
    ).toBe(true);
  }, 30_000);
});
