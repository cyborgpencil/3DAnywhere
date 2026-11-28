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

  it('ignores deliberate-violation fixtures during normal lint', async () => {
    const ignored = await eslint.isPathIgnored(path.join(fixturesDir, 'deep-import.ts'));
    expect(ignored).toBe(true);
  });

  it('blocks a feature importing another feature', async () => {
    const messages = await lintFixture(
      'feature-imports-feature.ts',
      'packages/features/sketch/src/index.ts',
    );
    expect(messages.some((m) => m.severity === 2 && m.ruleId === 'boundaries/dependencies')).toBe(
      true,
    );
  });

  it('blocks a feature importing kernel directly', async () => {
    const messages = await lintFixture(
      'feature-imports-kernel.ts',
      'packages/features/sketch/src/index.ts',
    );
    expect(messages.some((m) => m.severity === 2 && m.ruleId === 'boundaries/dependencies')).toBe(
      true,
    );
  });

  it('blocks core importing React', async () => {
    const messages = await lintFixture('core-imports-react.ts', 'packages/core/src/index.ts');
    expect(
      messages.some(
        (m) =>
          m.severity === 2 &&
          m.ruleId === 'no-restricted-imports' &&
          m.message.includes('no React'),
      ),
    ).toBe(true);
  });

  it('blocks deep imports past a package public entry', async () => {
    const messages = await lintFixture('deep-import.ts', 'packages/sketch/src/index.ts');
    expect(
      messages.some(
        (m) =>
          m.severity === 2 &&
          m.ruleId === 'no-restricted-imports' &&
          m.message.includes('@3da/<name>'),
      ),
    ).toBe(true);
  });

  it('bans pointerType outside input and ui/src/shell', async () => {
    const messages = await lintFixture(
      'banned-pointer-type.ts',
      'packages/features/sketch/src/index.ts',
    );
    expect(
      messages.some(
        (m) =>
          m.severity === 2 &&
          m.ruleId === 'no-restricted-syntax' &&
          m.message.includes('pointerType'),
      ),
    ).toBe(true);
  });

  it('bans matchMedia outside input and ui/src/shell', async () => {
    const messages = await lintFixture('banned-match-media.ts', 'packages/ui/src/index.ts');
    expect(
      messages.some(
        (m) =>
          m.severity === 2 &&
          m.ruleId === 'no-restricted-syntax' &&
          m.message.includes('matchMedia'),
      ),
    ).toBe(true);
  });

  it('bans getElementById everywhere, including input zones', async () => {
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
  });

  it('enforces the 500-line file size cap', async () => {
    const messages = await lintFixture('over-file-size-cap.ts', 'packages/core/src/index.ts');
    expect(messages.some((m) => m.severity === 2 && m.ruleId === 'max-lines')).toBe(true);
  });

  it('allows valid package imports and device APIs inside input zones', async () => {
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
  });
});
