import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildGatePlan,
  executeGatePlan,
  fallbackVitestTargets,
  findChangedFrames,
  formatSummaryTable,
  parseFrameRegistry,
  parseGateArgs,
} from './gate';

describe('parseGateArgs', () => {
  it('parses default minimal options, --full, --base, and --help', () => {
    expect(parseGateArgs([])).toEqual({
      mode: 'minimal',
      base: 'origin/main',
      help: false,
    });
    expect(parseGateArgs(['--', '--full', '--base', 'main'])).toEqual({
      mode: 'full',
      base: 'main',
      help: false,
    });
    expect(parseGateArgs(['--base=HEAD~1', '-h'])).toEqual({
      mode: 'minimal',
      base: 'HEAD~1',
      help: true,
    });
  });
});

describe('frame registry parsing and changed-frame detection', () => {
  it('parses synthetic registry text and matches changed mockup HTML or feature folders', () => {
    const sample = `
      export const FRAME_SCENARIOS = [
        {
          id: 'desk-01-sketch-main',
          aliases: ['desk-01'],
          htmlRelPath: 'desktop/mockups/desk-01-sketch-main.html',
          is3d: false,
        },
        {
          id: 'bridge-02-pick-nodes',
          aliases: ['bridge-02'],
          htmlRelPath: 'bridge-tool/mockups/bridge-02-pick-nodes.html',
          is3d: true,
        },
      ];
    `;
    const entries = parseFrameRegistry(sample);
    expect(entries).toEqual([
      { id: 'desk-01-sketch-main', htmlRelPath: 'desktop/mockups/desk-01-sketch-main.html' },
      { id: 'bridge-02-pick-nodes', htmlRelPath: 'bridge-tool/mockups/bridge-02-pick-nodes.html' },
    ]);

    expect(
      findChangedFrames(
        ['design/desktop/mockups/desk-01-sketch-main.html', 'design/README.md'],
        entries,
      ),
    ).toEqual(['desk-01-sketch-main']);
    expect(findChangedFrames(['design/bridge-tool/README.md'], entries)).toEqual([
      'bridge-02-pick-nodes',
    ]);
    expect(findChangedFrames(['ARCHITECTURE.md', 'app/tools/gate.ts'], entries)).toEqual([]);
  });

  it('parses the live frame-check registry file', () => {
    const source = readFileSync(path.resolve('e2e/frame-check/registry.ts'), 'utf8');
    const entries = parseFrameRegistry(source);
    const ids = entries.map((e) => e.id);
    expect(ids).toContain('desk-01-sketch-main');
    expect(ids).toContain('bridge-02-pick-nodes');
  });
});

describe('fallbackVitestTargets', () => {
  it('maps feature packages, core packages, and non-markdown tools', () => {
    expect(
      fallbackVitestTargets([
        'app/packages/features/bridge-tool/src/bridgeFrame.ts',
        'app/packages/core/src/store/store.ts',
        'app/tools/gate.ts',
        'app/tools/README.md',
        'README.md',
      ]),
    ).toEqual(['packages/core', 'packages/features/bridge-tool', 'tools']);
  });
});

describe('buildGatePlan', () => {
  const frameEntries = [
    { id: 'desk-01-sketch-main', htmlRelPath: 'desktop/mockups/desk-01-sketch-main.html' },
  ];

  it('builds minimal mode with fallback vitest targets and skips frame-check when no frames changed', () => {
    const plan = buildGatePlan({
      mode: 'minimal',
      base: 'origin/main',
      changedFiles: ['app/tools/gate.ts'],
      frameEntries,
      hasTestChangedTool: false,
    });

    expect(plan.map((s) => s.name)).toEqual([
      'typecheck',
      'lint',
      'build',
      'privacy-scan',
      'frame-check',
      'smoke',
      'changed-tests',
    ]);
    expect(plan[4]).toEqual({ name: 'frame-check', skipReason: 'no changed frames' });
    expect(plan[5]?.command?.display).toBe(
      'npx playwright test e2e/journeys/app-shell.spec.ts --project=desktop-mouse',
    );
    expect(plan[6]?.command?.display).toBe('npm test -- tools');
  });

  it('builds minimal mode with changed frames and test-changed.ts when present', () => {
    const plan = buildGatePlan({
      mode: 'minimal',
      base: 'main',
      changedFiles: ['design/desktop/mockups/desk-01-sketch-main.html'],
      frameEntries,
      hasTestChangedTool: true,
    });

    expect(plan[4]?.command?.display).toBe('npm run frame-check -- desk-01-sketch-main');
    expect(plan[6]?.command?.display).toBe('node tools/test-changed.ts --base main --skip-frames');
  });

  it('builds full mode with all full-gate steps', () => {
    const plan = buildGatePlan({
      mode: 'full',
      base: 'origin/main',
      changedFiles: [],
      frameEntries,
      hasTestChangedTool: true,
    });

    expect(plan.map((s) => s.name)).toEqual([
      'typecheck',
      'lint',
      'format:check',
      'unit',
      'build',
      'privacy-scan',
      'license-check',
      'audit',
      'frame-check',
      'e2e:phase1',
    ]);
    expect(plan[8]?.command?.display).toBe('npm run frame-check -- --all');
    expect(plan[9]?.command?.display).toBe('npm run test:e2e:phase1');
  });
});

describe('executeGatePlan and formatSummaryTable', () => {
  it('stops at the first failure, marks later steps SKIP, and formats one summary table', () => {
    const plan = buildGatePlan({
      mode: 'minimal',
      base: 'origin/main',
      changedFiles: ['app/tools/gate.ts'],
      frameEntries: [],
      hasTestChangedTool: false,
    });

    let tick = 0;
    const now = (): number => {
      tick += 1200;
      return tick;
    };

    const result = executeGatePlan(plan, (cmd) => (cmd.display === 'npm run lint' ? 2 : 0), now);

    expect(result.passed).toBe(false);
    expect(result.steps.map((s) => `${s.name}:${s.status}:${s.note}`)).toEqual([
      'typecheck:PASS:npm run typecheck',
      'lint:FAIL:exit 2',
      'build:SKIP:stopped after failure',
      'privacy-scan:SKIP:stopped after failure',
      'frame-check:SKIP:stopped after failure',
      'smoke:SKIP:stopped after failure',
      'changed-tests:SKIP:stopped after failure',
    ]);

    const table = formatSummaryTable(result, 'minimal');
    expect(table).toContain('Gate summary (minimal)');
    expect(table).toContain('1.2s');
    expect(table).toContain('TOTAL');
    expect(table).toContain('FAIL');
  });
});
