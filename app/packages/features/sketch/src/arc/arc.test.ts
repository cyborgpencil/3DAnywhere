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
import { ARC_TOOL_ID, createArcTool } from './tool';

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
    registry: createToolRegistry([createArcTool()]),
    nextId,
    projectToSketch: (pt) => ({ x: pt.x, y: pt.y }),
    snap: (pt, options) =>
      snapPoint({
        pointMm: pt,
        sketch: getSketchNode(store.getDocument(), 'sketch-1') ?? null,
        settings: DEFAULT_SNAP_SETTINGS,
        viewScalePxPerMm: 8,
        options,
      }),
    solver: createToolSolverFacade(solver, () => store.getDocument()),
  });
  return { store, manager, kernel };
}

describe('sketch.arc state machine', () => {
  it('places start/end chord, bends middle node with live R and sweep, locks typed sweep, and stays open path', async () => {
    const { store, manager, kernel } = setupManager();
    manager.activate(ARC_TOOL_ID);
    expect(manager.getSnapshot().canLeave).toBe('ok');

    // Start (65, 75), End (107, 75) -> chord 42 mm
    manager.handleInput({
      kind: 'tap',
      position: { x: 65, y: 75 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    manager.handleInput({
      kind: 'hover',
      position: { x: 107, y: 75 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(manager.getSnapshot().preview?.dimensions?.[0]).toMatchObject({
      label: 'Chord',
      value: '42.00',
    });
    manager.handleInput({
      kind: 'tap',
      position: { x: 107, y: 75 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });

    // Drag middle node to bend
    manager.handleInput({
      kind: 'dragStart',
      position: { x: 86, y: 75 },
      start: { x: 86, y: 75 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 4,
    });
    manager.handleInput({
      kind: 'dragMove',
      position: { x: 86, y: 88 },
      start: { x: 86, y: 75 },
      delta: { x: 0, y: 13 },
      modifiers: NO_MODS,
      timestampMs: 5,
    });
    expect(manager.getSnapshot().preview?.arcs).toHaveLength(1);
    manager.handleInput({
      kind: 'dragEnd',
      position: { x: 86, y: 88 },
      start: { x: 86, y: 75 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 6,
    });

    // Type sweep = 120 -> computes R ≈ 24.25 and locks sweep
    manager.setParam('sweep', 120);
    expect(manager.getSnapshot().paramValues['sweep']).toEqual({ value: 120, locked: true });
    expect(Number(manager.getSnapshot().paramValues['radius']?.value)).toBeCloseTo(24.25, 2);

    expect(manager.apply()).toBe(true);
    expect(manager.getActiveTool()?.id).toBe(ARC_TOOL_ID);

    const sketch = getSketchNode(store.getDocument(), 'sketch-1');
    if (!sketch) {
      throw new Error('Missing sketch');
    }
    expect(Object.values(sketch.entities).filter((e) => e.kind === 'point')).toHaveLength(3);
    expect(Object.values(sketch.entities).filter((e) => e.kind === 'arc')).toHaveLength(1);
    expect(Object.values(sketch.dimensions)[0]).toMatchObject({
      kind: 'angle',
      value: 120,
      locked: true,
    });

    // Standalone arc is tagged 'open path', no closed profiles
    const analysis = detectSketchProfiles(sketch);
    expect(analysis.profiles).toHaveLength(0);
    expect(analysis.openPaths[0]?.statusLabel).toBe('open path');
    expect(analysis.openShapeStatus).toBeNull();

    const rebuilt = await kernel.rebuild({ features: [], profiles: {} });
    expect(rebuilt.status).toBe('ok');
    kernel.dispose();
  });

  it('commits a Center arc and a Tangent arc constrained to a source line', () => {
    const { store, manager, kernel } = setupManager();
    store.dispatchBatch('Line', [
      addSketchEntityCommand('sketch-1', {
        id: 'p-a',
        kind: 'point',
        xMm: 0,
        yMm: 0,
        construction: false,
      }),
      addSketchEntityCommand('sketch-1', {
        id: 'p-b',
        kind: 'point',
        xMm: 30,
        yMm: 0,
        construction: false,
      }),
      addSketchEntityCommand('sketch-1', {
        id: 'line-1',
        kind: 'line',
        startPointId: 'p-a',
        endPointId: 'p-b',
        construction: false,
      }),
    ]);

    manager.activate(ARC_TOOL_ID);
    manager.setParam('type', 'center');
    manager.handleInput({
      kind: 'tap',
      position: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    manager.handleInput({
      kind: 'tap',
      position: { x: 20, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    manager.handleInput({
      kind: 'tap',
      position: { x: 0, y: 20 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    expect(Number(manager.getSnapshot().paramValues['radius']?.value)).toBeCloseTo(20, 1);
    expect(Number(manager.getSnapshot().paramValues['sweep']?.value)).toBeCloseTo(90, 1);
    expect(manager.apply()).toBe(true);

    manager.setParam('type', 'tangent');
    manager.handleInput({
      kind: 'tap',
      position: { x: 30, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 4,
    });
    manager.handleInput({
      kind: 'tap',
      position: { x: 50, y: 20 },
      modifiers: NO_MODS,
      timestampMs: 5,
    });
    expect(Number(manager.getSnapshot().paramValues['radius']?.value)).toBeCloseTo(20, 1);
    expect(Number(manager.getSnapshot().paramValues['sweep']?.value)).toBeCloseTo(90, 1);
    expect(manager.apply()).toBe(true);

    const sketch = getSketchNode(store.getDocument(), 'sketch-1');
    const arcs = Object.values(sketch?.entities ?? {}).filter((e) => e.kind === 'arc');
    const tangents = Object.values(sketch?.constraints ?? {}).filter((c) => c.kind === 'tangent');
    expect(arcs).toHaveLength(2);
    expect(tangents).toHaveLength(1);
    expect(tangents[0]?.entityIds).toContain('line-1');
    kernel.dispose();
  });
});
