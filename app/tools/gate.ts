import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  collectChangedFiles,
  findChangedFrames,
  parseFrameRegistry,
  type FrameRegistryEntry,
} from './test-changed.ts';

export { findChangedFrames, parseFrameRegistry, type FrameRegistryEntry };

export type GateMode = 'minimal' | 'full';

export type GateOptions = {
  readonly mode: GateMode;
  readonly base: string;
  readonly help: boolean;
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

export type BuildGatePlanInput = {
  readonly mode: GateMode;
  readonly base: string;
  readonly changedFiles: readonly string[];
  readonly frameEntries: readonly FrameRegistryEntry[];
};

function npmCommand(args: readonly string[], display?: string): GateCommand {
  return {
    bin: 'npm',
    args,
    display: display ?? `npm ${args.join(' ')}`,
  };
}

export function buildGatePlan(input: BuildGatePlanInput): readonly GateStep[] {
  const { mode, base, changedFiles, frameEntries } = input;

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
    {
      name: 'changed-tests',
      command: {
        bin: 'node',
        args: ['tools/test-changed.ts', '--base', base, '--skip-frames'],
        display: `node tools/test-changed.ts --base ${base} --skip-frames`,
      },
    },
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

  const plan = buildGatePlan({
    mode: options.mode,
    base: options.base,
    changedFiles,
    frameEntries,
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
