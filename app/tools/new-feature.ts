import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type FeatureMode = 'part' | 'sketch';

export type NewFeatureOptions = {
  readonly feature: string;
  readonly flag?: string | undefined;
  readonly mode?: FeatureMode | undefined;
  readonly repoRoot?: string | undefined;
  readonly dryRun?: boolean | undefined;
};

export type PlannedFileWrite = {
  readonly path: string;
  readonly relativePath: string;
  readonly content: string;
};

export type NewFeatureResult = {
  readonly feature: string;
  readonly flagKey: string;
  readonly actionId: string;
  readonly mode: FeatureMode;
  readonly createdFiles: readonly PlannedFileWrite[];
  readonly updatedFiles: readonly PlannedFileWrite[];
};

const FEATURE_SLUG_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const FLAG_KEY_RE = /^[a-z][A-Za-z0-9]*$/;
const VALID_MODES: readonly FeatureMode[] = ['part', 'sketch'];

export function toCamelCase(kebab: string): string {
  return kebab
    .split('-')
    .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join('');
}

export function toPascalCase(kebab: string): string {
  return kebab
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

export function toUpperSnakeCase(kebab: string): string {
  return kebab.replace(/-/g, '_').toUpperCase();
}

export function toTitleLabel(kebab: string): string {
  return kebab
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/** Validates a kebab-case feature slug (starts with a lowercase letter). */
export function validateFeatureSlug(feature: string): void {
  if (!FEATURE_SLUG_RE.test(feature)) {
    throw new Error(
      `Invalid feature slug "${feature}". Use lowercase kebab-case starting with a letter (e.g., "loft-tool").`,
    );
  }
}

/** Validates a camelCase feature flag key. */
export function validateFlagKey(flag: string): void {
  if (!FLAG_KEY_RE.test(flag)) {
    throw new Error(
      `Invalid flag key "${flag}". Use camelCase starting with a lowercase letter (e.g., "loftTool").`,
    );
  }
}

function readFlagValue(argv: readonly string[], index: number, flag: string): string {
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`Missing value for ${flag}.`);
  }
  return value;
}

/** Parses CLI arguments for `new-feature`. */
export function parseNewFeatureArgs(
  argv: readonly string[],
): NewFeatureOptions | { readonly help: true } {
  let feature = '';
  let flag: string | undefined;
  let mode: FeatureMode | undefined;
  let dryRun = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') {
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      return { help: true };
    }
    if (arg === '--feature') {
      feature = readFlagValue(argv, i, '--feature');
      i += 1;
    } else if (arg === '--flag') {
      flag = readFlagValue(argv, i, '--flag');
      i += 1;
    } else if (arg === '--mode') {
      const raw = readFlagValue(argv, i, '--mode') as FeatureMode;
      if (!VALID_MODES.includes(raw)) {
        throw new Error(`Invalid --mode "${raw}". Expected one of: ${VALID_MODES.join(', ')}.`);
      }
      mode = raw;
      i += 1;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else {
      throw new Error(`Unknown argument "${arg}". Run with --help for usage.`);
    }
  }

  if (!feature) {
    throw new Error('--feature is required. Run with --help for usage.');
  }
  return { feature, flag, mode, dryRun };
}

function detectEol(text: string): '\r\n' | '\n' {
  return text.includes('\r\n') ? '\r\n' : '\n';
}

/** Inserts a default-OFF feature flag into `packages/core/src/featureFlags.ts`. */
export function insertFeatureFlag(source: string, flagKey: string): string {
  validateFlagKey(flagKey);
  if (
    new RegExp(`['"]${flagKey}['"]`).test(source) ||
    new RegExp(`\\b${flagKey}\\s*:`).test(source)
  ) {
    throw new Error(`Feature flag "${flagKey}" already exists in featureFlags.ts.`);
  }

  const eol = detectEol(source);
  const typeMatch = /(export type FeatureFlagKey =[\s\S]*?);/.exec(source);
  if (!typeMatch) {
    throw new Error('Could not locate FeatureFlagKey union in featureFlags.ts.');
  }
  const withType =
    source.slice(0, typeMatch.index) +
    `${typeMatch[1]}${eol}  | '${flagKey}';` +
    source.slice(typeMatch.index + typeMatch[0].length);

  const defaultsMatch =
    /(export const DEFAULT_FEATURE_FLAGS:\s*Readonly<Record<FeatureFlagKey,\s*boolean>>\s*=\s*\{[\s\S]*?)\};/.exec(
      withType,
    );
  if (!defaultsMatch) {
    throw new Error('Could not locate DEFAULT_FEATURE_FLAGS object in featureFlags.ts.');
  }
  const body = defaultsMatch[1].replace(/\s+$/, '');
  const needsComma = !body.endsWith('{') && !body.endsWith(',');
  const updatedDefaults = `${body}${needsComma ? ',' : ''}${eol}  ${flagKey}: false,${eol}};`;
  return (
    withType.slice(0, defaultsMatch.index) +
    updatedDefaults +
    withType.slice(defaultsMatch.index + defaultsMatch[0].length)
  );
}

