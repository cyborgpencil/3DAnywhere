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
import {
  DEFAULT_SNAP_SETTINGS,
  detectSketchProfiles,
  initPlanegcsSolver,
  isSplineEntityClosed,
  sampleSplinePoints,
  snapPoint,
} from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { SPLINE_TOOL_ID, createSplineTool } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

function setupSplineManager() {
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

  const manager = createToolManager({
    store,
    registry: createToolRegistry([createSplineTool()]),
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
  });
  return { store, manager };
}

describe('sketch.spline state machine', () => {
  it('places 5 through-points, selects Point 3 with orange handles, toggles curvature & control mode, and applies in one step', () => {
    const { store, manager } = setupSplineManager();
    manager.activate(SPLINE_TOOL_ID);
    expect(manager.getSnapshot().canLeave).toBe('ok');

    const pts = [
      { x: 0, y: 0 },
      { x: 10, y: 15 },
      { x: 20, y: -10 },
      { x: 35, y: 10 },
      { x: 50, y: 0 },
    ];
    for (const pt of pts) {
      manager.handleInput({ kind: 'tap', position: pt, modifiers: NO_MODS, timestampMs: 1 });
    }
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');
    expect(manager.getSnapshot().paramValues.pointCount?.value).toBe(5);

    // Clicking Point 3 selects Point 3 instead of appending a 6th point
    manager.handleInput({
      kind: 'tap',
      position: { x: 20.4, y: -9.8 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(manager.getSnapshot().paramValues.pointCount?.value).toBe(5);
    expect(manager.getSnapshot().paramValues.pointX?.value).toBe(20);
    expect(manager.getSnapshot().paramValues.pointY?.value).toBe(-10);

    const preview = manager.getSnapshot().preview;
    expect(preview?.dimensions?.[0]?.label).toBe('Point 3');
    expect(preview?.segments.some((s) => s.tone === 'remove')).toBe(true);
    expect(preview?.points.some((p) => p.tone === 'remove')).toBe(true);

    // Edit Point 3 via Point X param
    manager.setParam('pointX', 22);
    expect(manager.getSnapshot().paramValues.pointX?.value).toBe(22);

    // Switch to Control points and turn Curvature Show on
    manager.setParam('curveMode', 'control');
    manager.setParam('curvature', 'show');
    const ctrlPreview = manager.getSnapshot().preview;
    expect(ctrlPreview?.segments.some((s) => s.dashed && s.tone === 'muted')).toBe(true);

    // Double-tap finishes into document in one transaction and keeps tool active
    manager.handleInput({
      kind: 'doubleTap',
      position: { x: 50, y: 2 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    expect(manager.getSnapshot().activeToolId).toBe(SPLINE_TOOL_ID);
    expect(manager.getSnapshot().canLeave).toBe('ok');

    const sketch = getSketchNode(store.getDocument(), 'sketch-1');
    const splines = Object.values(sketch?.entities ?? {}).filter((e) => e.kind === 'spline');
    expect(splines).toHaveLength(1);
    const spline = splines[0];
    if (!spline) throw new Error('expected spline entity');
    expect(spline.curveMode).toBe('control');
    expect(spline.controlPointIds).toHaveLength(5);
  });

  it('closes a spline when clicking first point or setting closed=on and feeds detectSketchProfiles + real planegcs solve', async () => {
    const { store, manager } = setupSplineManager();
    manager.activate(SPLINE_TOOL_ID);

    const loop = [
      { x: 0, y: 0 },
      { x: 25, y: 0 },
      { x: 25, y: 20 },
      { x: 0, y: 20 },
    ];
    for (const pt of loop) {
      manager.handleInput({ kind: 'tap', position: pt, modifiers: NO_MODS, timestampMs: 1 });
    }
    // Click near first point closes loop cleanly
    manager.handleInput({
      kind: 'tap',
      position: { x: 0.4, y: 0.2 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(manager.getSnapshot().paramValues.closed?.value).toBe('on');
    expect(manager.getSnapshot().preview?.closedPolygonMm?.length).toBeGreaterThan(20);
    expect(manager.apply()).toBe(true);

    const sketch = getSketchNode(store.getDocument(), 'sketch-1');
    if (!sketch) throw new Error('expected sketch');
    const spline = Object.values(sketch.entities).find((e) => e.kind === 'spline');
    if (!spline) throw new Error('expected spline');
    expect(isSplineEntityClosed(spline.controlPointIds)).toBe(true);

    const profiles = detectSketchProfiles(sketch);
    expect(profiles.profiles.length).toBe(1);
    expect(profiles.profiles[0]?.entityIds).toContain(spline.id);

    const ptsMm = spline.controlPointIds
      .map((id) => sketch.entities[id])
      .filter((e): e is Extract<typeof e, { kind: 'point' }> => e?.kind === 'point')
      .map((e) => ({ x: e.xMm, y: e.yMm }));
    const sampled = sampleSplinePoints(ptsMm, { closed: true, mode: spline.curveMode });
    expect(sampled[0]).toEqual(sampled[sampled.length - 1]);

    const solver = await initPlanegcsSolver();
    const firstPointId = spline.controlPointIds[0];
    if (!firstPointId) throw new Error('expected first point id');
    const solve = solver.solve({
      entities: sketch.entities,
      constraints: sketch.constraints,
      dimensions: sketch.dimensions,
      dragTarget: { pointId: firstPointId, targetMm: { x: 2, y: 3 } },
    });
    expect(solve.ok).toBe(true);
    expect(solve.positions[firstPointId]).toEqual({ x: 2, y: 3 });
  });

  it('supports session stepBack undo of placed spline points before apply', () => {
    const { manager } = setupSplineManager();
    manager.activate(SPLINE_TOOL_ID);
    manager.handleInput({
      kind: 'tap',
      position: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    manager.handleInput({
      kind: 'tap',
      position: { x: 10, y: 10 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(manager.getSnapshot().paramValues.pointCount?.value).toBe(2);
    expect(manager.stepBack()).toBe('session');
    expect(manager.getSnapshot().paramValues.pointCount?.value).toBe(1);
    expect(manager.getSnapshot().canLeave).toBe('ok');
  });
});
