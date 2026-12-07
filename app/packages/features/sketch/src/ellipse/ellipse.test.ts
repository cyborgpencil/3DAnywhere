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
import { ELLIPSE_TOOL_ID, createEllipseTool } from './tool';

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
    registry: createToolRegistry([createEllipseTool()]),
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
  return { store, manager, kernel, solver };
}

describe('sketch.ellipse state machine', () => {
  it('places an ellipse via Center + axes (snap reuse + 3 taps) producing a closed extrudable profile', async () => {
    const { store, manager, kernel } = setupManager();
    store.dispatch(
      addSketchEntityCommand('sketch-1', {
        id: 'node-1',
        kind: 'point',
        xMm: 30,
        yMm: 10,
        construction: false,
      }),
    );

    manager.activate(ELLIPSE_TOOL_ID);
    expect(manager.getSnapshot().canLeave).toBe('ok');

    // Tap 1 near node-1 -> snaps & locks leave guard
    manager.handleInput({
      kind: 'tap',
      position: { x: 30.2, y: 9.8 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');

    // Tap 2 sets major axis (30mm @ 0 deg)
    manager.handleInput({
      kind: 'tap',
      position: { x: 60, y: 10 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    // Tap 3 sets minor radius (20mm on 5mm grid: y = 10 + 20 = 30)
    manager.handleInput({
      kind: 'tap',
      position: { x: 30, y: 30 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });

    const preview = manager.getSnapshot().preview;
    expect(preview?.points).toHaveLength(5);
    expect(preview?.closedPolygonMm?.length).toBeGreaterThanOrEqual(32);

    expect(manager.apply()).toBe(true);
    expect(manager.getSnapshot().canLeave).toBe('ok');

    const sk = getSketchNode(store.getDocument(), 'sketch-1');
    const ellipses = Object.values(sk?.entities ?? {}).filter((e) => e.kind === 'ellipse');
    expect(ellipses).toHaveLength(1);
    expect(ellipses[0]).toMatchObject({
      kind: 'ellipse',
      centerPointId: 'node-1',
      majorRadiusMm: 30,
      minorRadiusMm: 20,
      angleDeg: 0,
      construction: false,
    });

    const profiles = detectSketchProfiles(sk as SketchNode).profiles;
    expect(profiles).toHaveLength(1);
    const prof = profiles[0];
    if (!prof) throw new Error('missing ellipse profile');
    const xs = prof.polygonMm.map((p) => p.x);
    const ys = prof.polygonMm.map((p) => p.y);
    const extruded = await kernel.extrude({
      featureId: 'feat-ext-ellipse-1',
      profile: {
        id: prof.id,
        closed: true,
        areaMm2: prof.areaMm2,
        boundsMm: {
          minX: Math.min(...xs),
          maxX: Math.max(...xs),
          minY: Math.min(...ys),
          maxY: Math.max(...ys),
        },
        loopsMm: [{ pointsMm: prof.polygonMm, segmentsMm: prof.segmentsMm }],
      },
      distanceMm: 12,
      direction: 'positive',
      planeOriginMm: { x: 0, y: 0, z: 0 },
    });
    expect(extruded.shape.handleId).toBeTruthy();
    expect(extruded.shape.volumeMm3).toBeGreaterThan(0);
    kernel.dispose();
  });

  it('supports typed Major, Minor, Angle, Center X/Y directly without canvas clicks', () => {
    const { store, manager } = setupManager();
    manager.activate(ELLIPSE_TOOL_ID);
    manager.setParam('major', 60);
    manager.setParam('minor', 32);
    manager.setParam('angle', 20);
    manager.setParam('centerX', 30);
    manager.setParam('centerY', 10);

    const preview = manager.getSnapshot().preview;
    expect(preview?.dimensions?.map((d) => d.value)).toEqual(['60.00', '32.00', '20.0°']);
    expect(manager.apply()).toBe(true);

    const sk = getSketchNode(store.getDocument(), 'sketch-1');
    const el = Object.values(sk?.entities ?? {}).find((e) => e.kind === 'ellipse');
    expect(el).toMatchObject({
      kind: 'ellipse',
      majorRadiusMm: 30,
      minorRadiusMm: 16,
      angleDeg: 20,
    });
    const pt = el?.kind === 'ellipse' ? sk?.entities[el.centerPointId] : undefined;
    expect(pt).toMatchObject({ kind: 'point', xMm: 30, yMm: 10 });
  });

  it('supports Corner box mode, Construction kind, session undo/redo, and Esc cancel', () => {
    const { store, manager } = setupManager();
    manager.activate(ELLIPSE_TOOL_ID);
    manager.setParam('mode', 'corner-box');
    manager.setParam('kind', 'construction');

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
      position: { x: 40, y: 20 },
      start: { x: 0, y: 0 },
      delta: { x: 40, y: 20 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(manager.getSnapshot().preview?.closedPolygonMm).toBeUndefined();

    manager.handleInput({
      kind: 'dragEnd',
      position: { x: 40, y: 20 },
      start: { x: 0, y: 0 },
      delta: { x: 40, y: 20 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    expect(manager.getSnapshot().paramValues.centerX?.value).toBe(20);
    expect(manager.getSnapshot().paramValues.centerY?.value).toBe(10);

    expect(manager.stepBack()).toBe('session');
    expect(manager.getSnapshot().paramValues.major?.value).toBeNull();
    expect(manager.stepForward()).toBe('session');
    expect(manager.getSnapshot().paramValues.major?.value).toBe(40);

    manager.cancel();
    expect(manager.getSnapshot().canLeave).toBe('ok');
    expect(
      Object.keys(getSketchNode(store.getDocument(), 'sketch-1')?.entities ?? {}),
    ).toHaveLength(0);

    // Re-enter via corner box and commit construction ellipse
    manager.setParam('mode', 'corner-box');
    manager.setParam('kind', 'construction');
    manager.handleInput({
      kind: 'tap',
      position: { x: 10, y: 10 },
      modifiers: NO_MODS,
      timestampMs: 4,
    });
    manager.handleInput({
      kind: 'tap',
      position: { x: 30, y: 50 },
      modifiers: NO_MODS,
      timestampMs: 5,
    });
    expect(manager.apply()).toBe(true);
    const sk = getSketchNode(store.getDocument(), 'sketch-1');
    const el = Object.values(sk?.entities ?? {}).find((e) => e.kind === 'ellipse');
    expect(el).toMatchObject({
      kind: 'ellipse',
      majorRadiusMm: 20,
      minorRadiusMm: 10,
      angleDeg: 90,
      construction: true,
    });
    expect(detectSketchProfiles(sk as SketchNode).profiles).toHaveLength(0);
  });
});
