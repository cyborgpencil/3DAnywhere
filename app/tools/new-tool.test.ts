import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import * as prettier from 'prettier';
import { afterEach, describe, expect, it } from 'vitest';
import {
  generateNewTool,
  parseNewToolArgs,
  validateFeatureName,
  validateToolName,
} from './new-tool';

const toolsDir = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(toolsDir, '..');
const tempDirs: string[] = [];

function makeTempWorkspace(featureName = 'sketch'): {
  readonly rootDir: string;
  readonly appDir: string;
  readonly designDir: string;
} {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), '3da-new-tool-'));
  tempDirs.push(rootDir);
  const tempApp = path.join(rootDir, 'app');
  const tempDesign = path.join(rootDir, 'design');
  fs.mkdirSync(tempApp, { recursive: true });
  fs.mkdirSync(path.join(tempDesign, featureName), { recursive: true });
  return { rootDir, appDir: tempApp, designDir: tempDesign };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('new-tool generator', () => {
  it(
    'generates the tool skeleton, test triple stubs, README, and lint/prettier-clean files in a temp dir',
    { timeout: 15_000 },
    async () => {
      const ws = makeTempWorkspace('sketch');
      const result = generateNewTool({
        feature: 'sketch',
        name: 'sample-line',
        appDir: ws.appDir,
        designDir: ws.designDir,
      });

      expect(result.toolId).toBe('sketch.sample-line');
      expect(result.files).toHaveLength(7);

      const expectedRelPaths = [
        path.join('packages', 'features', 'sketch', 'src', 'sample-line', 'params.ts'),
        path.join('packages', 'features', 'sketch', 'src', 'sample-line', 'state.ts'),
        path.join('packages', 'features', 'sketch', 'src', 'sample-line', 'tool.ts'),
        path.join('packages', 'features', 'sketch', 'src', 'sample-line', 'sample-line.test.ts'),
        path.join(
          'packages',
          'features',
          'sketch',
          'src',
          'sample-line',
          'sample-line.golden.test.ts',
        ),
        path.join('packages', 'features', 'sketch', 'src', 'sample-line', 'README.md'),
        path.join('e2e', 'journeys', 'sketch-sample-line.spec.ts'),
      ];

      for (const rel of expectedRelPaths) {
        const fullPath = path.join(ws.appDir, rel);
        expect(fs.existsSync(fullPath)).toBe(true);
      }

      const toolSource = fs.readFileSync(
        path.join(ws.appDir, 'packages', 'features', 'sketch', 'src', 'sample-line', 'tool.ts'),
        'utf8',
      );
      expect(toolSource).toContain("export const SAMPLE_LINE_TOOL_ID = 'sketch.sample-line';");
      expect(toolSource).toContain('export function createSampleLineTool(): Tool');
      expect(toolSource).toContain("from '@3da/core'");
      expect(toolSource).not.toContain('@3da/kernel');
      expect(toolSource).not.toContain('@3da/input');
      expect(toolSource).not.toContain('@3da/render');
      expect(toolSource).not.toContain('pointerType');

      const unitTestSource = fs.readFileSync(
        path.join(
          ws.appDir,
          'packages',
          'features',
          'sketch',
          'src',
          'sample-line',
          'sample-line.test.ts',
        ),
        'utf8',
      );
      expect(unitTestSource).toContain("from '@3da/kernel'");
      expect(unitTestSource).toContain("from '@3da/sketch'");

      const journeySource = fs.readFileSync(
        path.join(ws.appDir, 'e2e', 'journeys', 'sketch-sample-line.spec.ts'),
        'utf8',
      );
      expect(journeySource).toContain("from '../drivers'");
      expect(journeySource).toContain("activateTool('sketch.sample-line')");

      const prettierConfig = await prettier.resolveConfig(path.join(appDir, '.prettierrc.json'));
      for (const file of result.files) {
        if (file.path.endsWith('.ts') || file.path.endsWith('.md')) {
          const formatted = await prettier.check(file.content, {
            ...prettierConfig,
            filepath: file.path,
          });
          expect(formatted, `Prettier check failed for ${file.relativePath}`).toBe(true);
        }
      }

      const eslint = new ESLint({
        cwd: appDir,
        overrideConfig: {
          languageOptions: { parserOptions: { disallowAutomaticSingleRunInference: true } },
        },
      });
      for (const standaloneFile of result.files.slice(0, 2)) {
        const lintResults = await eslint.lintText(standaloneFile.content, {
          filePath: path.resolve(appDir, 'packages', 'features', 'sketch', 'src', 'index.ts'),
        });
        const errors = lintResults[0]?.messages.filter((m) => m.severity === 2) ?? [];
        expect(errors, `ESLint failed for ${standaloneFile.relativePath}`).toEqual([]);
      }
    },
  );

  it('validates names, missing design folders, and existing-file guards', () => {
    expect(() => {
      validateFeatureName('Bad_Feature');
    }).toThrow(/Invalid feature name/);
    expect(() => {
      validateToolName('123bad');
    }).toThrow(/Invalid tool name/);
    expect(() => {
      validateToolName('../escape');
    }).toThrow(/Invalid tool name/);

    const ws = makeTempWorkspace('sketch');
    expect(() =>
      generateNewTool({
        feature: 'extrude',
        name: 'my-tool',
        appDir: ws.appDir,
        designDir: ws.designDir,
      }),
    ).toThrow(/design\/extrude/);

    generateNewTool({
      feature: 'sketch',
      name: 'my-tool',
      appDir: ws.appDir,
      designDir: ws.designDir,
    });
    expect(() =>
      generateNewTool({
        feature: 'sketch',
        name: 'my-tool',
        appDir: ws.appDir,
        designDir: ws.designDir,
      }),
    ).toThrow(/Refusing to overwrite/);

    const overwritten = generateNewTool({
      feature: 'sketch',
      name: 'my-tool',
      appDir: ws.appDir,
      designDir: ws.designDir,
      force: true,
    });
    expect(overwritten.files).toHaveLength(7);
  });

  it('parses CLI flags cleanly', () => {
    expect(parseNewToolArgs(['--help'])).toEqual({ help: true });
    expect(
      parseNewToolArgs([
        '--feature',
        'sketch',
        '--name',
        'my-tool',
        '--mode',
        'sketch',
        '--rail-group',
        'left-upper',
        '--force',
      ]),
    ).toEqual({
      feature: 'sketch',
      name: 'my-tool',
      mode: 'sketch',
      railGroup: 'left-upper',
      force: true,
      skipDesignCheck: false,
    });
    expect(() => parseNewToolArgs(['--feature', 'sketch'])).toThrow(/required/);
  });
});
