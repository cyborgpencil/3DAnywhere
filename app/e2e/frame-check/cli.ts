import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { argv, env, execPath, exit } from 'node:process';
import { fileURLToPath } from 'node:url';
import { FRAME_SCENARIOS, resolveFrameScenario } from './registry.ts';

type ParsedArgs = {
  list: boolean;
  all: boolean;
  full: boolean;
  noBuild: boolean;
  url?: string | undefined;
  outDir?: string | undefined;
  tolerance?: string | undefined;
  maxDiff?: string | undefined;
  frames: string[];
};

function parseCliArgs(args: readonly string[]): ParsedArgs {
  const parsed: ParsedArgs = { list: false, all: false, full: false, noBuild: false, frames: [] };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? '';
    if (arg === '--list') parsed.list = true;
    else if (arg === '--all') parsed.all = true;
    else if (arg === '--full') parsed.full = true;
    else if (arg === '--no-build') parsed.noBuild = true;
    else if (arg === '--url' && args[i + 1]) parsed.url = args[++i];
    else if (arg === '--out' && args[i + 1]) parsed.outDir = args[++i];
    else if (arg === '--tolerance' && args[i + 1]) parsed.tolerance = args[++i];
    else if (arg === '--max-diff' && args[i + 1]) parsed.maxDiff = args[++i];
    else if (arg === '--help' || arg === '-h') parsed.list = true;
    else if (arg !== '--') parsed.frames.push(arg);
  }
  return parsed;
}

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => {
        if (!addr || typeof addr === 'string') {
          reject(new Error('Could not determine ephemeral port'));
          return;
        }
        resolve(addr.port);
      });
    });
  });
}

async function main(): Promise<void> {
  const parsed = parseCliArgs(argv.slice(2));
  if (parsed.list || (!parsed.all && !parsed.full && parsed.frames.length === 0)) {
    console.log(
      'Usage: npm run frame-check -- <frame> [...] [--all] [--full] [--list] [--url <url>] [--no-build]',
    );
    console.log('Available frames:');
    for (const item of FRAME_SCENARIOS) {
      const tag = item.smoke ? ' [smoke]' : '';
      console.log(`  - ${item.id} (alias: ${item.aliases[0] ?? item.id})${tag}`);
    }
    exit(parsed.list ? 0 : 1);
  }

  const here = path.dirname(fileURLToPath(import.meta.url));
  const appRoot = path.resolve(here, '..', '..');
  const outDir = parsed.outDir
    ? path.resolve(appRoot, parsed.outDir)
    : path.resolve(appRoot, 'frame-check-results');
  const selected = parsed.full
    ? FRAME_SCENARIOS.map((f) => f.id)
    : parsed.all
      ? FRAME_SCENARIOS.filter((f) => f.smoke).map((f) => f.id)
      : parsed.frames;
  const port = parsed.url ? 0 : await findFreePort();

  const childEnv: NodeJS.ProcessEnv = {
    ...env,
    FRAME_CHECK_MODE: 'cli',
    FRAME_CHECK_FRAMES: selected.join(','),
    FRAME_CHECK_OUT_DIR: outDir,
    FRAME_CHECK_NO_BUILD: parsed.noBuild ? '1' : '0',
    ...(parsed.url ? { FRAME_CHECK_URL: parsed.url } : { FRAME_CHECK_PORT: String(port) }),
    ...(parsed.tolerance ? { FRAME_CHECK_TOLERANCE: parsed.tolerance } : {}),
    ...(parsed.maxDiff ? { FRAME_CHECK_MAX_DIFF: parsed.maxDiff } : {}),
  };

  const playwrightCli = path.resolve(appRoot, 'node_modules', 'playwright', 'cli.js');
  const res = spawnSync(
    execPath,
    [playwrightCli, 'test', '--config', 'e2e/frame-check/playwright.config.ts'],
    { cwd: appRoot, env: childEnv, stdio: 'inherit' },
  );

  if ((res.status ?? 1) !== 0) {
    exit(res.status ?? 1);
  }

  for (const frame of selected) {
    const match = resolveFrameScenario(frame);
    const id = match?.id ?? frame;
    const reportPath = path.join(outDir, `${id}-report.md`);
    if (existsSync(reportPath)) {
      console.log('\n' + readFileSync(reportPath, 'utf8'));
    }
  }
}

void main();
