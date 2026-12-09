import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type GateMode = 'minimal' | 'full';

export type GateOptions = {
  readonly mode: GateMode;
  readonly base: string;
  readonly help: boolean;
};

export type FrameRegistryEntry = {
  readonly id: string;
  readonly htmlRelPath: string;
};

export type GateCommand = {
  readonly bin: string;
  readonly args: readonly string[];
  readonly display: string;
};

export type GateStep = {
  readonly name: string;
  readonly command?: GateCommand;
  readonly skipReason?: string;
};

export type GateStepResult = {
  readonly name: string;
  readonly status: 'PASS' | 'FAIL' | 'SKIP';
  readonly durationMs: number;
  readonly note: string;
};

export type GateRunResult = {
  readonly passed: boolean;
  readonly totalMs: number;
  readonly steps: readonly GateStepResult[];
};

export type StepRunner = (cmd: GateCommand) => number;

export function parseGateArgs(args: readonly string[]): GateOptions {
  let mode: GateMode = 'minimal';
  let base = 'origin/main';
  let help = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args.at(i);
    if (arg === undefined || arg === '--') {
      continue;
    }
    if (arg === '--full') {
      mode = 'full';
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
    }
  }

  return { mode, base, help };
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

function normalizeRelPath(filePath: string): string {
  return filePath.replaceAll('\\', '/').replace(/^\.\//, '');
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

export function fallbackVitestTargets(changedFiles: readonly string[]): readonly string[] {
  const targets = new Set<string>();

  for (const rawFile of changedFiles) {
    const file = normalizeRelPath(rawFile);
    if (file.endsWith('.md')) {
      continue;
    }
    const featureMatch = /^app\/packages\/features\/([^/]+)\//.exec(file);
    if (featureMatch?.[1] !== undefined) {
      targets.add(`packages/features/${featureMatch[1]}`);
      continue;
    }
    const packageMatch = /^app\/packages\/([^/]+)\//.exec(file);
    if (packageMatch?.[1] !== undefined) {
      targets.add(`packages/${packageMatch[1]}`);
      continue;
    }
    if (file.startsWith('app/tools/')) {
      targets.add('tools');
    }
  }

  return [...targets].sort();
}

export type BuildGatePlanInput = {
  readonly mode: GateMode;
  readonly base: string;
  readonly changedFiles: readonly string[];
  readonly frameEntries: readonly FrameRegistryEntry[];
  readonly hasTestChangedTool: boolean;
};

function npmCommand(args: readonly string[], display?: string): GateCommand {
  return {
    bin: 'npm',
    args,
    display: display ?? `npm ${args.join(' ')}`,
  };
}

export function buildGatePlan(input: BuildGatePlanInput): readonly GateStep[] {
  const { mode, base, changedFiles, frameEntries, hasTestChangedTool } = input;

  if (mode === 'full') {
    return [
      { name: 'typecheck', command: npmCommand(['run', 'typecheck']) },
      { name: 'lint', command: npmCommand(['run', 'lint']) },
      { name: 'format:check', command: npmCommand(['run', 'format:check']) },
      { name: 'unit', command: npmCommand(['test'], 'npm test') },
      { name: 'build', command: npmCommand(['run', 'build']) },
      {
        name: 'privacy-scan',
        command: {
          bin: 'node',
          args: ['tools/privacy-scan.ts', `${base}..HEAD`],
          display: `node tools/privacy-scan.ts ${base}..HEAD`,
        },
      },
      { name: 'license-check', command: npmCommand(['run', 'license-check']) },
      { name: 'audit', command: npmCommand(['audit', '--audit-level=high']) },
      { name: 'frame-check', command: npmCommand(['run', 'frame-check', '--', '--all']) },
      { name: 'e2e:phase1', command: npmCommand(['run', 'test:e2e:phase1']) },
    ];
  }

  const changedFrames = findChangedFrames(changedFiles, frameEntries);
  const frameStep: GateStep =
    changedFrames.length > 0
      ? {
          name: 'frame-check',
          command: npmCommand(['run', 'frame-check', '--', ...changedFrames]),
        }
      : {
          name: 'frame-check',
          skipReason: 'no changed frames',
        };

  let changedTestsStep: GateStep;
  if (hasTestChangedTool) {
    changedTestsStep = {
      name: 'changed-tests',
      command: {
        bin: 'node',
        args: ['tools/test-changed.ts', '--base', base, '--skip-frames'],
        display: `node tools/test-changed.ts --base ${base} --skip-frames`,
      },
    };
  } else {
    const targets = fallbackVitestTargets(changedFiles);
    changedTestsStep =
      targets.length > 0
        ? {
            name: 'changed-tests',
            command: npmCommand(['test', '--', ...targets]),
          }
        : {
            name: 'changed-tests',
            skipReason: 'no touched app test targets',
          };
  }

  return [
    { name: 'typecheck', command: npmCommand(['run', 'typecheck']) },
    { name: 'lint', command: npmCommand(['run', 'lint']) },
    { name: 'build', command: npmCommand(['run', 'build']) },
    {
      name: 'privacy-scan',
      command: {
        bin: 'node',
        args: ['tools/privacy-scan.ts', `${base}..HEAD`],
        display: `node tools/privacy-scan.ts ${base}..HEAD`,
      },
    },
    frameStep,
    {
      name: 'smoke',
      command: {
        bin: 'playwright',
        args: ['test', 'e2e/journeys/app-shell.spec.ts', '--project=desktop-mouse'],
        display: 'npx playwright test e2e/journeys/app-shell.spec.ts --project=desktop-mouse',
      },
    },
    changedTestsStep,
  ];
}

export function executeGatePlan(
  steps: readonly GateStep[],
  runner: StepRunner,
  now: () => number = () => Date.now(),
): GateRunResult {
  const results: GateStepResult[] = [];
  let failed = false;
  let totalMs = 0;

  for (const step of steps) {
    if (failed) {
      results.push({
        name: step.name,
        status: 'SKIP',
        durationMs: 0,
        note: 'stopped after failure',
      });
      continue;
    }

    if (step.command === undefined) {
      results.push({
        name: step.name,
        status: 'SKIP',
        durationMs: 0,
        note: step.skipReason ?? 'skipped',
      });
      continue;
    }

    const startMs = now();
    const exitCode = runner(step.command);
    const durationMs = Math.max(0, now() - startMs);
    totalMs += durationMs;

    if (exitCode === 0) {
      results.push({
        name: step.name,
        status: 'PASS',
        durationMs,
        note: step.command.display,
      });
    } else {
      failed = true;
      results.push({
        name: step.name,
        status: 'FAIL',
        durationMs,
        note: `exit ${String(exitCode)}`,
      });
    }
  }

  return {
    passed: !failed,
    totalMs,
    steps: results,
  };
}

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

function padRow(
  cells: readonly [string, string, string, string],
  widths: readonly [number, number, number],
): string {
  return `${cells[0].padEnd(widths[0])}  ${cells[1].padEnd(widths[1])}  ${cells[2].padStart(widths[2])}  ${cells[3]}`;
}

export function formatSummaryTable(result: GateRunResult, mode: GateMode): string {
  const rows: [string, string, string, string][] = result.steps.map((step) => [
    step.name,
    step.status,
    formatSeconds(step.durationMs),
    step.note,
  ]);
  const totalStatus = result.passed ? 'PASS' : 'FAIL';
  const totalRow: [string, string, string, string] = [
    'TOTAL',
    totalStatus,
    formatSeconds(result.totalMs),
    `mode=${mode}`,
  ];

  const allRows: readonly [string, string, string, string][] = [
    ['Step', 'Status', 'Time', 'Note'],
    ...rows,
    totalRow,
  ];
  const w0 = Math.max(...allRows.map((r) => r[0].length));
  const w1 = Math.max(...allRows.map((r) => r[1].length));
  const w2 = Math.max(...allRows.map((r) => r[2].length));
  const widths: [number, number, number] = [w0, w1, w2];
  const divider = `${'-'.repeat(w0)}  ${'-'.repeat(w1)}  ${'-'.repeat(w2)}  ${'-'.repeat(24)}`;

  const lines = [
    `Gate summary (${mode})`,
    padRow(['Step', 'Status', 'Time', 'Note'], widths),
    divider,
    ...rows.map((r) => padRow(r, widths)),
    divider,
    padRow(totalRow, widths),
  ];

  return lines.join('\n');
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

export function runStepCommand(cmd: GateCommand, appRoot: string): number {
  process.stdout.write(`\n==> ${cmd.display}\n`);

  if (cmd.bin === 'node') {
    const res = spawnSync(process.execPath, [...cmd.args], {
      cwd: appRoot,
      stdio: 'inherit',
    });
    return res.status ?? 1;
  }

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

  if (cmd.bin === 'npm') {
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

  const res = spawnSync(cmd.bin, [...cmd.args], {
    cwd: appRoot,
    stdio: 'inherit',
  });
  return res.status ?? 1;
}

function main(): void {
  const options = parseGateArgs(process.argv.slice(2));
  if (options.help) {
    console.log(
      'Usage: npm run gate [-- --full] [--base <git-ref>]\n' +
        '  default: minimal Ship Loop gate (typecheck, lint, build+budget, privacy-scan, changed frames, smoke, changed tests)\n' +
        '  --full:  full gate (typecheck, lint, format:check, unit, build+budget, privacy-scan, license-check, audit, frame-check --all, test:e2e:phase1)',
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
  const changedFiles =
    options.mode === 'minimal' ? collectChangedFiles(repoRoot, options.base) : [];
  const hasTestChangedTool = existsSync(path.join(appRoot, 'tools', 'test-changed.ts'));

  const plan = buildGatePlan({
    mode: options.mode,
    base: options.base,
    changedFiles,
    frameEntries,
    hasTestChangedTool,
  });
  const result = executeGatePlan(plan, (cmd) => runStepCommand(cmd, appRoot));
  console.log(`\n${formatSummaryTable(result, options.mode)}`);
  if (!result.passed) {
    process.exitCode = 1;
  }
}

const entry = process.argv[1] ?? '';
if (entry.endsWith('gate.ts') || entry.endsWith('gate.js')) {
  main();
}
