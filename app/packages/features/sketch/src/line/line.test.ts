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
import { LINE_TOOL_ID, createLineTool } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

function tap(x: number, y: number, timestampMs = 1) {
  return { kind: 'tap' as const, position: { x, y }, modifiers: NO_MODS, timestampMs };
}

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
    registry: createToolRegistry([createLineTool()]),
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

describe('sketch.line state machine', () => {
  it('chains segments, locks typed length, closes loop onto first node with locked closing length, and keeps tool active', async () => {
    const { store, manager, kernel } = setupManager();
    manager.activate(LINE_TOOL_ID);
    expect(manager.getSnapshot().canLeave).toBe('ok');

    // Follow sketch.py sequence: (-55,105) -> (-15,105) -> (-15,75) [typed L=30] -> (-70,75) -> close to (-55,105)
    manager.handleInput(tap(-55, 105, 1));
    manager.handleInput(tap(-15, 105, 2));
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');

    manager.setParam('length', 30);
    // Tap downward near (-15, 70) -> constrained to exact length 30 at (-15, 75)
    manager.handleInput(tap(-15, 70, 3));
    expect(manager.getSnapshot().preview?.points[2]?.positionMm).toEqual({ x: -15, y: 75 });

    manager.handleInput(tap(-70, 75, 4));
    // Hover near first node -> Snap · first node
    manager.handleInput({
      kind: 'hover',
      position: { x: -54.5, y: 105.2 },
      modifiers: NO_MODS,
      timestampMs: 5,
    });
    expect(manager.getSnapshot().preview?.snap).toMatchObject({
      kind: 'point',
      label: 'Snap · first node',
      closesLoop: true,
    });

    // Tap first node -> loop closes in preview, does NOT auto-apply
    manager.handleInput(tap(-54.5, 105.2, 6));
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');
    expect(manager.getSnapshot().preview?.closedPolygonMm).toHaveLength(4);
    expect(
      Object.keys(getSketchNode(store.getDocument(), 'sketch-1')?.entities ?? {}),
    ).toHaveLength(0);

    // Session undo reopens closing segment, redo re-closes
    expect(manager.stepBack()).toBe('session');
    expect(manager.getSnapshot().preview?.closedPolygonMm).toBeUndefined();
    expect(manager.stepForward()).toBe('session');
    expect(manager.getSnapshot().preview?.closedPolygonMm).toHaveLength(4);

    // Apply commits 4 points, 4 lines, and 2 locked length dims (typed 30 + closing 33.541)
    expect(manager.apply()).toBe(true);
    expect(manager.getActiveTool()?.id).toBe(LINE_TOOL_ID);
    expect(manager.getSnapshot().canLeave).toBe('ok');

    const sketch = getSketchNode(store.getDocument(), 'sketch-1');
    if (!sketch) {
      throw new Error('Missing sketch');
    }
    const lines = Object.values(sketch.entities).filter((e) => e.kind === 'line');
    const points = Object.values(sketch.entities).filter((e) => e.kind === 'point');
    const dims = Object.values(sketch.dimensions);
    expect(points).toHaveLength(4);
    expect(lines).toHaveLength(4);
    expect(dims).toHaveLength(2);
    expect(dims.every((d) => d.locked && d.kind === 'length')).toBe(true);
    expect(dims.map((d) => d.value)).toEqual([30, 33.541]);

    const analysis = detectSketchProfiles(sketch);
    expect(analysis.profiles).toHaveLength(1);
    expect(analysis.profiles[0]?.label).toBe('Profile 1 · closed');

    const rebuilt = await kernel.rebuild({ features: [], profiles: {} });
    expect(rebuilt.status).toBe('ok');
    kernel.dispose();
  });

  it('closes an open shape via Option B (Line from open end to partner open end with locked closing length)', () => {
    const { store, manager } = setupManager();
    store.dispatchBatch('Seed open chain', [
      addSketchEntityCommand('sketch-1', {
        id: 'a',
        kind: 'point',
        xMm: -38,
        yMm: 93,
        construction: false,
      }),
      addSketchEntityCommand('sketch-1', {
        id: 'b',
        kind: 'point',
        xMm: 72,
        yMm: 93,
        construction: false,
      }),
      addSketchEntityCommand('sketch-1', {
        id: 'c',
        kind: 'point',
        xMm: 102,
        yMm: 53,
        construction: false,
      }),
      addSketchEntityCommand('sketch-1', {
        id: 'd',
        kind: 'point',
        xMm: -8,
        yMm: 53,
        construction: false,
      }),
      addSketchEntityCommand('sketch-1', {
        id: 'e',
        kind: 'point',
        xMm: -41,
        yMm: 66,
        construction: false,
      }),
      addSketchEntityCommand('sketch-1', {
        id: 'l1',
        kind: 'line',
        startPointId: 'a',
        endPointId: 'b',
        construction: false,
      }),
      addSketchEntityCommand('sketch-1', {
        id: 'l2',
        kind: 'line',
        startPointId: 'b',
        endPointId: 'c',
        construction: false,
      }),
      addSketchEntityCommand('sketch-1', {
        id: 'l3',
        kind: 'line',
        startPointId: 'c',
        endPointId: 'd',
        construction: false,
      }),
      addSketchEntityCommand('sketch-1', {
        id: 'l4',
        kind: 'line',
        startPointId: 'd',
        endPointId: 'e',
        construction: false,
      }),
    ]);

    manager.activate(LINE_TOOL_ID);
    // Tap open end 'e'
    manager.handleInput(tap(-41, 66, 10));
    // Hover partner open end 'a' -> snaps 'Snap · open end · closes'
    manager.handleInput({
      kind: 'hover',
      position: { x: -37.8, y: 92.9 },
      modifiers: NO_MODS,
      timestampMs: 11,
    });
    expect(manager.getSnapshot().preview?.snap).toMatchObject({
      kind: 'point',
      targetId: 'a',
      label: 'Snap · open end · closes',
      closesLoop: true,
    });

    // Tap 'a' -> closes shape in preview, waiting for Apply
    manager.handleInput(tap(-37.8, 92.9, 12));
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');
    expect(manager.apply()).toBe(true);

    const sketch = getSketchNode(store.getDocument(), 'sketch-1');
    if (!sketch) {
      throw new Error('Missing sketch');
    }
    // Reused existing open ends (still 5 points, now 5 lines)
    expect(Object.values(sketch.entities).filter((e) => e.kind === 'point')).toHaveLength(5);
    expect(Object.values(sketch.entities).filter((e) => e.kind === 'line')).toHaveLength(5);
    const closingDims = Object.values(sketch.dimensions);
    expect(closingDims).toHaveLength(1);
    expect(closingDims[0]).toMatchObject({
      kind: 'length',
      locked: true,
      value: 27.1662,
    });

    const analysis = detectSketchProfiles(sketch);
    expect(analysis.profiles).toHaveLength(1);
    expect(analysis.profiles[0]?.label).toBe('Profile 1 · closed');
    expect(analysis.openShapeStatus).toBeNull();
  });
});
