import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  mapFeatureToE2eSpecs,
  parseFrameRegistry,
  parseTestChangedArgs,
  planChangedTests,
} from './test-changed';

const AVAILABLE_SPECS = [
  '3d-view-constrain.spec.ts',
  'app-shell.spec.ts',
  'bridge-tool.spec.ts',
  'cam-finishing.spec.ts',
  'cam-roughing-sim.spec.ts',
  'dimensions-dimension.spec.ts',
  'errors-diagnostics.spec.ts',
  'extrude-cut-direction.spec.ts',
  'fillet-chamfer.spec.ts',
  'frame-check.spec.ts',
  'ghost-profile-extrude.spec.ts',
  'ghost-profile-revolve.spec.ts',
  'move-gizmo-visible.spec.ts',
  'move.spec.ts',
  'offset-reference.spec.ts',
  'pattern.spec.ts',
  'revolve.spec.ts',
  'rewrite-spb3.spec.ts',
  'sketch-line.spec.ts',
  'sketch-rect.spec.ts',
  'sketch-to-solid.spec.ts',
  'solid-tools-b3b.spec.ts',
  'spline.spec.ts',
  'split.spec.ts',
  'step3-3d-view.spec.ts',
  'step4-extrude.spec.ts',
  'svg-wider-export.spec.ts',
  'svg-wider-import.spec.ts',
  'view-cube-parity.spec.ts',
];

const FRAME_ENTRIES = [
  { id: 'desk-01-sketch-main', htmlRelPath: 'desktop/mockups/desk-01-sketch-main.html' },
  { id: 'bridge-02-pick-nodes', htmlRelPath: 'bridge-tool/mockups/bridge-02-pick-nodes.html' },
  {
    id: 'bridge-03-preview-panel',
    htmlRelPath: 'bridge-tool/mockups/bridge-03-preview-panel.html',
  },
];

describe('parseTestChangedArgs', () => {
  it('parses defaults, positional base, --base, --dry-run, --skip-frames, and --help', () => {
    expect(parseTestChangedArgs([])).toEqual({
      base: 'origin/main',
      dryRun: false,
      skipFrames: false,
      help: false,
    });
    expect(parseTestChangedArgs(['--', 'main', '--dry-run', '--skip-frames'])).toEqual({
      base: 'main',
      dryRun: true,
      skipFrames: true,
      help: false,
    });
    expect(parseTestChangedArgs(['--base', 'HEAD~2', '-h'])).toEqual({
      base: 'HEAD~2',
      dryRun: false,
      skipFrames: false,
      help: true,
    });
  });
});

describe('mapFeatureToE2eSpecs', () => {
  it('maps feature folders and sketch subtools to matching e2e specs', () => {
    expect(mapFeatureToE2eSpecs('bridge-tool', 'src/bridgeFrame.ts', AVAILABLE_SPECS)).toEqual([
      'e2e/journeys/bridge-tool.spec.ts',
    ]);
    expect(mapFeatureToE2eSpecs('sketch', 'src/spline/tool.ts', AVAILABLE_SPECS)).toEqual([
      'e2e/journeys/spline.spec.ts',
    ]);
    expect(mapFeatureToE2eSpecs('sketch', 'src/offset/tool.ts', AVAILABLE_SPECS)).toEqual([
      'e2e/journeys/offset-reference.spec.ts',
    ]);
  });
});

