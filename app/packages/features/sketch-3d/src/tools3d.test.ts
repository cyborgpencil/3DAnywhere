import { describe, expect, it } from 'vitest';
import {
  createDocument,
  createDocumentStore,
  createSketchCommand,
  type SketchNode,
} from '@3da/core';
import {
  build3DConstraintApplyCommands,
  build3DPreviewLinework,
  buildAddArc3DCommands,
  buildAddLine3DCommands,
  buildAddPoint3DCommands,
  buildAddSpline3DCommands,
  cycleWorkPlane,
  findNearestSketchPoint3D,
  resolvePointOnWorkPlane,
} from './tools3d';

function make3DSketch(): {
  store: ReturnType<typeof createDocumentStore>;
  sketchId: string;
  nextId: () => string;
} {
  let seq = 10;
  const nextId = (): string => `n-${String(++seq)}`;
  const store = createDocumentStore(createDocument({ name: 'S3D' }));
  store.dispatch(createSketchCommand({ id: 'sk-3d', space: '3d', name: '3D Sketch 1' }));
  return { store, sketchId: 'sk-3d', nextId };
}

describe('tools3d geometry, commands & constraint solving', () => {
  it('cycles work plane triad XY -> XZ -> YZ and resolves depth + axis locks', () => {
    expect(cycleWorkPlane('XY')).toBe('XZ');
    expect(cycleWorkPlane('XZ')).toBe('YZ');
    expect(cycleWorkPlane('YZ')).toBe('XY');

    const hitFree = resolvePointOnWorkPlane({
      ray: { origin: { x: 15, y: 20, z: 100 }, dir: { x: 0, y: 0, z: -1 } },
      orientation: 'XY',
      anchorMm: { x: 0, y: 0, z: 0 },
      depthMm: 25,
      axisLock: 'free',
    });
    expect(hitFree).toEqual({ x: 15, y: 20, z: 25 });

    const hitXLocked = resolvePointOnWorkPlane({
      ray: { origin: { x: 40, y: 12, z: 100 }, dir: { x: 0, y: 0, z: -1 } },
      orientation: 'XY',
      anchorMm: { x: 5, y: 10, z: 0 },
      depthMm: 25,
      axisLock: 'x',
    });
    expect(hitXLocked).toEqual({ x: 40, y: 10, z: 25 });
  });

  it('builds 3D point, line, 3-pt arc, and spline commands and detects nearest snaps', () => {
    const { store, sketchId, nextId } = make3DSketch();
    const sk0 = store.getDocument().nodes[sketchId] as SketchNode;
    const p1Res = buildAddPoint3DCommands({
      sketch: sk0,
      pointMm: { x: 0, y: 0, z: 0 },
      nextId,
    });
    store.dispatchBatch('Add 3D point', p1Res.commands);

    const sk1 = store.getDocument().nodes[sketchId] as SketchNode;
    const snap = findNearestSketchPoint3D(sk1, { x: 1.5, y: 0, z: 0 }, 3);
    expect(snap?.id).toBe(p1Res.pointId);

    const lineRes = buildAddLine3DCommands({
      sketch: sk1,
      startPointId: p1Res.pointId,
      endMm: { x: 30, y: 0, z: 20 },
      nextId,
    });
    store.dispatchBatch('Add 3D line', lineRes.commands);

    const sk2 = store.getDocument().nodes[sketchId] as SketchNode;
    const arcRes = buildAddArc3DCommands({
      sketch: sk2,
      pts: [
        { id: lineRes.endPointId, pos: { x: 30, y: 0, z: 20 } },
        { pos: { x: 40, y: 12, z: 30 } },
        { pos: { x: 50, y: 0, z: 40 } },
      ],
      nextId,
    });
    store.dispatchBatch('Add 3D arc', arcRes.commands);

    const sk3 = store.getDocument().nodes[sketchId] as SketchNode;
    const spRes = buildAddSpline3DCommands({
      sketch: sk3,
      pts: [{ pos: { x: 50, y: 0, z: 40 } }, { pos: { x: 65, y: 15, z: 50 } }],
      nextId,
    });
    store.dispatchBatch('Add 3D spline', spRes.commands);

    const sk4 = store.getDocument().nodes[sketchId] as SketchNode;
    expect(sk4.entities[lineRes.lineId]?.kind).toBe('line');
    expect(sk4.entities[arcRes.arcId]?.kind).toBe('arc');
    expect(sk4.entities[spRes.splineId]?.kind).toBe('spline');

    const applied = build3DConstraintApplyCommands({
      sketch: sk4,
      kind: 'along-z',
      entityIds: [lineRes.lineId],
      pointIds: [p1Res.pointId, lineRes.endPointId],
      constraintId: nextId(),
    });
    store.dispatchBatch('Apply along-z', applied.commands);
    const sk5 = store.getDocument().nodes[sketchId] as SketchNode;
    const startAfter = sk5.entities[p1Res.pointId];
    const endEnt = sk5.entities[lineRes.endPointId];
    const dx =
      startAfter?.kind === 'point' && endEnt?.kind === 'point'
        ? Math.abs(startAfter.xMm - endEnt.xMm)
        : 99;
    expect(dx).toBeLessThan(0.01);

    const preview = build3DPreviewLinework(
      {
        workPlane: 'XZ',
        axisLock: 'z',
        depthMm: 10,
        anchorMm: { x: 0, y: 0, z: 0 },
        chainPointIds: [p1Res.pointId],
        pendingPoints: [{ id: p1Res.pointId, pos: { x: 0, y: 0, z: 0 } }],
        hoverMm: { x: 0, y: 10, z: 20 },
        hoveredSnapPointId: null,
      },
      'sketch.line',
    );
    expect(preview.lines.length).toBeGreaterThanOrEqual(4);
  });
});