/** Inserts an `AppActionId` union member into `packages/core/src/tools/events.ts`. */
export function insertAppActionId(source: string, actionId: string): string {
  if (new RegExp(`['"]${actionId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`).test(source)) {
    throw new Error(`AppActionId "${actionId}" already exists in events.ts.`);
  }
  const eol = detectEol(source);
  const unionMatch = /(export type AppActionId =[\s\S]*?);/.exec(source);
  if (!unionMatch) {
    throw new Error('Could not locate AppActionId union in events.ts.');
  }
  return (
    source.slice(0, unionMatch.index) +
    `${unionMatch[1]}${eol}  | '${actionId}';` +
    source.slice(unionMatch.index + unionMatch[0].length)
  );
}

/** Registers a planned Part rail manifest entry into `packages/app/src/manifest/partManifests.ts`. */
export function insertPartManifestEntry(
  source: string,
  feature: string,
  manifestConst: string,
): string {
  const importPath = `../../../features/${feature}/src/manifest`;
  if (source.includes(manifestConst) || source.includes(importPath)) {
    throw new Error(`Part manifest entry "${manifestConst}" already exists in partManifests.ts.`);
  }

  const eol = detectEol(source);
  const importLine = `import { ${manifestConst} } from '${importPath}';`;
  const toUiImportRe = /import \{ toUiIcon \} from '\.\/toUiIcon';/;
  let withImport: string;
  if (toUiImportRe.test(source)) {
    withImport = source.replace(
      toUiImportRe,
      `${importLine}${eol}import { toUiIcon } from './toUiIcon';`,
    );
  } else {
    const lastImport = [...source.matchAll(/^import\b[^;]+;/gm)].at(-1);
    if (!lastImport) {
      throw new Error('Could not locate import block in partManifests.ts.');
    }
    const insertAt = lastImport.index + lastImport[0].length;
    withImport = source.slice(0, insertAt) + `${eol}${importLine}` + source.slice(insertAt);
  }

  const plannedRe =
    /(export const PART_PLANNED_RAIL_ENTRIES:\s*readonly\s*PartRailDescriptor\[\]\s*=\s*)\[([\s\S]*?)\];/;
  const plannedMatch = plannedRe.exec(withImport);
  if (!plannedMatch) {
    throw new Error('Could not locate PART_PLANNED_RAIL_ENTRIES in partManifests.ts.');
  }
  const inner = plannedMatch[2].trim();
  const replacement =
    inner.length === 0
      ? `${plannedMatch[1]}[${eol}  ${manifestConst},${eol}];`
      : `${plannedMatch[1]}[${eol}  ${inner.replace(/,\s*$/, '')},${eol}  ${manifestConst},${eol}];`;

  return (
    withImport.slice(0, plannedMatch.index) +
    replacement +
    withImport.slice(plannedMatch.index + plannedMatch[0].length)
  );
}

/** Registers a stub scenario in `e2e/frame-check/registry.ts`. */
export function insertFrameScenarioEntry(
  source: string,
  opts: {
    readonly feature: string;
    readonly camelName: string;
    readonly pascalName: string;
    readonly is3d: boolean;
  },
): string {
  const scenarioId = `${opts.feature}-01-main`;
  const importPath = `./scenarios/${opts.camelName}.ts`;
  const fnName = `run${opts.pascalName}01Scenario`;

  if (source.includes(`'${scenarioId}'`) || source.includes(importPath)) {
    throw new Error(`Frame scenario "${scenarioId}" already exists in registry.ts.`);
  }

  const eol = detectEol(source);
  const importLine = `import { ${fnName} } from '${importPath}';`;
  const ctxAnchor = 'export type FrameScenarioContext';
  const ctxIndex = source.indexOf(ctxAnchor);
  if (ctxIndex === -1) {
    throw new Error('Could not locate FrameScenarioContext anchor in registry.ts.');
  }
  const withImport =
    source.slice(0, ctxIndex).replace(/\s+$/, '') +
    `${eol}${importLine}${eol}${eol}` +
    source.slice(ctxIndex);

  const arrayMatch =
    /(export const FRAME_SCENARIOS:\s*readonly\s*FrameScenarioEntry\[\]\s*=\s*\[[\s\S]*?)\];/.exec(
      withImport,
    );
  if (!arrayMatch) {
    throw new Error('Could not locate FRAME_SCENARIOS array in registry.ts.');
  }

  const htmlRelPath = `${opts.feature}/mockups/${scenarioId}.html`;
  const entryText = [
    `  {`,
    `    id: '${scenarioId}',`,
    `    aliases: ['${opts.feature}-01', '${htmlRelPath}'],`,
    `    htmlRelPath: '${htmlRelPath}',`,
    `    is3d: ${String(opts.is3d)},`,
    `    run: ${fnName},`,
    `  },`,
  ].join(eol);

  const body = arrayMatch[1].replace(/\s+$/, '');
  const updatedArray = `${body}${eol}${entryText}${eol}];`;
  return (
    withImport.slice(0, arrayMatch.index) +
    updatedArray +
    withImport.slice(arrayMatch.index + arrayMatch[0].length)
  );
}

