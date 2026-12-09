import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type TestChangedOptions = {
  readonly base: string;
  readonly dryRun: boolean;
  readonly skipFrames: boolean;
  readonly help: boolean;
};

export type FrameRegistryEntry = {
  readonly id: string;
  readonly htmlRelPath: string;
};

export type ChangedTestCommand = {
  readonly kind: 'vitest' | 'playwright' | 'phase1' | 'frame-check';
  readonly bin: 'npm' | 'playwright';
  readonly args: readonly string[];
  readonly display: string;
};

export type ChangedTestPlan = {
  readonly changedFiles: readonly string[];
  readonly vitestTargets: readonly string[];
  readonly e2eSpecs: readonly string[];
  readonly frames: readonly string[];
  readonly unmappedAppFiles: readonly string[];
  readonly fallbackPhase1: boolean;
  readonly commands: readonly ChangedTestCommand[];
};

const FEATURE_SPEC_OVERRIDES: Partial<Readonly<Record<string, readonly string[]>>> = {
  '3d-view': ['3d-view-constrain.spec.ts', 'step3-3d-view.spec.ts'],
  dimensions: ['dimensions-dimension.spec.ts'],
  errors: ['errors-diagnostics.spec.ts'],
  fillet: ['fillet-chamfer.spec.ts'],
  'import-export': ['svg-wider-import.spec.ts', 'svg-wider-export.spec.ts'],
  materials: ['rewrite-spb3.spec.ts'],
  move: ['move.spec.ts', 'move-gizmo-visible.spec.ts'],
  revolve: ['revolve.spec.ts', 'ghost-profile-revolve.spec.ts'],
  'solid-tools-plus': ['solid-tools-b3b.spec.ts'],
  'view-cube': ['view-cube-parity.spec.ts'],
};

function normalizeRelPath(filePath: string): string {
  return filePath.replaceAll('\\', '/').replace(/^\.\//, '');
}

export function parseTestChangedArgs(args: readonly string[]): TestChangedOptions {
  let base = 'origin/main';
  let dryRun = false;
  let skipFrames = false;
  let help = false;
  let sawPositionalBase = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args.at(i);
    if (arg === undefined || arg === '--') {
      continue;
    }
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--skip-frames') {
      skipFrames = true;
    } else if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--base') {
      const next = args.at(i + 1);
      if (next !== undefined && next !== '') {
        base = next;
        i += 1;
      }
    } else if (arg.startsWith('--base=')) {
      const value = arg.slice('--base='.length);
      if (value !== '') {
        base = value;
      }
    } else if (!arg.startsWith('-') && !sawPositionalBase) {
      base = arg;
      sawPositionalBase = true;
    }
  }

  return { base, dryRun, skipFrames, help };
}

