import {
  addNodeCommand,
  addSketchEntityCommand,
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
import { CIRCLE_TOOL_ID, createCircleTool } from './tool';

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
    registry: createToolRegistry([createCircleTool()]),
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

describe('sketch.circle state machine', () => {
  it('snaps center onto existing Node 1, locks typed diameter, and detects closed circle profile', async () => {
    const { store, manager, kernel } = setupManager();
    store.dispatch(
      addSketchEntityCommand('sketch-1', {
        id: 'node-1',
        kind: 'point',
        xMm: 25,
        yMm: 85,
        construction: false,
      }),
    );

    manager.activate(CIRCLE_TOOL_ID);
    expect(manager.getSnapshot().canLeave).toBe('ok');

    // Drag center near Node 1 (25.3, 84.8) -> snaps to node-1
    manager.handleInput({
      kind: 'dragStart',
      position: { x: 25.3, y: 84.8 },
      start: { x: 25.3, y: 84.8 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    expect(manager.getSnapshot().preview?.snap).toMatchObject({
      kind: 'point',
      targetId: 'node-1',
    });

    manager.handleInput({
      kind: 'dragMove',
      position: { x: 37, y: 92 },
      start: { x: 25.3, y: 84.8 },
      delta: { x: 11.7, y: 7.2 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(manager.getSnapshot().preview?.circles?.[0]?.centerMm).toEqual({ x: 25, y: 85 });

    // Type diameter = 30 -> locks diameter at 30
    manager.setParam('diameter', 30);
    manager.handleInput({
      kind: 'dragEnd',
      position: { x: 37, y: 92 },
      start: { x: 25.3, y: 84.8 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');
    expect(manager.getSnapshot().paramValues['diameter']).toEqual({ value: 30, locked: true });

    expect(manager.apply()).toBe(true);
    expect(manager.getActiveTool()?.id).toBe(CIRCLE_TOOL_ID);
    expect(manager.getSnapshot().canLeave).toBe('ok');

    const sketch = getSketchNode(store.getDocument(), 'sketch-1');
    if (!sketch) {
      throw new Error('Missing sketch');
    }
    // Center node-1 reused (still 1 point + 1 circle)
    expect(Object.values(sketch.entities).filter((e) => e.kind === 'point')).toHaveLength(1);
    const circles = Object.values(sketch.entities).filter((e) => e.kind === 'circle');
    expect(circles).toHaveLength(1);
    expect(circles[0]).toMatchObject({ centerPointId: 'node-1', diameterMm: 30 });
    expect(Object.values(sketch.dimensions)).toHaveLength(1);
    expect(Object.values(sketch.dimensions)[0]).toMatchObject({
      kind: 'diameter',
      value: 30,
      locked: true,
    });

    const analysis = detectSketchProfiles(sketch);
    expect(analysis.profiles).toHaveLength(1);
    expect(analysis.profiles[0]?.label).toBe('Profile 1 · closed');

    const rebuilt = await kernel.rebuild({ features: [], profiles: {} });
    expect(rebuilt.status).toBe('ok');
    kernel.dispose();
  });

  it('commits a 2-point circle from opposite rim points and a 3-point circumcircle', () => {
    const { store, manager, kernel } = setupManager();
    manager.activate(CIRCLE_TOOL_ID);
    manager.setParam('type', '2-point');
    manager.handleInput({
      kind: 'tap',
      position: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    manager.handleInput({
      kind: 'tap',
      position: { x: 40, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(manager.apply()).toBe(true);

    manager.setParam('type', '3-point');
    manager.handleInput({
      kind: 'tap',
      position: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    manager.handleInput({
      kind: 'tap',
      position: { x: 10, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 4,
    });
    // Collinear third point produces no valid circle
    manager.handleInput({
      kind: 'hover',
      position: { x: 20, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 5,
    });
    expect(manager.getSnapshot().preview?.circles).toBeUndefined();
    manager.handleInput({
      kind: 'tap',
      position: { x: 10, y: 10 },
      modifiers: NO_MODS,
      timestampMs: 6,
    });
    expect(manager.apply()).toBe(true);

    const sketch = getSketchNode(store.getDocument(), 'sketch-1');
    const circles = Object.values(sketch?.entities ?? {}).filter((e) => e.kind === 'circle');
    expect(circles).toHaveLength(2);
    expect(circles[0]?.kind === 'circle' ? circles[0].diameterMm : 0).toBeCloseTo(40, 2);
    expect(circles[1]?.kind === 'circle' ? circles[1].diameterMm : 0).toBeCloseTo(
      Math.SQRT2 * 10,
      2,
    );
    kernel.dispose();
  });
});