function buildManifestSource(params: {
  readonly feature: string;
  readonly flagKey: string;
  readonly upperName: string;
  readonly pascalName: string;
  readonly titleLabel: string;
  readonly actionId: string;
  readonly mode: FeatureMode;
}): string {
  const modePrefix = params.mode === 'part' ? 'part' : 'sketch';
  const docMode = params.mode === 'part' ? 'model' : 'sketch';
  const railGroup = params.mode === 'part' ? 'left-part' : 'left-lower';
  return `import {
  isFeatureEnabled,
  type AppActionId,
  type PartRailDescriptor,
} from '@3da/core';

export const ${params.upperName}_TOOL_ID = '${modePrefix}.${params.feature}';
export const ${params.upperName}_ACTION_ID: AppActionId = '${params.actionId}';
export const ${params.upperName}_FLAG_KEY = '${params.flagKey}' as const;

/** Eager descriptor for ${params.titleLabel} rail entry and command search; runtime stays lazy. */
export const ${params.upperName}_FEATURE_MANIFEST: PartRailDescriptor = {
  id: ${params.upperName}_TOOL_ID,
  actionId: ${params.upperName}_ACTION_ID,
  railId: '${params.feature}',
  label: '${params.titleLabel}',
  modes: ['${docMode}'],
  rail: { group: '${railGroup}', icon: 'node', order: 100 },
  disabledReason: '${params.titleLabel}: gated by ${params.flagKey} flag',
};

/** Returns true only when the ${params.flagKey} feature flag is enabled. */
export function is${params.pascalName}Enabled(): boolean {
  return isFeatureEnabled(${params.upperName}_FLAG_KEY);
}
`;
}

function buildIndexSource(): string {
  return `export * from './manifest';
`;
}

function buildUnitTestSource(params: {
  readonly feature: string;
  readonly flagKey: string;
  readonly upperName: string;
  readonly pascalName: string;
  readonly titleLabel: string;
}): string {
  return `import { resetFeatureFlags, setFeatureFlagOverride } from '@3da/core';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ${params.upperName}_FEATURE_MANIFEST,
  ${params.upperName}_FLAG_KEY,
  is${params.pascalName}Enabled,
} from './manifest';

describe('${params.feature} feature flag & manifest', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('defaults ${params.flagKey} OFF and exposes manifest metadata', () => {
    expect(${params.upperName}_FLAG_KEY).toBe('${params.flagKey}');
    expect(is${params.pascalName}Enabled()).toBe(false);

    setFeatureFlagOverride(${params.upperName}_FLAG_KEY, true);
    expect(is${params.pascalName}Enabled()).toBe(true);

    expect(${params.upperName}_FEATURE_MANIFEST.railId).toBe('${params.feature}');
    expect(${params.upperName}_FEATURE_MANIFEST.label).toBe('${params.titleLabel}');
  });
});
`;
}

function buildGoldenTestSource(feature: string): string {
  return `import { addNodeCommand, createDocument, createDocumentStore, type SketchNode } from '@3da/core';
import { describe, expect, it } from 'vitest';

describe('${feature} document golden stub', () => {
  it('preserves deterministic document JSON across undo and redo', () => {
    let seq = 0;
    const nextId = () => {
      seq += 1;
      return \`golden-\${String(seq)}\`;
    };
    const doc = createDocument({ idGenerator: nextId });
    const store = createDocumentStore(doc);
    const baselineJson = JSON.stringify(store.getDocument());
    const planeId = Object.keys(doc.nodes).find((id) => doc.nodes[id]?.kind === 'plane') ?? '';
    const sketch: SketchNode = {
      id: 'golden-sketch',
      kind: 'sketch',
      name: 'Sketch 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      planeId,
      entities: {},
      dimensions: {},
      constraints: {},
    };

    store.dispatchBatch('Init ${feature}', [addNodeCommand(sketch)]);
    const committedJson = JSON.stringify(store.getDocument());
    expect(committedJson).not.toBe(baselineJson);

    expect(store.undo()).toBe(true);
    expect(JSON.stringify(store.getDocument())).toBe(baselineJson);

    expect(store.redo()).toBe(true);
    expect(JSON.stringify(store.getDocument())).toBe(committedJson);
  });
});
`;
}