export function parseFrameRegistry(source: string): readonly FrameRegistryEntry[] {
  const entries: FrameRegistryEntry[] = [];
  const pattern = /id:\s*'([^']+)'[\s\S]*?htmlRelPath:\s*'([^']+)'/g;
  for (const match of source.matchAll(pattern)) {
    const id = match.at(1);
    const htmlRelPath = match.at(2);
    if (id !== undefined && htmlRelPath !== undefined) {
      entries.push({ id, htmlRelPath });
    }
  }
  return entries;
}

export function findChangedFrames(
  changedFiles: readonly string[],
  entries: readonly FrameRegistryEntry[],
): readonly string[] {
  const matched = new Set<string>();
  const designFiles = changedFiles
    .map(normalizeRelPath)
    .filter((file) => file.startsWith('design/'));

  for (const file of designFiles) {
    const rel = file.slice('design/'.length);
    const folder = rel.split('/')[0] ?? '';
    for (const entry of entries) {
      if (
        entry.htmlRelPath === rel ||
        (folder !== '' && entry.htmlRelPath.startsWith(`${folder}/`))
      ) {
        matched.add(entry.id);
      }
    }
  }

  return entries.filter((entry) => matched.has(entry.id)).map((entry) => entry.id);
}

function tryGitOutput(repoRoot: string, args: readonly string[]): string | null {
  try {
    return execFileSync('git', [...args], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

export function collectChangedFiles(repoRoot: string, base: string): readonly string[] {
  const mergeBase = tryGitOutput(repoRoot, ['merge-base', base, 'HEAD']);
  const diffBase = mergeBase !== null && mergeBase !== '' ? mergeBase : base;
  const diffOut = tryGitOutput(repoRoot, ['diff', '--name-only', diffBase]) ?? '';
  const untrackedOut = tryGitOutput(repoRoot, ['ls-files', '--others', '--exclude-standard']) ?? '';

  const files = new Set<string>();
  for (const line of `${diffOut}\n${untrackedOut}`.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed !== '') {
      files.add(normalizeRelPath(trimmed));
    }
  }
  return [...files].sort();
}

export function mapFeatureToE2eSpecs(
  feature: string,
  fileRelPath: string,
  availableSpecs: readonly string[],
): readonly string[] {
  const availableSet = new Set(availableSpecs);
  const candidates = new Set<string>();

  let skipGenericPrefixMatch = false;
  if (feature === 'cam-mode') {
    for (const spec of availableSpecs) {
      if (spec.startsWith('cam-')) {
        candidates.add(spec);
      }
    }
  } else if (feature === 'extrude') {
    for (const spec of availableSpecs) {
      if (spec.startsWith('extrude-')) {
        candidates.add(spec);
      }
    }
    candidates.add('step4-extrude.spec.ts');
    candidates.add('ghost-profile-extrude.spec.ts');
  } else if (feature === 'sketch') {
    const subMatch = /(?:^|\/)src\/([^/]+)\//.exec(normalizeRelPath(fileRelPath));
    const subtool = subMatch?.at(1);
    let matchedSubtool = false;
    if (subtool !== undefined) {
      if (subtool === 'offset') {
        if (availableSet.has('offset-reference.spec.ts')) {
          candidates.add('offset-reference.spec.ts');
          matchedSubtool = true;
        }
      } else {
        for (const candidate of [`${subtool}.spec.ts`, `sketch-${subtool}.spec.ts`]) {
          if (availableSet.has(candidate)) {
            candidates.add(candidate);
            matchedSubtool = true;
          }
        }
      }
    }
    if (matchedSubtool) {
      skipGenericPrefixMatch = true;
    } else {
      candidates.add('sketch-line.spec.ts');
      candidates.add('sketch-rect.spec.ts');
      candidates.add('sketch-to-solid.spec.ts');
    }
  } else {
    const overrides = FEATURE_SPEC_OVERRIDES[feature];
    if (overrides !== undefined) {
      for (const spec of overrides) {
        candidates.add(spec);
      }
    }
  }

  if (!skipGenericPrefixMatch) {
    for (const spec of availableSpecs) {
      if (spec === `${feature}.spec.ts` || spec.startsWith(`${feature}-`)) {
        candidates.add(spec);
      }
    }
  }

  return [...candidates]
    .filter((spec) => availableSet.has(spec))
    .sort()
    .map((spec) => `e2e/journeys/${spec}`);
}

export type PlanChangedTestsInput = {
  readonly changedFiles: readonly string[];
  readonly availableSpecs: readonly string[];
  readonly existingToolTests: readonly string[];
  readonly frameEntries: readonly FrameRegistryEntry[];
  readonly skipFrames?: boolean;
};

export function planChangedTests(input: PlanChangedTestsInput): ChangedTestPlan {
  const {
    changedFiles,
    availableSpecs,
    existingToolTests,
    frameEntries,
    skipFrames = false,
  } = input;

  const normalizedFiles = [...new Set(changedFiles.map(normalizeRelPath))].sort();
  const vitestTargets = new Set<string>();
  const e2eSpecs = new Set<string>();
  const frameIds = new Set<string>(findChangedFrames(normalizedFiles, frameEntries));
  const unmappedAppFiles = new Set<string>();
  const existingToolTestSet = new Set(existingToolTests);

  for (const file of normalizedFiles) {
    if (file.startsWith('design/')) {
      continue;
    }
    if (!file.startsWith('app/') || file.endsWith('.md')) {
      continue;
    }

    const appRel = file.slice('app/'.length);

    if (appRel.startsWith('tools/')) {
      const toolSub = appRel.slice('tools/'.length);
      if (toolSub.endsWith('.test.ts')) {
        vitestTargets.add(appRel);
      } else if (toolSub.endsWith('.ts') && !toolSub.includes('/')) {
        const stem = toolSub.slice(0, -'.ts'.length);
        const testName = `${stem}.test.ts`;
        vitestTargets.add(existingToolTestSet.has(testName) ? `tools/${testName}` : 'tools');
      } else {
        vitestTargets.add('tools');
      }
      continue;
    }

    const featureMatch = /^packages\/features\/([^/]+)\/(.+)$/.exec(appRel);
    const featureName = featureMatch?.at(1);
    const featureRest = featureMatch?.at(2);
    if (featureName !== undefined && featureRest !== undefined) {
      vitestTargets.add(`packages/features/${featureName}`);
      for (const spec of mapFeatureToE2eSpecs(featureName, featureRest, availableSpecs)) {
        e2eSpecs.add(spec);
      }
      for (const entry of frameEntries) {
        if (entry.htmlRelPath.startsWith(`${featureName}/`)) {
          frameIds.add(entry.id);
        }
      }
      continue;
    }

    const pkgMatch = /^packages\/([^/]+)\/(.+)$/.exec(appRel);
    const pkgName = pkgMatch?.at(1);
    const pkgRest = pkgMatch?.at(2);
    if (pkgName !== undefined && pkgRest !== undefined) {
      vitestTargets.add(`packages/${pkgName}`);
      if (pkgName === 'app') {
        const subMatch = /^src\/([^/]+)\//.exec(pkgRest);
        const subarea = subMatch?.at(1);
        if (subarea !== undefined) {
          for (const spec of mapFeatureToE2eSpecs(subarea, pkgRest, availableSpecs)) {
            e2eSpecs.add(spec);
          }
        }
      }
      continue;
    }

    if (appRel.startsWith('e2e/journeys/') && appRel.endsWith('.spec.ts')) {
      e2eSpecs.add(appRel);
      continue;
    }

    if (appRel.startsWith('e2e/frame-check/')) {
      e2eSpecs.add('e2e/journeys/frame-check.spec.ts');
      continue;
    }

    unmappedAppFiles.add(file);
  }

  const sortedVitest = [...vitestTargets].sort();
  const sortedE2e = [...e2eSpecs].sort();
  const sortedFrames = frameEntries
    .filter((entry) => frameIds.has(entry.id))
    .map((entry) => entry.id);
  const sortedUnmapped = [...unmappedAppFiles].sort();
  const fallbackPhase1 = sortedUnmapped.length > 0;

  const commands: ChangedTestCommand[] = [];
  if (sortedVitest.length > 0) {
    commands.push({
      kind: 'vitest',
      bin: 'npm',
      args: ['test', '--', ...sortedVitest],
      display: `npm test -- ${sortedVitest.join(' ')}`,
    });
  }

  if (fallbackPhase1) {
    commands.push({
      kind: 'phase1',
      bin: 'npm',
      args: ['run', 'test:e2e:phase1'],
      display: 'npm run test:e2e:phase1',
    });
  }

  const filteredE2e = fallbackPhase1
    ? sortedE2e.filter(
        (spec) =>
          spec !== 'e2e/journeys/frame-check.spec.ts' && spec !== 'e2e/journeys/app-shell.spec.ts',
      )
    : sortedE2e;

  if (filteredE2e.length > 0) {
    commands.push({
      kind: 'playwright',
      bin: 'playwright',
      args: ['test', ...filteredE2e, '--project=desktop-mouse'],
      display: `npx playwright test ${filteredE2e.join(' ')} --project=desktop-mouse`,
    });
  }

  if (!skipFrames && sortedFrames.length > 0) {
    commands.push({
      kind: 'frame-check',
      bin: 'npm',
      args: ['run', 'frame-check', '--', ...sortedFrames],
      display: `npm run frame-check -- ${sortedFrames.join(' ')}`,
    });
  }

  return {
    changedFiles: normalizedFiles,
    vitestTargets: sortedVitest,
    e2eSpecs: sortedE2e,
    frames: sortedFrames,
    unmappedAppFiles: sortedUnmapped,
    fallbackPhase1,
    commands,
  };
}

function collectAvailableSpecs(journeysDir: string, prefix = ''): string[] {
  if (!existsSync(journeysDir)) {
    return [];
  }
  const results: string[] = [];
  for (const entry of readdirSync(journeysDir, { withFileTypes: true })) {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      results.push(...collectAvailableSpecs(path.join(journeysDir, entry.name), rel));
    } else if (entry.isFile() && entry.name.endsWith('.spec.ts')) {
      results.push(rel);
    }
  }
  return results.sort();
}

function collectExistingToolTests(toolsDir: string): string[] {
  if (!existsSync(toolsDir)) {
    return [];
  }
  return readdirSync(toolsDir)
    .filter((name) => name.endsWith('.test.ts'))
    .sort();
}

function runCommand(cmd: ChangedTestCommand, appRoot: string): number {
  process.stdout.write(`\n==> ${cmd.display}\n`);

  if (cmd.bin === 'playwright') {
    const playwrightCli = path.join(appRoot, 'node_modules', 'playwright', 'cli.js');
    if (existsSync(playwrightCli)) {
      const res = spawnSync(process.execPath, [playwrightCli, ...cmd.args], {
        cwd: appRoot,
        stdio: 'inherit',
      });
      return res.status ?? 1;
    }
    const isWin = process.platform === 'win32';
    const res = spawnSync(isWin ? 'npx.cmd' : 'npx', ['playwright', ...cmd.args], {
      cwd: appRoot,
      stdio: 'inherit',
      shell: isWin,
    });
    return res.status ?? 1;
  }

  const npmExecPath = process.env.npm_execpath;
  if (npmExecPath !== undefined && npmExecPath !== '' && existsSync(npmExecPath)) {
    const res = spawnSync(process.execPath, [npmExecPath, ...cmd.args], {
      cwd: appRoot,
      stdio: 'inherit',
    });
    return res.status ?? 1;
  }

  const isWin = process.platform === 'win32';
  const res = spawnSync(isWin ? 'npm.cmd' : 'npm', [...cmd.args], {
    cwd: appRoot,
    stdio: 'inherit',
    shell: isWin,
  });
  return res.status ?? 1;
}

function main(): void {
  const options = parseTestChangedArgs(process.argv.slice(2));
  if (options.help) {
    console.log(
      'Usage: npm run test:changed [-- [--base <git-ref>] [--dry-run] [--skip-frames]]\n' +
        'Maps changed files against <git-ref> (default origin/main) to Vitest targets, E2E specs, and frame-check frames.',
    );
    return;
  }

  const here = path.dirname(fileURLToPath(import.meta.url));
  const appRoot = path.resolve(here, '..');
  const repoRoot = path.resolve(appRoot, '..');
  const registryPath = path.join(appRoot, 'e2e', 'frame-check', 'registry.ts');
  const frameEntries = existsSync(registryPath)
    ? parseFrameRegistry(readFileSync(registryPath, 'utf8'))
    : [];

  const plan = planChangedTests({
    changedFiles: collectChangedFiles(repoRoot, options.base),
    availableSpecs: collectAvailableSpecs(path.join(appRoot, 'e2e', 'journeys')),
    existingToolTests: collectExistingToolTests(path.join(appRoot, 'tools')),
    frameEntries,
    skipFrames: options.skipFrames,
  });

  if (plan.fallbackPhase1) {
    console.log(
      `test-changed: unmapped app file(s) [${plan.unmappedAppFiles.join(', ')}] -> falling back to npm run test:e2e:phase1`,
    );
  }

  if (plan.commands.length === 0) {
    console.log(`test-changed: no matching tests or frames changed vs ${options.base}`);
    return;
  }

  console.log(`test-changed (${options.base}): planned commands:`);
  for (const cmd of plan.commands) {
    console.log(`  - ${cmd.display}`);
  }

  if (options.dryRun) {
    return;
  }

  for (const cmd of plan.commands) {
    const code = runCommand(cmd, appRoot);
    if (code !== 0) {
      process.exitCode = code;
      return;
    }
  }
}

const entry = process.argv[1] ?? '';
if (entry.endsWith('test-changed.ts') || entry.endsWith('test-changed.js')) {
  main();
}
