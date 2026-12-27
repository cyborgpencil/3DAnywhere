import { createDocument, createDocumentStore, type SketchEntity } from '@3da/core';
import { describe, expect, it } from 'vitest';
import {
  buildScanMeshBvh,
  buildSnapped3DSketchCommands,
  evaluatePointsDistanceToMesh,
  snapPointToMeshBvh,
  snapStrokeToScanMesh,
} from './scanSketch3dSnap';
import type { ScanMeshData } from './scanTypes';

function makeCurvedDomeGridMesh(nx = 20, ny = 20, span = 30): ScanMeshData {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let iy = 0; iy <= ny; iy += 1) {
    const y = (iy / ny - 0.5) * span;
    for (let ix = 0; ix <= nx; ix += 1) {
      const x = (ix / nx - 0.5) * span;
      // Asymmetric smooth dome (x shift by 1.2 mm)
      const z = 8 * Math.exp(-(((x - 1.2) ** 2 + y ** 2) / 140));
      pos.push(x, y, z);
    }
  }
  const stride = nx + 1;
  for (let iy = 0; iy < ny; iy += 1) {
    for (let ix = 0; ix < nx; ix += 1) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = a + stride + 1;
      const d = a + stride;
      idx.push(a, b, c, a, c, d);
    }
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

describe('scanSketch3dSnap (F4.1)', () => {
  it('snaps points to curved dome via BVH closest-point, normal-ray, and off modes', () => {
    const mesh = makeCurvedDomeGridMesh();
    const bvh = buildScanMeshBvh(mesh);

    const closest = snapPointToMeshBvh(bvh, { x: 1.2, y: 0, z: 12 }, undefined, 'closest');
    expect(closest.snapped).toBe(true);
    expect(Math.abs(closest.point.z - 8)).toBeLessThan(0.15);

    const rayHit = snapPointToMeshBvh(
      bvh,
      { x: 0, y: 0, z: 20 },
      { x: 0, y: 0, z: -1 },
      'normal-ray',
    );
    expect(rayHit.snapped).toBe(true);
    expect(rayHit.point.z).toBeGreaterThan(7.5);

    // Ray missing the dome leaves the query point untouched for extending past scan edge.
    const rayMiss = snapPointToMeshBvh(
      bvh,
      { x: 50, y: 50, z: 20 },
      { x: 0, y: 0, z: -1 },
      'normal-ray',
    );
    expect(rayMiss.snapped).toBe(false);
    expect(rayMiss.point).toEqual({ x: 50, y: 50, z: 20 });

    // Off mode keeps exact free-space / offset-plane coordinate unchanged.
    const free = snapPointToMeshBvh(bvh, { x: 3.5, y: -2.0, z: 15.25 }, undefined, 'off');
    expect(free.snapped).toBe(false);
    expect(free.distanceMm).toBe(0);
    expect(free.point).toEqual({ x: 3.5, y: -2.0, z: 15.25 });
  });

  it('resamples and projects a closed 3D stroke tightly onto the scan mesh', () => {
    const mesh = makeCurvedDomeGridMesh(24, 24, 30);
    const raw = [
      { x: -6, y: -6, z: 12 },
      { x: 6, y: -6, z: 12 },
      { x: 6, y: 6, z: 12 },
      { x: -6, y: 6, z: 12 },
    ];
    const fit = snapStrokeToScanMesh(mesh, undefined, raw, {
      mode: 'closest',
      resampleSpacingMm: 2,
      simplifyTolMm: 0.05,
      closed: true,
      toleranceMm: 0.1,
    });
    expect(fit.points.length).toBeGreaterThanOrEqual(4);
    expect(fit.resampledCurve.length).toBeGreaterThan(10);
    expect(fit.maxDistMm).toBeLessThan(0.05);
    expect(fit.withinTolPct).toBe(100);

    const evalRes = evaluatePointsDistanceToMesh(mesh, undefined, fit.resampledCurve, 0.05);
    expect(evalRes.maxDistMm).toBeLessThan(0.05);
  });

  it('emits a real space:3d SketchNode + SketchSplineEntity + undoable RE feature', () => {
    let seq = 0;
    const nextId = () => `id-${String(++seq)}`;
    const doc = createDocument({ name: 'Test' });
    const store = createDocumentStore(doc);
    const built = buildSnapped3DSketchCommands(
      store.getDocument(),
      [
        { x: -5, y: -5, z: 4 },
        { x: 5, y: -5, z: 4 },
        { x: 5, y: 5, z: 4 },
        { x: -5, y: 5, z: 4 },
      ],
      true,
      'scan-1',
      nextId,
      { snapMode: 'closest', name: 'Contact Loop' },
    );
    store.dispatchBatch('Create scan 3D sketch', built.commands);
    const after = store.getDocument();
    const sk = after.nodes[built.sketchId];
    expect(sk?.kind).toBe('sketch');
    if (sk?.kind === 'sketch') {
      expect(sk.space).toBe('3d');
      const spline = Object.values(sk.entities).find(
        (e): e is Extract<SketchEntity, { readonly kind: 'spline' }> => e.kind === 'spline',
      );
      expect(spline).toBeDefined();
      if (spline) {
        expect(spline.controlPointIds.length).toBe(5);
        expect(spline.controlPointIds[0]).toBe(spline.controlPointIds[4]);
      }
    }
    expect(
      after.scanRe?.features?.some((f) => f.kind === 'scan-3d-sketch' && f.scanId === 'scan-1'),
    ).toBe(true);

    store.undo();
    expect(store.getDocument().nodes[built.sketchId]).toBeUndefined();
    store.redo();
    expect(store.getDocument().nodes[built.sketchId]?.kind).toBe('sketch');
  });
});
