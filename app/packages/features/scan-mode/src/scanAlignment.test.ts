import { createDocument, createDocumentStore, type ScanTransform } from '@3da/core';
import { describe, expect, it } from 'vitest';
import {
  buildDatumPlaneNodeCommand,
  composeScanTransformMatrix,
  computeAlignToViewTransform,
  computePcaAutoOrientTransform,
  decomposeRigidTransformMatrix,
  fitPlaneFromPoints,
  inverseTransformPointByScan,
  solveDatum321Alignment,
  transformPointByScan,
} from './scanAlignment';

describe('scanAlignment (F2.1 manual transform & 3-2-1 datum)', () => {
  it('round-trips rigid transforms through matrix compose/decompose and point transforms', () => {
    const t: ScanTransform = {
      positionMm: { x: 12.5, y: -8.25, z: 24 },
      rotationDeg: { x: 15, y: -25, z: 40 },
      scale: { x: 1.5, y: 1.5, z: 1.5 },
    };
    const mat = composeScanTransformMatrix(t);
    const out = decomposeRigidTransformMatrix(mat, t.scale);
    expect(out.positionMm.x).toBeCloseTo(12.5, 4);
    expect(out.positionMm.y).toBeCloseTo(-8.25, 4);
    expect(out.positionMm.z).toBeCloseTo(24, 4);
    expect(out.rotationDeg.x).toBeCloseTo(15, 3);
    expect(out.rotationDeg.y).toBeCloseTo(-25, 3);
    expect(out.rotationDeg.z).toBeCloseTo(40, 3);
    expect(out.scale.x).toBeCloseTo(1.5, 5);

    const p = { x: 10, y: 5, z: -3 };
    const world = transformPointByScan(p, t);
    const back = inverseTransformPointByScan(world, t);
    expect(back.x).toBeCloseTo(p.x, 4);
    expect(back.y).toBeCloseTo(p.y, 4);
    expect(back.z).toBeCloseTo(p.z, 4);
  });

  it('fits a plane from 3+ points and rejects collinear points', () => {
    const fit = fitPlaneFromPoints([
      { x: 0, y: 0, z: 5 },
      { x: 10, y: 0, z: 5 },
      { x: 0, y: 10, z: 5 },
      { x: 10, y: 10, z: 5 },
    ]);
    expect(Math.abs(fit.normal.z)).toBeCloseTo(1, 5);
    expect(fit.origin.z).toBeCloseTo(5, 5);
    expect(fit.rmsMm).toBeCloseTo(0, 5);

    expect(() =>
      fitPlaneFromPoints([
        { x: 0, y: 0, z: 0 },
        { x: 5, y: 0, z: 0 },
        { x: 10, y: 0, z: 0 },
      ]),
    ).toThrow(/collinear/i);
  });

  it('solves 3-2-1 datum alignment progressively (6->3->0 DOF) and preserves scale', () => {
    const cur: ScanTransform = {
      positionMm: { x: 5, y: 3, z: 2 },
      rotationDeg: { x: 0, y: 0, z: 0 },
      scale: { x: 2, y: 2, z: 2 },
    };
    const primaryOnly = solveDatum321Alignment(
      {
        primary: {
          kind: 'plane',
          points: [
            { x: 10, y: 0, z: 10 },
            { x: 20, y: 0, z: 10 },
            { x: 10, y: 10, z: 10 },
          ],
          targetAxis: 'Z',
          flip: false,
          offsetMm: 0,
        },
        secondary: null,
        tertiary: null,
      },
      cur,
    );
    expect(primaryOnly.freeDofCount).toBe(3);
    expect(primaryOnly.lockedDof.rx).toBe(true);
    expect(primaryOnly.lockedDof.ry).toBe(true);
    expect(primaryOnly.lockedDof.tz).toBe(true);

    const full = solveDatum321Alignment(
      {
        primary: {
          kind: 'plane',
          points: [
            { x: 10, y: 0, z: 10 },
            { x: 20, y: 0, z: 10 },
            { x: 10, y: 10, z: 10 },
          ],
          targetAxis: 'Z',
          flip: false,
          offsetMm: 0,
        },
        secondary: {
          kind: 'axis',
          p0: { x: 10, y: 0, z: 10 },
          p1: { x: 10, y: 10, z: 10 },
          targetAxis: 'X',
          flip: false,
          offsetMm: 0,
        },
        tertiary: {
          kind: 'point',
          point: { x: 10, y: 0, z: 10 },
          offsetMm: { x: 0, y: 0, z: 0 },
        },
      },
      cur,
    );
    expect(full.freeDofCount).toBe(0);
    expect(full.nextTransform.scale.x).toBeCloseTo(2, 5);
    const alignedOrigin = transformPointByScan(
      { x: 10, y: 0, z: 10 },
      { ...full.nextTransform, scale: { x: 1, y: 1, z: 1 } },
    );
    // Applying deltaMatrix directly maps origin (10,0,10) -> (0,0,0) and p1 (10,10,10) -> (+10,0,0).
    const testPt = new Float32Array([10, 0, 10, 10, 10, 10]);
    const e = full.deltaMatrix.elements;
    const el = (i: number) => e[i] ?? 0;
    const mapPt = (x: number, y: number, z: number) => ({
      x: el(0) * x + el(4) * y + el(8) * z + el(12),
      y: el(1) * x + el(5) * y + el(9) * z + el(13),
      z: el(2) * x + el(6) * y + el(10) * z + el(14),
    });
    const m0 = mapPt(testPt[0] ?? 0, testPt[1] ?? 0, testPt[2] ?? 0);
    const m1 = mapPt(testPt[3] ?? 0, testPt[4] ?? 0, testPt[5] ?? 0);
    expect(m0.x).toBeCloseTo(0, 4);
    expect(m0.y).toBeCloseTo(0, 4);
    expect(m0.z).toBeCloseTo(0, 4);
    expect(m1.x).toBeCloseTo(10, 4);
    expect(m1.y).toBeCloseTo(0, 4);
    expect(m1.z).toBeCloseTo(0, 4);
    expect(Number.isFinite(alignedOrigin.x)).toBe(true);
  });

  it('rejects a secondary axis parallel to the primary plane normal', () => {
    expect(() =>
      solveDatum321Alignment({
        primary: {
          kind: 'plane',
          points: [
            { x: 0, y: 0, z: 0 },
            { x: 10, y: 0, z: 0 },
            { x: 0, y: 10, z: 0 },
          ],
          targetAxis: 'Z',
          flip: false,
          offsetMm: 0,
        },
        secondary: {
          kind: 'axis',
          p0: { x: 0, y: 0, z: 0 },
          p1: { x: 0, y: 0, z: 10 },
          targetAxis: 'X',
          flip: false,
          offsetMm: 0,
        },
        tertiary: null,
      }),
    ).toThrow(/parallel/i);
  });

  it('computes PCA auto-orient, align-to-view, and creates a reusable Parts PlaneNode', () => {
    const pts = new Float32Array([
      -30, -5, -1, 30, -5, -1, -30, 5, -1, 30, 5, -1, -30, -5, 1, 30, -5, 1, -30, 5, 1, 30, 5, 1,
    ]);
    const pca = computePcaAutoOrientTransform(pts);
    expect(Math.abs(pca.frame.xAxis.x)).toBeCloseTo(1, 3);
    expect(Math.abs(pca.frame.zAxis.z)).toBeCloseTo(1, 3);

    const viewT = computeAlignToViewTransform(
      { x: 0, y: 1, z: 0 },
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 0, z: 0 },
    );
    expect(Number.isFinite(viewT.rotationDeg.x)).toBe(true);

    const store = createDocumentStore(createDocument({ name: 'DatumPlaneTest' }));
    const { planeId, command } = buildDatumPlaneNodeCommand(
      store.getDocument(),
      pca.frame,
      'Datum Plane 1',
      () => 'datum-plane-1',
    );
    store.dispatch(command);
    const created = store.getDocument().nodes[planeId];
    expect(created?.kind).toBe('plane');
    if (created?.kind === 'plane') {
      expect(created.fixedPlacement).toBe(true);
    }
  });
});
