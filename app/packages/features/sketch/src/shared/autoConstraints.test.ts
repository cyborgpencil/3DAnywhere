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
import {
  DEFAULT_SNAP_SETTINGS,
  createFakeSolver,
  createToolSolverFacade,
  snapPoint,
  toggleSnapType,
  type SnapSettings,
} from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { CIRCLE_TOOL_ID, createCircleTool } from '../circle/tool';
import { LINE_TOOL_ID, createLineTool } from '../line/tool';
import { RECT_TOOL_ID, createRectTool } from '../rect/tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

function tap(x: number, y: number, timestampMs: number) {
  return { kind: 'tap' as const, position: { x, y }, modifiers: NO_MODS, timestampMs };
}

function createHarness(settings: SnapSettings) {
  let seq = 0;
  const nextId = () => {
    seq += 1;
    return `ac-${String(seq)}`;
  };
  const doc = createDocument({ idGenerator: nextId });
  const store = createDocumentStore(doc);
  const planeId = Object.keys(doc.nodes).find((id) => doc.nodes[id]?.kind === 'plane') ?? '';
  const sketch: SketchNode = {
    id: 'sk-1',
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
  store.dispatchBatch('Init', [addNodeCommand(sketch), setActiveSketchCommand('sk-1')]);

  const manager = createToolManager({
    store,
    registry: createToolRegistry([createRectTool(), createLineTool(), createCircleTool()]),
    nextId,
    projectToSketch: (pt) => ({ x: pt.x, y: pt.y }),
    snap: (pt, options) =>
      snapPoint({
        pointMm: pt,
        sketch: getSketchNode(store.getDocument(), 'sk-1') ?? null,
        settings,
        viewScalePxPerMm: 4,
        options,
      }),
    solver: createToolSolverFacade(createFakeSolver(), () => store.getDocument()),
  });
  return { store, manager };
}

describe('auto-constraints while drawing from snaps', () => {
  it('auto-adds H/V constraints on Rect and coincident/horizontal/vertical/concentric from snaps', () => {
    // Enable H/V alignment snap and disable grid so alignment snaps trigger cleanly
    let settings = toggleSnapType(DEFAULT_SNAP_SETTINGS, 'alignment');
    settings = toggleSnapType(settings, 'grid');
    const { store, manager } = createHarness(settings);

    // 1. Rect auto-adds 4 H/V constraints
    manager.activate(RECT_TOOL_ID);
    manager.handleInput(tap(0, 0, 1));
    manager.handleInput(tap(60, 40, 2));
    expect(manager.apply()).toBe(true);
    const skAfterRect = getSketchNode(store.getDocument(), 'sk-1');
    const rectKinds = Object.values(skAfterRect?.constraints ?? {}).map((c) => c.kind);
    expect(rectKinds).toEqual(['horizontal', 'vertical', 'horizontal', 'vertical']);

    // 2. Line starting on standalone node auto-adds coincident + horizontal when H/V align is on
    store.dispatch(
      addSketchEntityCommand('sk-1', {
        id: 'anchor',
        kind: 'point',
        xMm: 100,
        yMm: 10,
        construction: false,
      }),
    );
    manager.activate(LINE_TOOL_ID);
    manager.handleInput(tap(100.3, 10.2, 3)); // snaps to 'anchor'
    manager.handleInput(tap(140, 10.4, 4)); // H-aligned with start
    manager.handleInput(tap(140.3, 55, 5)); // V-aligned with previous node
    expect(manager.apply()).toBe(true);

    const skAfterLine = getSketchNode(store.getDocument(), 'sk-1');
    const lineConstraints = Object.values(skAfterLine?.constraints ?? {});
    expect(
      lineConstraints.some((c) => c.kind === 'coincident' && c.entityIds.includes('anchor')),
    ).toBe(true);
    expect(lineConstraints.filter((c) => c.kind === 'horizontal').length).toBeGreaterThanOrEqual(3);
    expect(lineConstraints.filter((c) => c.kind === 'vertical').length).toBeGreaterThanOrEqual(3);

    // 3. Circle snapping center to an existing circle center auto-adds concentric
    store.dispatchBatch('Seed circle', [
      addSketchEntityCommand('sk-1', {
        id: 'c0',
        kind: 'point',
        xMm: 20,
        yMm: 80,
        construction: false,
      }),
      addSketchEntityCommand('sk-1', {
        id: 'cir0',
        kind: 'circle',
        centerPointId: 'c0',
        diameterMm: 30,
        construction: false,
      }),
    ]);
    // Disable node snap so center snap hits cir0 directly
    const centerOnly = toggleSnapType(DEFAULT_SNAP_SETTINGS, 'node');
    const h2 = createHarness(centerOnly);
    h2.store.dispatchBatch('Seed circle', [
      addSketchEntityCommand('sk-1', {
        id: 'c0',
        kind: 'point',
        xMm: 20,
        yMm: 80,
        construction: false,
      }),
      addSketchEntityCommand('sk-1', {
        id: 'cir0',
        kind: 'circle',
        centerPointId: 'c0',
        diameterMm: 30,
        construction: false,
      }),
    ]);
    h2.manager.activate(CIRCLE_TOOL_ID);
    h2.manager.handleInput(tap(20.2, 80.1, 10));
    h2.manager.setParam('diameter', 15);
    expect(h2.manager.apply()).toBe(true);
    const sk2 = getSketchNode(h2.store.getDocument(), 'sk-1');
    expect(Object.values(sk2?.constraints ?? {}).some((c) => c.kind === 'concentric')).toBe(true);
  });
});