function buildJourneySpecSource(feature: string, flagKey: string): string {
  return `import { expect, test } from '@playwright/test';
import { createHarnessClient, createInputDriver } from '../drivers';

test.describe('${feature} input parity journey', () => {
  test.fixme('matches document across mouse, touch, and pen', async ({ page }, testInfo) => {
    await page.goto('/?3da-test=1&flag-${flagKey}=1');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true });
      const doc = await harness.readDocument();
      expect(doc.schemaVersion).toBeGreaterThan(0);
    } finally {
      await driver.dispose();
    }
  });
});
`;
}

function buildFrameScenarioSource(feature: string, pascalName: string): string {
  return `import type { FrameScenarioContext } from '../registry.ts';

/** Frame-check stub for ${feature}-01-main. */
export async function run${pascalName}01Scenario(ctx: FrameScenarioContext): Promise<void> {
  await ctx.harness.reset({ deterministicIds: true });
}
`;
}

function buildDesignReadmeSource(feature: string, titleLabel: string, flagKey: string): string {
  return `# design/${feature}

Design folder stub for **${titleLabel}** (gated behind \`${flagKey}\`, default OFF).

## Mockups

Desktop frames (\`1280 × 720\`, 2x render) live in \`design/${feature}/mockups/\`:

| Frame | Shows | Status |
| --- | --- | --- |
| \`${feature}-01-main\` | Initial ${titleLabel} layout stub | stub |

## Open Guesses

- Document design decisions and guesses here before enabling \`${flagKey}\`.
`;
}

function readRequiredFile(absPath: string, relPath: string): string {
  if (!fs.existsSync(absPath)) {
    throw new Error(`Required target file "${relPath}" does not exist.`);
  }
  return fs.readFileSync(absPath, 'utf8');
}

