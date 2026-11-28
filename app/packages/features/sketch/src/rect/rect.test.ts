import {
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
import {
  DEFAULT_SNAP_SETTINGS,
  createFakeSolver,
  createToolSolverFacade,
  detectSketchProfiles,
  snapPoint,
} from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { RECT_TOOL_ID, createRectTool } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

function setupManager() {
  let seq = 0;
  const nextId = () => {
    seq += 1;
    return `id-${String(seq)}`;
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
    registry: createToolRegistry([createRectTool()]),
    nextId,
    projectToSketch: (pt) => ({ x: pt.x, y: pt.y }),
    snap: (pt, options) =>
      snapPoint({
        pointMm: pt,
        sketch: getSketchNode(store.getDocument(), 'sketch-1') ?? null,
        settings: DEFAULT_SNAP_SETTINGS,
        viewScalePxPerMm: 4,
        options,
      }),
    solver: createToolSolverFacade(solver, () => store.getDocument()),
  });
  return { store, manager, kernel };
}

describe('sketch.rect state machine', () => {
  it('draws 2-point corner rectangle with typed W/H locks, 4 shared corners, and Profile 1 closed', async () => {
    const { store, manager, kernel } = setupManager();
    manager.activate(RECT_TOOL_ID);
    expect(manager.getSnapshot().canLeave).toBe('ok');

    // Drag from (0, 0) toward (42, 29), then type W=60, H=40, then release
    manager.handleInput({
      kind: 'dragStart',
      position: { x: 0, y: 0 },
      start: { x: 0, y: 0 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    manager.handleInput({
      kind: 'dragMove',
      position: { x: 42, y: 29 },
      start: { x: 0, y: 0 },
      delta: { x: 42, y: 29 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(manager.getSnapshot().preview?.segments).toHaveLength(4);

    manager.setParam('width', 60);
    manager.setParam('height', 40);
    expect(manager.getSnapshot().paramValues).toMatchObject({
      width: { value: 60, locked: true },
      height: { value: 40, locked: true },
    });

    manager.handleInput({
      kind: 'dragEnd',
      position: { x: 42, y: 29 },
      start: { x: 0, y: 0 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');
    expect(
      Object.keys(getSketchNode(store.getDocument(), 'sketch-1')?.entities ?? {}),
    ).toHaveLength(0);

    // Apply commits 4 shared corner nodes + 4 lines + 2 locked dims (60 & 40)
    expect(manager.apply()).toBe(true);
    expect(manager.getActiveTool()?.id).toBe(RECT_TOOL_ID);
    expect(manager.getSnapshot().canLeave).toBe('ok');

    const sketch = getSketchNode(store.getDocument(), 'sketch-1');
    if (!sketch) {
      throw new Error('Missing sketch');
    }
    const points = Object.values(sketch.entities).filter((e) => e.kind === 'point');
    const lines = Object.values(sketch.entities).filter((e) => e.kind === 'line');
    const dims = Object.values(sketch.dimensions);
    expect(points).toHaveLength(4);
    expect(lines).toHaveLength(4);
    expect(dims).toHaveLength(2);
    expect(dims.map((d) => [d.kind, d.value, d.locked])).toEqual([
      ['length', 60, true],
      ['length', 40, true],
    ]);

    const analysis = detectSketchProfiles(sketch);
    expect(analysis.profiles).toHaveLength(1);
    expect(analysis.profiles[0]?.label).toBe('Profile 1 · closed');
    expect(analysis.profiles[0]?.areaMm2).toBe(2400);

    // Cancel check
    manager.handleInput({
      kind: 'tap',
      position: { x: 10, y: 10 },
      modifiers: NO_MODS,
      timestampMs: 4,
    });
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');
    manager.cancel();
    expect(manager.getSnapshot().canLeave).toBe('ok');

    const rebuilt = await kernel.rebuild({ features: [], profiles: {} });
    expect(rebuilt.status).toBe('ok');
    kernel.dispose();
  });
});
