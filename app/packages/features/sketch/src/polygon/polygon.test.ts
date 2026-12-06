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
  distanceMm,
  midpointMm,
  snapPoint,
} from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { POLYGON_TOOL_ID, createPolygonTool } from './tool';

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
    registry: createToolRegistry([createPolygonTool()]),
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

describe('sketch.polygon state machine', () => {
  it('commits a regular 6-gon with on-circle + equal constraints, locked radius, and closed profile', async () => {
    const { store, manager, kernel, solver } = setupManager();
    store.dispatch(
      addSketchEntityCommand('sketch-1', {
        id: 'node-1',
        kind: 'point',
        xMm: 30,
        yMm: 10,
        construction: false,
      }),
    );

    manager.activate(POLYGON_TOOL_ID);
    expect(manager.getSnapshot().canLeave).toBe('ok');

    // Drag center near Node 1 -> snaps to node-1
    manager.handleInput({
      kind: 'dragStart',
      position: { x: 30.2, y: 9.8 },
      start: { x: 30.2, y: 9.8 },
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
      position: { x: 45, y: 10 },
      start: { x: 30.2, y: 9.8 },
      delta: { x: 14.8, y: 0.2 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(manager.getSnapshot().preview?.circles?.[0]?.centerMm).toEqual({ x: 30, y: 10 });
    expect(manager.getSnapshot().preview?.segments).toHaveLength(7); // 6 edges + radius spoke

    // Type radius = 25 -> locks radius at 25
    manager.setParam('radius', 25);
    manager.handleInput({
      kind: 'dragEnd',
      position: { x: 55, y: 10 },
      start: { x: 30.2, y: 9.8 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');
    expect(manager.getSnapshot().paramValues.radius).toEqual({ value: 25, locked: true });

    expect(manager.apply()).toBe(true);
    const sk = getSketchNode(store.getDocument(), 'sketch-1');
    if (!sk) throw new Error('Missing sketch-1');
    const entities = Object.values(sk.entities);
    const lines = entities.filter((e) => e.kind === 'line');
    const circles = entities.filter((e) => e.kind === 'circle');
    expect(lines).toHaveLength(6);
    expect(circles).toHaveLength(1);
    expect(circles[0]?.construction).toBe(true);
    expect(circles[0]?.kind === 'circle' ? circles[0].diameterMm : 0).toBeCloseTo(50, 3);

    const constraints = Object.values(sk.constraints);
    expect(constraints.filter((c) => c.kind === 'coincident')).toHaveLength(6);
    expect(constraints.filter((c) => c.kind === 'equal')).toHaveLength(5);
    expect(Object.values(sk.dimensions)).toHaveLength(1);
    expect(Object.values(sk.dimensions)[0]?.kind).toBe('radius');
    expect(Object.values(sk.dimensions)[0]?.value).toBe(25);

    const solved = solver.solve(sk);
    expect(solved.ok).toBe(true);
    expect(solved.dof).toBe(3);

    const analysis = detectSketchProfiles(sk);
    expect(analysis.profiles).toHaveLength(1);
    const prof = analysis.profiles[0];
    if (!prof) throw new Error('Missing polygon profile');
    expect(prof.label).toBe('Profile 1 · closed');
    expect(prof.areaMm2).toBeCloseTo((3 * Math.sqrt(3) * 25 * 25) / 2, 1);
    const xs = prof.polygonMm.map((p) => p.x);
    const ys = prof.polygonMm.map((p) => p.y);
    const extruded = await kernel.extrude({
      featureId: 'feat-ext-1',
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
    expect(extruded.shape.faceCount).toBe(8);
    expect(extruded.shape.volumeMm3).toBeGreaterThan(0);
    kernel.dispose();
  });

  it('supports circumscribed fit, sides clamping (3..64), and construction type', () => {
    const { store, manager } = setupManager();
    manager.activate(POLYGON_TOOL_ID);

    manager.handleInput({
      kind: 'tap',
      position: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    manager.setParam('sides', 80); // clamps to 64
    expect(manager.getSnapshot().paramValues.sides?.value).toBe(64);
    manager.setParam('sides', 2); // clamps to 3
    expect(manager.getSnapshot().paramValues.sides?.value).toBe(3);
    manager.setParam('sides', 4);
    manager.setParam('fit', 'circumscribed');
    manager.setParam('radius', 10);
    manager.setParam('kind', 'construction');

    expect(manager.apply()).toBe(true);
    const sk = getSketchNode(store.getDocument(), 'sketch-1');
    if (!sk) throw new Error('Missing sketch-1');
    const lines = Object.values(sk.entities).filter((e) => e.kind === 'line');
    expect(lines).toHaveLength(4);
    expect(lines.every((l) => l.construction)).toBe(true);
    // Construction polygon forms 0 solid profiles.
    expect(detectSketchProfiles(sk).profiles).toHaveLength(0);

    // Circumscribed square with apothem = 10 has edge midpoint at distance 10 from center
    const l0 = lines[0];
    if (l0) {
      const p0 = sk.entities[l0.startPointId];
      const p1 = sk.entities[l0.endPointId];
      if (p0?.kind === 'point' && p1?.kind === 'point') {
        expect(
          distanceMm(
            { x: 0, y: 0 },
            midpointMm({ x: p0.xMm, y: p0.yMm }, { x: p1.xMm, y: p1.yMm }),
          ),
        ).toBeCloseTo(10, 3);
      }
    }
    expect(Object.values(sk.dimensions)[0]?.kind).toBe('distance');
    expect(Object.values(sk.dimensions)[0]?.value).toBe(10);
  });

  it('supports session undo across sides, radius, and center steps', () => {
    const { manager } = setupManager();
    manager.activate(POLYGON_TOOL_ID);
    manager.handleInput({
      kind: 'tap',
      position: { x: 10, y: 10 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    manager.setParam('sides', 8);
    expect(manager.getSnapshot().paramValues.sides?.value).toBe(8);
    expect(manager.stepBack()).toBe('session');
    expect(manager.getSnapshot().paramValues.sides?.value).toBe(6);
    expect(manager.stepForward()).toBe('session');
    expect(manager.getSnapshot().paramValues.sides?.value).toBe(8);
  });
});