/** Scaffolds a feature flag, manifest, design stub, frame-check stub, and test triple without overwriting. */
export function scaffoldFeature(options: NewFeatureOptions): NewFeatureResult {
  validateFeatureSlug(options.feature);

  const toolsDir = path.dirname(fileURLToPath(import.meta.url));
  const defaultRepoRoot = path.resolve(toolsDir, '..', '..');
  const repoRoot = path.resolve(options.repoRoot ?? defaultRepoRoot);
  const mode: FeatureMode = options.mode ?? 'part';
  const camelName = toCamelCase(options.feature);
  const flagKey = options.flag ?? camelName;
  validateFlagKey(flagKey);

  const pascalName = toPascalCase(options.feature);
  const upperName = toUpperSnakeCase(options.feature);
  const titleLabel = toTitleLabel(options.feature);
  const actionId = `tool.${camelName}`;
  const manifestConst = `${upperName}_FEATURE_MANIFEST`;

  const plannedNewSpecs: readonly { readonly rel: string; readonly content: string }[] = [
    {
      rel: path.join('app', 'packages', 'features', options.feature, 'src', 'manifest.ts'),
      content: buildManifestSource({
        feature: options.feature,
        flagKey,
        upperName,
        pascalName,
        titleLabel,
        actionId,
        mode,
      }),
    },
    {
      rel: path.join('app', 'packages', 'features', options.feature, 'src', 'index.ts'),
      content: buildIndexSource(),
    },
    {
      rel: path.join(
        'app',
        'packages',
        'features',
        options.feature,
        'src',
        `${options.feature}.test.ts`,
      ),
      content: buildUnitTestSource({
        feature: options.feature,
        flagKey,
        upperName,
        pascalName,
        titleLabel,
      }),
    },
    {
      rel: path.join(
        'app',
        'packages',
        'features',
        options.feature,
        'src',
        `${options.feature}.golden.test.ts`,
      ),
      content: buildGoldenTestSource(options.feature),
    },
    {
      rel: path.join('app', 'e2e', 'journeys', `${options.feature}.spec.ts`),
      content: buildJourneySpecSource(options.feature, flagKey),
    },
    {
      rel: path.join('app', 'e2e', 'frame-check', 'scenarios', `${camelName}.ts`),
      content: buildFrameScenarioSource(options.feature, pascalName),
    },
    {
      rel: path.join('design', options.feature, 'README.md'),
      content: buildDesignReadmeSource(options.feature, titleLabel, flagKey),
    },
  ];

  // Check every new file path up front so we never leave partial writes on collision.
  for (const spec of plannedNewSpecs) {
    const absPath = path.join(repoRoot, spec.rel);
    if (fs.existsSync(absPath)) {
      throw new Error(`Refusing to overwrite existing file "${spec.rel.replaceAll('\\', '/')}".`);
    }
  }

  // Compute all in-memory patches before writing anything to disk.
  const plannedUpdates: PlannedFileWrite[] = [];

  const flagsRel = path.join('app', 'packages', 'core', 'src', 'featureFlags.ts');
  const flagsAbs = path.join(repoRoot, flagsRel);
  const flagsNext = insertFeatureFlag(readRequiredFile(flagsAbs, flagsRel), flagKey);
  plannedUpdates.push({ path: flagsAbs, relativePath: flagsRel, content: flagsNext });

  const eventsRel = path.join('app', 'packages', 'core', 'src', 'tools', 'events.ts');
  const eventsAbs = path.join(repoRoot, eventsRel);
  if (fs.existsSync(eventsAbs)) {
    const eventsNext = insertAppActionId(fs.readFileSync(eventsAbs, 'utf8'), actionId);
    plannedUpdates.push({ path: eventsAbs, relativePath: eventsRel, content: eventsNext });
  }

  if (mode === 'part') {
    const partManifestsRel = path.join(
      'app',
      'packages',
      'app',
      'src',
      'manifest',
      'partManifests.ts',
    );
    const partManifestsAbs = path.join(repoRoot, partManifestsRel);
    if (fs.existsSync(partManifestsAbs)) {
      const partManifestsNext = insertPartManifestEntry(
        fs.readFileSync(partManifestsAbs, 'utf8'),
        options.feature,
        manifestConst,
      );
      plannedUpdates.push({
        path: partManifestsAbs,
        relativePath: partManifestsRel,
        content: partManifestsNext,
      });
    }
  }

  const registryRel = path.join('app', 'e2e', 'frame-check', 'registry.ts');
  const registryAbs = path.join(repoRoot, registryRel);
  const registryNext = insertFrameScenarioEntry(readRequiredFile(registryAbs, registryRel), {
    feature: options.feature,
    camelName,
    pascalName,
    is3d: mode === 'part',
  });
  plannedUpdates.push({ path: registryAbs, relativePath: registryRel, content: registryNext });

  const createdFiles: PlannedFileWrite[] = plannedNewSpecs.map((spec) => ({
    path: path.join(repoRoot, spec.rel),
    relativePath: spec.rel,
    content: spec.content,
  }));

  if (!options.dryRun) {
    for (const file of createdFiles) {
      fs.mkdirSync(path.dirname(file.path), { recursive: true });
      fs.writeFileSync(file.path, file.content, 'utf8');
    }
    for (const update of plannedUpdates) {
      fs.writeFileSync(update.path, update.content, 'utf8');
    }
  }

  return {
    feature: options.feature,
    flagKey,
    actionId,
    mode,
    createdFiles,
    updatedFiles: plannedUpdates,
  };
}

function printUsage(): void {
  console.log(
    [
      'Usage: npm run new-feature -- --feature <kebab-case> [options]',
      '',
      'Options:',
      '  --feature <slug>   New feature slug (kebab-case, e.g., loft-tool)',
      '  --flag <key>       Override default-OFF flag key (camelCase)',
      '  --mode <mode>      part | sketch (default: part)',
      '  --dry-run          Validate and print planned files without writing',
      '  --help, -h         Show this help message',
    ].join('\n'),
  );
}

function isCliEntry(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  return path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url));
}

if (isCliEntry()) {
  try {
    const parsed = parseNewFeatureArgs(process.argv.slice(2));
    if ('help' in parsed) {
      printUsage();
    } else {
      const result = scaffoldFeature(parsed);
      const prefix = parsed.dryRun ? '[dry-run] Would scaffold' : 'Scaffolded';
      console.log(`${prefix} feature "${result.feature}" (flag: ${result.flagKey}, default OFF):`);
      for (const file of result.createdFiles) {
        console.log(`  + ${file.relativePath}`);
      }
      for (const update of result.updatedFiles) {
        console.log(`  ~ ${update.relativePath}`);
      }
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
}
