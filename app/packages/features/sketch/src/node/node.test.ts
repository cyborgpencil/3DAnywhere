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
  snapPoint,
} from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { NODE_TOOL_ID, createNodeTool } from './tool';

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
    registry: createToolRegistry([createNodeTool()]),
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

describe('sketch.node state machine', () => {
  it('drags with grid snap, locks typed Y as origin dimension, supports undo/cancel/apply, and stays active', async () => {
    const { store, manager, kernel } = setupManager();
    expect(manager.activate(NODE_TOOL_ID)).toEqual({ status: 'activated', toolId: NODE_TOOL_ID });
    expect(manager.getSnapshot().canLeave).toBe('ok');

    // Drag to (25.4, 79.6) -> snaps to grid (25, 80)
    manager.handleInput({
      kind: 'dragStart',
      position: { x: 25.4, y: 79.6 },
      start: { x: 25.4, y: 79.6 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    expect(manager.getSnapshot().preview?.snap).toMatchObject({
      kind: 'grid',
      label: 'Snap · grid 5 mm',
      positionMm: { x: 25, y: 80 },
    });
    manager.handleInput({
      kind: 'dragEnd',
      position: { x: 25.4, y: 79.6 },
      start: { x: 25.4, y: 79.6 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');

    // Type Y = 85 -> moves Y to 85 and locks Y only
    manager.setParam('y', 85);
    expect(manager.getSnapshot().paramValues).toMatchObject({
      x: { value: 25, locked: false },
      y: { value: 85, locked: true },
    });

    // Session undo steps back typed Y, redo restores it
    expect(manager.stepBack()).toBe('session');
    expect(manager.getSnapshot().paramValues['y']).toEqual({ value: 80, locked: false });
    expect(manager.stepForward()).toBe('session');
    expect(manager.getSnapshot().paramValues['y']).toEqual({ value: 85, locked: true });

    // Apply commits node + locked Y dimension and keeps tool active
    expect(manager.apply()).toBe(true);
    expect(manager.getActiveTool()?.id).toBe(NODE_TOOL_ID);
    expect(manager.getSnapshot().canLeave).toBe('ok');

    const sketch = getSketchNode(store.getDocument(), 'sketch-1');
    const points = Object.values(sketch?.entities ?? {});
    const dims = Object.values(sketch?.dimensions ?? {});
    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({ kind: 'point', xMm: 25, yMm: 85, construction: false });
    expect(dims).toHaveLength(1);
    expect(dims[0]).toMatchObject({
      kind: 'distance-y',
      value: 85,
      locked: true,
      reference: false,
    });

    // Cancel discards unapplied node
    manager.handleInput({
      kind: 'tap',
      position: { x: 10, y: 10 },
      modifiers: NO_MODS,
      timestampMs: 5,
    });
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');
    manager.cancel();
    expect(manager.getSnapshot().canLeave).toBe('ok');
    expect(
      Object.keys(getSketchNode(store.getDocument(), 'sketch-1')?.entities ?? {}),
    ).toHaveLength(1);

    const rebuilt = await kernel.rebuild({ features: [], profiles: {} });
    expect(rebuilt.status).toBe('ok');
    kernel.dispose();
  });
});
