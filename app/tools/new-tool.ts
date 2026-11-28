import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type ToolMode = 'sketch' | '3d-view' | 'model' | 'assembly';
export type ToolRailGroup = 'left-upper' | 'left-lower' | 'right-upper' | 'right-lower' | 'hidden';

export type NewToolOptions = {
  readonly feature: string;
  readonly name: string;
  readonly mode?: ToolMode | undefined;
  readonly railGroup?: ToolRailGroup | undefined;
  readonly appDir?: string | undefined;
  readonly designDir?: string | undefined;
  readonly force?: boolean | undefined;
  readonly skipDesignCheck?: boolean | undefined;
};

export type GeneratedToolFile = {
  readonly path: string;
  readonly relativePath: string;
  readonly content: string;
};

export type NewToolResult = {
  readonly toolId: string;
  readonly toolDir: string;
  readonly files: readonly GeneratedToolFile[];
};

const FEATURE_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TOOL_NAME_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const VALID_MODES: readonly ToolMode[] = ['sketch', '3d-view', 'model', 'assembly'];
const VALID_RAIL_GROUPS: readonly ToolRailGroup[] = [
  'left-upper',
  'left-lower',
  'right-upper',
  'right-lower',
  'hidden',
];

function toPascalCase(kebab: string): string {
  return kebab
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function toUpperSnakeCase(kebab: string): string {
  return kebab.replace(/-/g, '_').toUpperCase();
}

function toTitleLabel(kebab: string): string {
  return kebab
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/** Validates a kebab-case feature folder name (matching `design/<feature>`). */
export function validateFeatureName(feature: string): void {
  if (!FEATURE_NAME_RE.test(feature)) {
    throw new Error(
      `Invalid feature name "${feature}". Use lowercase kebab-case (e.g., "sketch" or "close-gap").`,
    );
  }
}

/** Validates a kebab-case tool folder name (starts with a lowercase letter). */
export function validateToolName(name: string): void {
  if (!TOOL_NAME_RE.test(name)) {
    throw new Error(
      `Invalid tool name "${name}". Use lowercase kebab-case starting with a letter (e.g., "my-tool").`,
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

/** Parses CLI arguments for `new-tool`. */
export function parseNewToolArgs(
  argv: readonly string[],
): NewToolOptions | { readonly help: true } {
  let feature = '';
  let name = '';
  let mode: ToolMode | undefined;
  let railGroup: ToolRailGroup | undefined;
  let force = false;
  let skipDesignCheck = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      return { help: true };
    }
    if (arg === '--feature') {
      feature = readFlagValue(argv, i, '--feature');
      i += 1;
    } else if (arg === '--name') {
      name = readFlagValue(argv, i, '--name');
      i += 1;
    } else if (arg === '--mode') {
      const raw = readFlagValue(argv, i, '--mode') as ToolMode;
      if (!VALID_MODES.includes(raw)) {
        throw new Error(`Invalid --mode "${raw}". Expected one of: ${VALID_MODES.join(', ')}.`);
      }
      mode = raw;
      i += 1;
    } else if (arg === '--rail-group') {
      const raw = readFlagValue(argv, i, '--rail-group') as ToolRailGroup;
      if (!VALID_RAIL_GROUPS.includes(raw)) {
        throw new Error(
          `Invalid --rail-group "${raw}". Expected one of: ${VALID_RAIL_GROUPS.join(', ')}.`,
        );
      }
      railGroup = raw;
      i += 1;
    } else if (arg === '--force') {
      force = true;
    } else if (arg === '--skip-design-check') {
      skipDesignCheck = true;
    } else {
      throw new Error(`Unknown argument "${arg}". Run with --help for usage.`);
    }
  }

  if (!feature || !name) {
    throw new Error('Both --feature and --name are required. Run with --help for usage.');
  }
  return { feature, name, mode, railGroup, force, skipDesignCheck };
}

function buildParamsSource(name: string): string {
  const pascal = toPascalCase(name);
  const upper = toUpperSnakeCase(name);
  return `import type { ParamSchema } from '@3da/core';

export const ${upper}_PARAMS: ParamSchema = [];

export type ${pascal}Params = Record<string, never>;

export function createDefault${pascal}Params(): ${pascal}Params {
  return {};
}
`;
}

function buildStateSource(name: string): string {
  const pascal = toPascalCase(name);
  return `import type { Vec2Mm } from '@3da/core';

export type ${pascal}SessionState = {
  readonly points: readonly Vec2Mm[];
};

export function createInitial${pascal}State(): ${pascal}SessionState {
  return { points: [] };
}

export function record${pascal}Point(
  state: ${pascal}SessionState,
  pointMm: Vec2Mm,
): ${pascal}SessionState {
  return { points: [...state.points, pointMm] };
}

export function hasPending${pascal}Work(state: ${pascal}SessionState): boolean {
  return state.points.length > 0;
}
`;
}

function buildToolSource(
  feature: string,
  name: string,
  mode: ToolMode,
  railGroup: ToolRailGroup,
): string {
  const pascal = toPascalCase(name);
  const upper = toUpperSnakeCase(name);
  const label = toTitleLabel(name);
  const toolId = `${feature}.${name}`;

  return `import {
  addSketchEntityCommand,
  createSessionUndoStack,
  type Command,
  type Point2D,
  type PreviewGeometry,
  type Tool,
  type ToolContext,
  type ToolEvent,
  type ToolSession,
  type Vec2Mm,
} from '@3da/core';
import { ${upper}_PARAMS } from './params';
import {
  createInitial${pascal}State,
  hasPending${pascal}Work,
  type ${pascal}SessionState,
} from './state';

export const ${upper}_TOOL_ID = '${toolId}';

function projectAndSnap(ctx: ToolContext, point: Point2D): Vec2Mm | null {
  const projected = ctx.projectToSketch(point);
  return projected ? ctx.snap(projected).positionMm : null;
}

function build${pascal}Preview(
  state: ${pascal}SessionState,
  hoverMm: Vec2Mm | null,
): PreviewGeometry | null {
  const points = state.points.map((positionMm, index) => ({
    id: \`${name}-\${String(index)}\`,
    positionMm,
    style: 'active' as const,
  }));
  if (hoverMm) {
    points.push({ id: '${name}-hover', positionMm: hoverMm, style: 'hover' as const });
  }
  return points.length > 0 ? { points, segments: [] } : null;
}

function create${pascal}Session(ctx: ToolContext): ToolSession {
  const initialState = createInitial${pascal}State();
  const sessionUndo = createSessionUndoStack<${pascal}SessionState>(initialState);
  let hoverMm: Vec2Mm | null = null;

  return {
    onInput: (event: ToolEvent) => {
      if (event.kind === 'hover') {
        hoverMm = projectAndSnap(ctx, event.position);
      } else if (event.kind === 'hoverEnd') {
        hoverMm = null;
      } else if (event.kind === 'tap' || event.kind === 'dragEnd') {
        hoverMm = null;
        const snapped = projectAndSnap(ctx, event.position);
        if (snapped) {
          sessionUndo.push('${label}', (draft) => {
            draft.points.push(snapped);
          });
        }
      }
    },
    preview: () => build${pascal}Preview(sessionUndo.getState(), hoverMm),
    apply: (): readonly Command[] => {
      const sketchId = ctx.getDocument().activeSketchId;
      if (sketchId === null) {
        return [];
      }
      return sessionUndo.getState().points.map((pt) =>
        addSketchEntityCommand(sketchId, {
          id: ctx.nextId(),
          kind: 'point',
          xMm: pt.x,
          yMm: pt.y,
          construction: false,
        }),
      );
    },
    cancel: () => {
      hoverMm = null;
      sessionUndo.reset(createInitial${pascal}State());
    },
    canLeave: () => {
      if (hasPending${pascal}Work(sessionUndo.getState())) {
        return 'needs-apply-or-discard';
      }
      return 'ok';
    },
    undoHandler: sessionUndo.asHandler(),
  };
}

/** Creates the ${toolId} tool definition. */
export function create${pascal}Tool(): Tool {
  return {
    id: ${upper}_TOOL_ID,
    label: '${label}',
    modes: ['${mode}'],
    rail: { group: '${railGroup}', icon: '${name}', order: 100 },
    params: ${upper}_PARAMS,
    start: (ctx) => create${pascal}Session(ctx),
  };
}
`;
}

function buildStateTestSource(feature: string, name: string): string {
  const pascal = toPascalCase(name);
  const upper = toUpperSnakeCase(name);
  const toolId = `${feature}.${name}`;

  return `import {
  addNodeCommand,
  createDocument,
  createDocumentStore,
  createToolManager,
  createToolRegistry,
  getSketchNode,
  setActiveSketchCommand,
  type InputModifiers,
  type SketchNode,
} from '@3da/core';
import { createFakeKernel } from '@3da/kernel';
import { createFakeSolver, createToolSolverFacade } from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { create${pascal}Tool, ${upper}_TOOL_ID } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

describe('${toolId} state machine', () => {
  it('supports preview, canLeave, Cancel, and single-transaction Apply with FakeKernel/FakeSolver', async () => {
    let seq = 0;
    const nextId = () => {
      seq += 1;
      return \`id-\${String(seq)}\`;
    };
    const doc = createDocument({ idGenerator: nextId });
    const store = createDocumentStore(doc);
    const planeId = Object.keys(doc.nodes).find((id) => doc.nodes[id]?.kind === 'plane') ?? '';
    const sketch: SketchNode = {
      id: 'sketch-1',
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
    store.dispatchBatch('Init', [addNodeCommand(sketch), setActiveSketchCommand('sketch-1')]);

    const kernel = createFakeKernel();
    const solver = createFakeSolver();
    const manager = createToolManager({
      store,
      registry: createToolRegistry([create${pascal}Tool()]),
      nextId,
      solver: createToolSolverFacade(solver, () => store.getDocument()),
    });

    expect(manager.activate(${upper}_TOOL_ID)).toEqual({
      status: 'activated',
      toolId: ${upper}_TOOL_ID,
    });
    expect(manager.getSnapshot().canLeave).toBe('ok');

    manager.handleInput({
      kind: 'tap',
      position: { x: 10, y: 20 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');
    expect(manager.getSnapshot().preview?.points).toHaveLength(1);

    manager.cancel();
    expect(manager.getSnapshot().canLeave).toBe('ok');
    const afterCancelCount = Object.keys(
      getSketchNode(store.getDocument(), 'sketch-1')?.entities ?? {},
    ).length;
    expect(afterCancelCount).toBe(0);

    manager.handleInput({
      kind: 'tap',
      position: { x: 10, y: 20 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(manager.apply()).toBe(true);
    const afterApplyCount = Object.keys(
      getSketchNode(store.getDocument(), 'sketch-1')?.entities ?? {},
    ).length;
    expect(afterApplyCount).toBe(1);

    const rebuilt = await kernel.rebuild({ features: [], profiles: {} });
    expect(rebuilt.status).toBe('ok');
    kernel.dispose();
  });
});
`;
}

function buildGoldenTestSource(feature: string, name: string): string {
  const pascal = toPascalCase(name);
  const upper = toUpperSnakeCase(name);
  const toolId = `${feature}.${name}`;

  return `import {
  addNodeCommand,
  createDocument,
  createDocumentStore,
  createToolManager,
  createToolRegistry,
  setActiveSketchCommand,
  type InputModifiers,
  type SketchNode,
} from '@3da/core';
import { describe, expect, it } from 'vitest';
import { create${pascal}Tool, ${upper}_TOOL_ID } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

describe('${toolId} document golden stub', () => {
  it('commits a deterministic document state and reverses cleanly on undo/redo', () => {
    let seq = 0;
    const nextId = () => {
      seq += 1;
      return \`golden-\${String(seq)}\`;
    };
    const doc = createDocument({ idGenerator: nextId });
    const store = createDocumentStore(doc);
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
    store.dispatchBatch('Init', [addNodeCommand(sketch), setActiveSketchCommand('golden-sketch')]);
    const baselineJson = JSON.stringify(store.getDocument());

    const manager = createToolManager({
      store,
      registry: createToolRegistry([create${pascal}Tool()]),
      nextId,
    });
    manager.activate(${upper}_TOOL_ID);
    manager.handleInput({
      kind: 'tap',
      position: { x: 25, y: 50 },
      modifiers: NO_MODS,
      timestampMs: 10,
    });
    expect(manager.apply()).toBe(true);
    const committedJson = JSON.stringify(store.getDocument());
    expect(committedJson).not.toBe(baselineJson);

    expect(manager.stepBack()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(baselineJson);

    expect(manager.stepForward()).toBe('document');
    expect(JSON.stringify(store.getDocument())).toBe(committedJson);
  });
});
`;
}

function buildReadmeSource(feature: string, name: string): string {
  const toolId = `${feature}.${name}`;
  return `# ${toolId}

Generated tool skeleton for \`design/${feature}/\`.

- \`params.ts\` — \`ParamSchema\` definition for the popup and number pad.
- \`state.ts\` — session scratch state helpers.
- \`tool.ts\` — \`Tool\` / \`ToolSession\` implementation.
- \`${name}.test.ts\` — state-machine unit test using \`FakeKernel\` and \`FakeSolver\`.
- \`${name}.golden.test.ts\` — document golden and undo/redo test stub.
- \`e2e/journeys/${feature}-${name}.spec.ts\` — Playwright input-parity journey stub.

Remember to register the tool in \`packages/app/src/manifest\` when implementing it.
`;
}

function buildJourneySpecSource(feature: string, name: string): string {
  const toolId = `${feature}.${name}`;
  return `import { expect, test } from '@playwright/test';
import { createHarnessClient, createInputDriver } from '../drivers';

test.describe('${toolId} input parity journey', () => {
  test.fixme('matches document across mouse, touch, and pen', async ({ page }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.activateTool('${toolId}');
      await driver.tap({ dx: 40, dy: -40 });
      await harness.applyTool();
      const doc = await harness.readDocument();
      expect(doc.activeSketchId).not.toBeNull();
    } finally {
      await driver.dispose();
    }
  });
});
`;
}

/** Generates a feature tool skeleton and its test-triple stubs. */
export function generateNewTool(options: NewToolOptions): NewToolResult {
  validateFeatureName(options.feature);
  validateToolName(options.name);

  const toolsDir = path.dirname(fileURLToPath(import.meta.url));
  const appDir = path.resolve(options.appDir ?? path.resolve(toolsDir, '..'));
  const designDir = path.resolve(options.designDir ?? path.resolve(appDir, '..', 'design'));
  const featureDesignDir = path.join(designDir, options.feature);

  if (!options.skipDesignCheck && !fs.existsSync(featureDesignDir)) {
    throw new Error(
      `Design folder "design/${options.feature}" does not exist. Create and approve design/${options.feature}/ before adding feature code.`,
    );
  }

  const mode = options.mode ?? 'sketch';
  const railGroup = options.railGroup ?? 'right-upper';
  const toolRelDir = path.join('packages', 'features', options.feature, 'src', options.name);
  const toolDir = path.join(appDir, toolRelDir);
  const journeyRelPath = path.join('e2e', 'journeys', `${options.feature}-${options.name}.spec.ts`);

  const specs: readonly { readonly relativePath: string; readonly content: string }[] = [
    { relativePath: path.join(toolRelDir, 'params.ts'), content: buildParamsSource(options.name) },
    { relativePath: path.join(toolRelDir, 'state.ts'), content: buildStateSource(options.name) },
    {
      relativePath: path.join(toolRelDir, 'tool.ts'),
      content: buildToolSource(options.feature, options.name, mode, railGroup),
    },
    {
      relativePath: path.join(toolRelDir, `${options.name}.test.ts`),
      content: buildStateTestSource(options.feature, options.name),
    },
    {
      relativePath: path.join(toolRelDir, `${options.name}.golden.test.ts`),
      content: buildGoldenTestSource(options.feature, options.name),
    },
    {
      relativePath: path.join(toolRelDir, 'README.md'),
      content: buildReadmeSource(options.feature, options.name),
    },
    {
      relativePath: journeyRelPath,
      content: buildJourneySpecSource(options.feature, options.name),
    },
  ];

  if (!options.force) {
    for (const spec of specs) {
      const target = path.join(appDir, spec.relativePath);
      if (fs.existsSync(target)) {
        throw new Error(
          `Refusing to overwrite existing file "${spec.relativePath}". Pass --force to overwrite.`,
        );
      }
    }
  }

  const files: GeneratedToolFile[] = specs.map((spec) => {
    const absPath = path.join(appDir, spec.relativePath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, spec.content, 'utf8');
    return { path: absPath, relativePath: spec.relativePath, content: spec.content };
  });

  return {
    toolId: `${options.feature}.${options.name}`,
    toolDir,
    files,
  };
}

function printUsage(): void {
  console.log(
    [
      'Usage: npm run new-tool -- --feature <feature> --name <tool-name> [options]',
      '',
      'Options:',
      '  --feature <name>      Existing design feature folder (kebab-case)',
      '  --name <name>         New tool folder name (kebab-case)',
      '  --mode <mode>         sketch | 3d-view | model | assembly (default: sketch)',
      '  --rail-group <group>  left-upper | left-lower | right-upper | right-lower | hidden',
      '  --force               Overwrite existing generated files',
      '  --skip-design-check   Skip checking design/<feature> existence',
      '  --help, -h            Show this help message',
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
    const parsed = parseNewToolArgs(process.argv.slice(2));
    if ('help' in parsed) {
      printUsage();
    } else {
      const result = generateNewTool(parsed);
      console.log(`Generated ${result.toolId}:`);
      for (const file of result.files) {
        console.log(`  - ${file.relativePath}`);
      }
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
}
