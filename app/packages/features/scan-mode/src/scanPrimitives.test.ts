import { describe, expect, it } from 'vitest';
import { createDocument, createDocumentStore, type Vec3 } from '@3da/core';

const makeNextId = () => {
  let n = 0;
  return () => {
    n += 1;
    return `id-${String(n)}`;
  };
};
import {
  buildPrimitiveCircleCommands,
  buildPrimitiveCylinderCommands,
  buildPrimitivePlaneCommands,
  fitPrimitiveCircle,
  fitPrimitiveCylinder,
  fitPrimitivePlane,
} from './scanPrimitives';
import type { ScanPointCloudData } from './scanTypes';

function cloudFromPoints(pts: readonly Vec3[]): ScanPointCloudData {
  const arr = new Float32Array(pts.length * 3);
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  pts.forEach((p, i) => {
    arr[i * 3] = p.x;
    arr[i * 3 + 1] = p.y;
    arr[i * 3 + 2] = p.z;
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  });
  return {
    pointCount: pts.length,
    positions: arr,
    displayedPositions: arr,
    boundsMm: { minX, maxX, minY, maxY, minZ, maxZ },
  };
}

describe('scanPrimitives (F3.4)', () => {
  it('fits a plane primitive and emits a native Parts PlaneNode', () => {
    const pts: Vec3[] = [];
    for (let x = -10; x <= 10; x += 4) {
      for (let y = -10; y <= 10; y += 4) {
        pts.push({ x, y, z: 12 });
      }
    }
    const cloud = cloudFromPoints(pts);
    const fit = fitPrimitivePlane(cloud, undefined, { toleranceMm: 0.2 });
    expect(Math.abs(fit.normal.z)).toBeGreaterThan(0.99);
    expect(fit.originMm.z).toBeCloseTo(12, 3);
    expect(fit.rmsErrorMm).toBeLessThan(1e-3);
    expect(fit.inlierPct).toBeCloseTo(100, 1);

    const store = createDocumentStore(createDocument());
    const nextId = makeNextId();
    const built = buildPrimitivePlaneCommands(store.getDocument(), 'sc-1', fit, nextId);
    store.dispatchBatch('Add fitted plane', built.commands);
    expect(store.getDocument().nodes[built.planeId]?.kind).toBe('plane');
    expect(
      store.getDocument().scanRe?.features?.some((f) => f.kind === 'scan-primitive-plane'),
    ).toBe(true);
    store.undo();
    expect(store.getDocument().nodes[built.planeId]).toBeUndefined();
  });

  it('fits a cylinder primitive and emits native Parts AxisNode + PointNode', () => {
    const pts: Vec3[] = [];
    const r = 10;
    for (let z = 0; z <= 30; z += 5) {
      for (let i = 0; i < 24; i += 1) {
        const a = (i / 24) * Math.PI * 2;
        pts.push({ x: 5 + Math.cos(a) * r, y: -3 + Math.sin(a) * r, z });
      }
    }
    const cloud = cloudFromPoints(pts);
    const fit = fitPrimitiveCylinder(cloud, undefined, { toleranceMm: 0.2 });
    expect(fit.radiusMm).toBeCloseTo(10, 2);
    expect(fit.diameterMm).toBeCloseTo(20, 2);
    expect(Math.abs(fit.axis.z)).toBeGreaterThan(0.99);
    expect(fit.originMm.x).toBeCloseTo(5, 2);
    expect(fit.originMm.y).toBeCloseTo(-3, 2);
    expect(fit.rmsErrorMm).toBeLessThan(0.05);
    expect(fit.inlierPct).toBeGreaterThan(95);

    const store = createDocumentStore(createDocument());
    const nextId = makeNextId();
    const built = buildPrimitiveCylinderCommands(store.getDocument(), 'sc-1', fit, nextId);
    store.dispatchBatch('Add fitted cylinder axis', built.commands);
    expect(store.getDocument().nodes[built.axisId]?.kind).toBe('axis');
    expect(store.getDocument().nodes[built.pointId]?.kind).toBe('point');
  });

  it('fits a 3D circle primitive and creates a native SketchNode with diameter dimension', () => {
    const pts: Vec3[] = [];
    for (let i = 0; i < 32; i += 1) {
      const a = (i / 32) * Math.PI * 2;
      pts.push({ x: 4 + Math.cos(a) * 7.5, y: 2 + Math.sin(a) * 7.5, z: 6 });
    }
    const fit = fitPrimitiveCircle(cloudFromPoints(pts), undefined, { toleranceMm: 0.2 });
    expect(fit.radiusMm).toBeCloseTo(7.5, 2);
    expect(fit.centerMm.x).toBeCloseTo(4, 2);
    expect(fit.centerMm.y).toBeCloseTo(2, 2);
    expect(fit.centerMm.z).toBeCloseTo(6, 2);

    const store = createDocumentStore(createDocument());
    const nextId = makeNextId();
    const built = buildPrimitiveCircleCommands(store.getDocument(), 'sc-1', fit, nextId);
    store.dispatchBatch('Add fitted circle sketch', built.commands);
    const sk = store.getDocument().nodes[built.sketchId];
    expect(sk?.kind).toBe('sketch');
    if (sk?.kind === 'sketch') {
      expect(Object.values(sk.entities).some((e) => e.kind === 'circle')).toBe(true);
      expect(Object.values(sk.dimensions).some((d) => d.kind === 'diameter')).toBe(true);
    }
  });
});