describe('planChangedTests', () => {
  it('maps feature folders to vitest package, e2e spec, and frames', () => {
    const plan = planChangedTests({
      changedFiles: ['app/packages/features/bridge-tool/src/bridgeFrame.ts'],
      availableSpecs: AVAILABLE_SPECS,
      existingToolTests: ['gate.test.ts', 'test-changed.test.ts'],
      frameEntries: FRAME_ENTRIES,
    });

    expect(plan.vitestTargets).toEqual(['packages/features/bridge-tool']);
    expect(plan.e2eSpecs).toEqual(['e2e/journeys/bridge-tool.spec.ts']);
    expect(plan.frames).toEqual(['bridge-02-pick-nodes', 'bridge-03-preview-panel']);
    expect(plan.fallbackPhase1).toBe(false);
    expect(plan.commands.map((c) => c.display)).toEqual([
      'npm test -- packages/features/bridge-tool',
      'npx playwright test e2e/journeys/bridge-tool.spec.ts --project=desktop-mouse',
      'npm run frame-check -- bridge-02-pick-nodes bridge-03-preview-panel',
    ]);
  });

  it('maps core/shared packages without triggering phase1 fallback', () => {
    const plan = planChangedTests({
      changedFiles: ['app/packages/core/src/document/types.ts'],
      availableSpecs: AVAILABLE_SPECS,
      existingToolTests: ['gate.test.ts'],
      frameEntries: FRAME_ENTRIES,
    });

    expect(plan.vitestTargets).toEqual(['packages/core']);
    expect(plan.e2eSpecs).toEqual([]);
    expect(plan.fallbackPhase1).toBe(false);
    expect(plan.commands.map((c) => c.display)).toEqual(['npm test -- packages/core']);
  });

  it('maps design mockups to frame-check only and respects --skip-frames', () => {
    const withFrames = planChangedTests({
      changedFiles: ['design/desktop/mockups/desk-01-sketch-main.html'],
      availableSpecs: AVAILABLE_SPECS,
      existingToolTests: [],
      frameEntries: FRAME_ENTRIES,
    });
    expect(withFrames.commands.map((c) => c.display)).toEqual([
      'npm run frame-check -- desk-01-sketch-main',
    ]);

    const skipped = planChangedTests({
      changedFiles: ['design/desktop/mockups/desk-01-sketch-main.html'],
      availableSpecs: AVAILABLE_SPECS,
      existingToolTests: [],
      frameEntries: FRAME_ENTRIES,
      skipFrames: true,
    });
    expect(skipped.commands).toEqual([]);
  });

  it('maps app/tools files to matching tool tests and falls back on unmapped app files', () => {
    const toolPlan = planChangedTests({
      changedFiles: ['app/tools/gate.ts'],
      availableSpecs: AVAILABLE_SPECS,
      existingToolTests: ['gate.test.ts', 'test-changed.test.ts'],
      frameEntries: FRAME_ENTRIES,
    });
    expect(toolPlan.commands.map((c) => c.display)).toEqual(['npm test -- tools/gate.test.ts']);

    const fallbackPlan = planChangedTests({
      changedFiles: ['app/vite.config.ts'],
      availableSpecs: AVAILABLE_SPECS,
      existingToolTests: ['gate.test.ts'],
      frameEntries: FRAME_ENTRIES,
    });
    expect(fallbackPlan.fallbackPhase1).toBe(true);
    expect(fallbackPlan.unmappedAppFiles).toEqual(['app/vite.config.ts']);
    expect(fallbackPlan.commands.map((c) => c.display)).toEqual(['npm run test:e2e:phase1']);
  });

  it('ignores docs-only changes and maps direct e2e spec edits', () => {
    const docsPlan = planChangedTests({
      changedFiles: ['AGENTS.md', 'app/tools/README.md'],
      availableSpecs: AVAILABLE_SPECS,
      existingToolTests: [],
      frameEntries: FRAME_ENTRIES,
    });
    expect(docsPlan.commands).toEqual([]);
    expect(docsPlan.fallbackPhase1).toBe(false);

    const specPlan = planChangedTests({
      changedFiles: ['app/e2e/journeys/move.spec.ts'],
      availableSpecs: AVAILABLE_SPECS,
      existingToolTests: [],
      frameEntries: FRAME_ENTRIES,
    });
    expect(specPlan.commands.map((c) => c.display)).toEqual([
      'npx playwright test e2e/journeys/move.spec.ts --project=desktop-mouse',
    ]);
  });

  it('parses the live frame-check registry file', () => {
    const source = readFileSync(path.resolve('e2e/frame-check/registry.ts'), 'utf8');
    const entries = parseFrameRegistry(source);
    expect(entries.map((e) => e.id)).toContain('desk-01-sketch-main');
  });
});
