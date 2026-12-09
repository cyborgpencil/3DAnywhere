import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  insertAppActionId,
  insertFeatureFlag,
  insertFrameScenarioEntry,
  insertPartManifestEntry,
  parseNewFeatureArgs,
  scaffoldFeature,
  toCamelCase,
  toPascalCase,
  toTitleLabel,
  toUpperSnakeCase,
  validateFeatureSlug,
  validateFlagKey,
} from './new-feature';

const tempDirs: string[] = [];

function makeTempRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '3da-new-feature-'));
  tempDirs.push(dir);
  const appDir = path.join(dir, 'app');
  const designDir = path.join(dir, 'design');
  fs.mkdirSync(path.join(appDir, 'packages', 'core', 'src', 'tools'), { recursive: true });
  fs.mkdirSync(path.join(appDir, 'packages', 'app', 'src', 'manifest'), { recursive: true });
  fs.mkdirSync(path.join(appDir, 'e2e', 'frame-check'), { recursive: true });
  fs.mkdirSync(designDir, { recursive: true });

  const realAppDir = path.resolve(import.meta.dirname, '..');
  fs.copyFileSync(
    path.join(realAppDir, 'packages', 'core', 'src', 'featureFlags.ts'),
    path.join(appDir, 'packages', 'core', 'src', 'featureFlags.ts'),
  );
  fs.copyFileSync(
    path.join(realAppDir, 'packages', 'core', 'src', 'tools', 'events.ts'),
    path.join(appDir, 'packages', 'core', 'src', 'tools', 'events.ts'),
  );
  fs.copyFileSync(
    path.join(realAppDir, 'packages', 'app', 'src', 'manifest', 'partManifests.ts'),
    path.join(appDir, 'packages', 'app', 'src', 'manifest', 'partManifests.ts'),
  );
  fs.copyFileSync(
    path.join(realAppDir, 'e2e', 'frame-check', 'registry.ts'),
    path.join(appDir, 'e2e', 'frame-check', 'registry.ts'),
  );

  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('new-feature CLI helpers and patchers', () => {
  it('parses CLI arguments and validates naming helpers', () => {
    expect(parseNewFeatureArgs(['--help'])).toEqual({ help: true });
    expect(
      parseNewFeatureArgs([
        '--',
        '--feature',
        'demo-tool',
        '--flag',
        'demoFlag',
        '--mode',
        'sketch',
        '--dry-run',
      ]),
    ).toEqual({
      feature: 'demo-tool',
      flag: 'demoFlag',
      mode: 'sketch',
      dryRun: true,
    });
    expect(() => parseNewFeatureArgs([])).toThrow(/--feature is required/);
    expect(() => parseNewFeatureArgs(['--feature', 'demo', '--mode', 'invalid'])).toThrow(
      /Invalid --mode/,
    );

    expect(toCamelCase('demo-tool')).toBe('demoTool');
    expect(toPascalCase('demo-tool')).toBe('DemoTool');
    expect(toUpperSnakeCase('demo-tool')).toBe('DEMO_TOOL');
    expect(toTitleLabel('demo-tool')).toBe('Demo Tool');
    expect(() => {
      validateFeatureSlug('BadSlug');
    }).toThrow(/Invalid feature slug/);
    expect(() => {
      validateFlagKey('bad-flag');
    }).toThrow(/Invalid flag key/);
  });

  it('patches real featureFlags, events, partManifests, and frame-check registry cleanly and rejects duplicates', () => {
    const realAppDir = path.resolve(import.meta.dirname, '..');
    const flagsSrc = fs.readFileSync(
      path.join(realAppDir, 'packages', 'core', 'src', 'featureFlags.ts'),
      'utf8',
    );
    const eventsSrc = fs.readFileSync(
      path.join(realAppDir, 'packages', 'core', 'src', 'tools', 'events.ts'),
      'utf8',
    );
    const partManifestsSrc = fs.readFileSync(
      path.join(realAppDir, 'packages', 'app', 'src', 'manifest', 'partManifests.ts'),
      'utf8',
    );
    const registrySrc = fs.readFileSync(
      path.join(realAppDir, 'e2e', 'frame-check', 'registry.ts'),
      'utf8',
    );

    const nextFlags = insertFeatureFlag(flagsSrc, 'demoWidget');
    expect(nextFlags).toContain("| 'demoWidget';");
    expect(nextFlags).toContain('demoWidget: false,');
    expect(() => insertFeatureFlag(nextFlags, 'demoWidget')).toThrow(/already exists/);

    const nextEvents = insertAppActionId(eventsSrc, 'tool.demoWidget');
    expect(nextEvents).toContain("| 'tool.demoWidget';");
    expect(() => insertAppActionId(nextEvents, 'tool.demoWidget')).toThrow(/already exists/);

    const nextManifests = insertPartManifestEntry(
      partManifestsSrc,
      'demo-widget',
      'DEMO_WIDGET_FEATURE_MANIFEST',
    );
    expect(nextManifests).toContain(
      "import { DEMO_WIDGET_FEATURE_MANIFEST } from '../../../features/demo-widget/src/manifest';",
    );
    expect(nextManifests).toContain('DEMO_WIDGET_FEATURE_MANIFEST,');
    expect(() =>
      insertPartManifestEntry(nextManifests, 'demo-widget', 'DEMO_WIDGET_FEATURE_MANIFEST'),
    ).toThrow(/already exists/);

    const nextRegistry = insertFrameScenarioEntry(registrySrc, {
      feature: 'demo-widget',
      camelName: 'demoWidget',
      pascalName: 'DemoWidget',
      is3d: true,
    });
    expect(nextRegistry).toContain(
      "import { runDemoWidget01Scenario } from './scenarios/demoWidget.ts';",
    );
    expect(nextRegistry).toContain("id: 'demo-widget-01-main'");
    expect(() =>
      insertFrameScenarioEntry(nextRegistry, {
        feature: 'demo-widget',
        camelName: 'demoWidget',
        pascalName: 'DemoWidget',
        is3d: true,
      }),
    ).toThrow(/already exists/);
  });

  it('scaffolds all files for part mode, supports dry-run, and refuses to overwrite any existing file', () => {
    const repoRoot = makeTempRepo();

    const dry = scaffoldFeature({
      feature: 'sample-widget',
      mode: 'part',
      repoRoot,
      dryRun: true,
    });
    expect(dry.createdFiles).toHaveLength(7);
    expect(dry.updatedFiles).toHaveLength(4);
    expect(fs.existsSync(path.join(repoRoot, 'design', 'sample-widget', 'README.md'))).toBe(false);

    const res = scaffoldFeature({
      feature: 'sample-widget',
      mode: 'part',
      repoRoot,
    });
    expect(res.flagKey).toBe('sampleWidget');
    expect(res.actionId).toBe('tool.sampleWidget');
    expect(
      fs.existsSync(
        path.join(repoRoot, 'app', 'packages', 'features', 'sample-widget', 'src', 'manifest.ts'),
      ),
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(
          repoRoot,
          'app',
          'packages',
          'features',
          'sample-widget',
          'src',
          'sample-widget.test.ts',
        ),
      ),
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(
          repoRoot,
          'app',
          'packages',
          'features',
          'sample-widget',
          'src',
          'sample-widget.golden.test.ts',
        ),
      ),
    ).toBe(true);
    expect(
      fs.existsSync(path.join(repoRoot, 'app', 'e2e', 'journeys', 'sample-widget.spec.ts')),
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(repoRoot, 'app', 'e2e', 'frame-check', 'scenarios', 'sampleWidget.ts'),
      ),
    ).toBe(true);
    expect(fs.existsSync(path.join(repoRoot, 'design', 'sample-widget', 'README.md'))).toBe(true);

    const flagsAfter = fs.readFileSync(
      path.join(repoRoot, 'app', 'packages', 'core', 'src', 'featureFlags.ts'),
      'utf8',
    );
    expect(flagsAfter).toContain('sampleWidget: false,');

    // Re-running refuses to overwrite and leaves files untouched
    expect(() =>
      scaffoldFeature({
        feature: 'sample-widget',
        mode: 'part',
        repoRoot,
      }),
    ).toThrow(/Refusing to overwrite/);

    // Pre-existing single target file aborts before writing ANY file
    const clashDesignDir = path.join(repoRoot, 'design', 'clash-feature');
    fs.mkdirSync(clashDesignDir, { recursive: true });
    const existingReadme = path.join(clashDesignDir, 'README.md');
    fs.writeFileSync(existingReadme, '# keep me\n', 'utf8');

    expect(() =>
      scaffoldFeature({
        feature: 'clash-feature',
        mode: 'sketch',
        repoRoot,
      }),
    ).toThrow(/Refusing to overwrite existing file "design\/clash-feature\/README\.md"/);
    expect(fs.readFileSync(existingReadme, 'utf8')).toBe('# keep me\n');
    expect(fs.existsSync(path.join(repoRoot, 'app', 'packages', 'features', 'clash-feature'))).toBe(
      false,
    );
    expect(
      fs.readFileSync(
        path.join(repoRoot, 'app', 'packages', 'core', 'src', 'featureFlags.ts'),
        'utf8',
      ),
    ).not.toContain('clashFeature');
  });
});
