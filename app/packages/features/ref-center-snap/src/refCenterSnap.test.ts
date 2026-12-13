import { describe, expect, it } from 'vitest';
import type { Vec3, Vec3Mm } from '@3da/core';
import {
  collectUniversalSnapTargets,
  extractSolidSnapTargets,
  fitCircularEdgeInLocalPlane,
  fitRectangularFaceInLocalPlane,
  formatSnapCoords,
  queryUniversalSnap,
  type SnapSolidInput,
} from './index';

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function len(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

function buildCircleEdgeLoop(
  center: Vec3Mm,
  u: Vec3,
  v: Vec3,
  radius: number,
  segments = 32,
  sweepFrac = 1,
): {
  readonly points: Vec3Mm[];
  readonly edgePositionsMm: Float32Array;
  readonly vertexCount: number;
} {
  const closed = sweepFrac >= 0.999;
  const stepCount = closed ? segments : Math.max(8, Math.round(segments * sweepFrac));
  const points: Vec3Mm[] = [];
  for (let i = 0; i <= stepCount; i += 1) {
    const theta = (i / stepCount) * Math.PI * 2 * sweepFrac;
    const cu = Math.cos(theta) * radius;
    const sv = Math.sin(theta) * radius;
    points.push({
      x: center.x + u.x * cu + v.x * sv,
      y: center.y + u.y * cu + v.y * sv,
      z: center.z + u.z * cu + v.z * sv,
    });
  }
  const segPairs = new Float32Array(stepCount * 2 * 3);
  for (let i = 0; i < stepCount; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    if (!a || !b) continue;
    const o = i * 6;
    segPairs[o] = a.x;
    segPairs[o + 1] = a.y;
    segPairs[o + 2] = a.z;
    segPairs[o + 3] = b.x;
    segPairs[o + 4] = b.y;
    segPairs[o + 5] = b.z;
  }
  if (closed) points.pop();
  return { points, edgePositionsMm: segPairs, vertexCount: stepCount * 2 };
}

function buildBoxSolid(
  handleId: string,
  min: Vec3Mm,
  max: Vec3Mm,
  includeFaceCenters = true,
): SnapSolidInput {
  const cx = (min.x + max.x) * 0.5;
  const cy = (min.y + max.y) * 0.5;
  const cz = (min.z + max.z) * 0.5;
  const corners: Vec3Mm[] = [
    { x: min.x, y: min.y, z: min.z },
    { x: max.x, y: min.y, z: min.z },
    { x: max.x, y: max.y, z: min.z },
    { x: min.x, y: max.y, z: min.z },
    { x: min.x, y: min.y, z: max.z },
    { x: max.x, y: min.y, z: max.z },
    { x: max.x, y: max.y, z: max.z },
    { x: min.x, y: max.y, z: max.z },
  ];
  const positionsMm = new Float32Array(corners.flatMap((c) => [c.x, c.y, c.z]));
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 1, 2, 6, 1, 6, 5, 3, 0,
    4, 3, 4, 7,
  ]);
  const faceGroups = [0, 1, 2, 3, 4, 5].map((faceId) => ({
    faceId,
    start: faceId * 2,
    count: 2,
  }));
  const faceCentersMm = includeFaceCenters
    ? new Float32Array([
        cx,
        cy,
        min.z,
        cx,
        cy,
        max.z,
        cx,
        min.y,
        cz,
        cx,
        max.y,
        cz,
        max.x,
        cy,
        cz,
        min.x,
        cy,
        cz,
      ])
    : undefined;
  const c4 = corners[4] ?? min;
  const c5 = corners[5] ?? max;
  const edgePositionsMm = new Float32Array([c4.x, c4.y, c4.z, c5.x, c5.y, c5.z]);
  return {
    handleId,
    featureId: handleId,
    mesh: {
      positionsMm,
      indices,
      faceGroups,
      ...(faceCentersMm ? { faceCentersMm } : {}),
      edgePositionsMm,
      edgeGroups: [{ edgeId: 0, start: 0, count: 2 }],
    },
  };
}

describe('ref-center-snap engine', () => {
  it('fits upright circular edge loops with center and all 4 exact quadrants', () => {
    const center = { x: 10, y: -20, z: 30 };
    const radius = 25;
    const loop = buildCircleEdgeLoop(center, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, radius);
    const fitted = fitCircularEdgeInLocalPlane(loop.points, true);
    expect(fitted).not.toBeNull();
    if (!fitted) return;
    expect(fitted.centerMm.x).toBeCloseTo(center.x, 4);
    expect(fitted.centerMm.y).toBeCloseTo(center.y, 4);
    expect(fitted.centerMm.z).toBeCloseTo(center.z, 4);
    expect(fitted.radiusMm).toBeCloseTo(radius, 4);
    expect(fitted.quadrants).toHaveLength(4);
    for (const q of fitted.quadrants) {
      expect(q.worldMm.z).toBeCloseTo(center.z, 4);
      const dist = Math.hypot(
        q.worldMm.x - center.x,
        q.worldMm.y - center.y,
        q.worldMm.z - center.z,
      );
      expect(dist).toBeCloseTo(radius, 4);
    }
  });

  it('builds orthonormal local-plane quadrants for 45-degree, vertical, and underside tilted circles', () => {
    const inv = 1 / Math.sqrt(2);
    const orientations: readonly { readonly u: Vec3; readonly v: Vec3 }[] = [
      { u: { x: 1, y: 0, z: 0 }, v: { x: 0, y: inv, z: inv } },
      { u: { x: 1, y: 0, z: 0 }, v: { x: 0, y: 0, z: 1 } },
      { u: { x: 1, y: 0, z: 0 }, v: { x: 0, y: -1, z: 0 } },
    ];
    for (const ori of orientations) {
      const center = { x: 15, y: 25, z: 12 };
      const radius = 18;
      const loop = buildCircleEdgeLoop(center, ori.u, ori.v, radius);
      const fitted = fitCircularEdgeInLocalPlane(loop.points, true);
      expect(fitted).not.toBeNull();
      if (!fitted) continue;
      const { u, v, normal: n } = fitted;
      expect(len(u)).toBeCloseTo(1, 5);
      expect(len(v)).toBeCloseTo(1, 5);
      expect(len(n)).toBeCloseTo(1, 5);
      expect(Math.abs(dot(u, v))).toBeLessThan(1e-5);
      expect(Math.abs(dot(u, n))).toBeLessThan(1e-5);
      expect(Math.abs(dot(v, n))).toBeLessThan(1e-5);
      expect(fitted.quadrants).toHaveLength(4);
      for (const q of fitted.quadrants) {
        const rel = {
          x: q.worldMm.x - center.x,
          y: q.worldMm.y - center.y,
          z: q.worldMm.z - center.z,
        };
        expect(Math.abs(dot(rel, n))).toBeLessThan(1e-4);
        expect(len(rel)).toBeCloseTo(radius, 4);
      }
    }
  });

  it('emits only swept-in quadrants for an open 120-degree circular arc', () => {
    const center = { x: 0, y: 0, z: 0 };
    const loop = buildCircleEdgeLoop(
      center,
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
      20,
      48,
      1 / 3,
    );
    const fitted = fitCircularEdgeInLocalPlane(loop.points, false);
    expect(fitted).not.toBeNull();
    if (!fitted) return;
    const dirs = fitted.quadrants.map((q) => q.dir).sort();
    expect(dirs).toEqual(['right', 'top']);
  });

  it('extracts part center, face centers, and edge midpoints and caches via WeakMap', () => {
    const box = buildBoxSolid('box-1', { x: 0, y: 0, z: 0 }, { x: 40, y: 20, z: 10 });
    const first = extractSolidSnapTargets(box);
    const second = extractSolidSnapTargets(box);
    expect(first).toBe(second);

    const partCenters = first.filter((t) => t.kind === 'part-center');
    const faceCenters = first.filter((t) => t.kind === 'face-center');
    const midpoints = first.filter((t) => t.kind === 'edge-midpoint');
    expect(partCenters).toHaveLength(1);
    expect(partCenters[0]?.worldMm).toEqual({ x: 20, y: 10, z: 5 });
    expect(faceCenters).toHaveLength(6);
    expect(midpoints).toHaveLength(1);
    expect(midpoints[0]?.worldMm).toEqual({ x: 20, y: 0, z: 10 });

    const brepBox = buildBoxSolid('box-brep', { x: 0, y: 0, z: 0 }, { x: 40, y: 20, z: 10 }, false);
    const brepFaceCenters = extractSolidSnapTargets(brepBox).filter(
      (t) => t.kind === 'face-center',
    );
    expect(brepFaceCenters.map((f) => f.worldMm)).toEqual([
      { x: 20, y: 10, z: 0 },
      { x: 20, y: 10, z: 10 },
      { x: 20, y: 0, z: 5 },
      { x: 20, y: 20, z: 5 },
      { x: 40, y: 10, z: 5 },
      { x: 0, y: 10, z: 5 },
    ]);
  });

  it('applies priority tie-band and master enabled toggle cleanly', () => {
    const box = buildBoxSolid('box-2', { x: -10, y: -10, z: -10 }, { x: 10, y: 10, z: 10 });
    const loop = buildCircleEdgeLoop(
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
      15,
    );
    const circleSolid: SnapSolidInput = {
      handleId: 'cyl-1',
      featureId: 'cyl-1',
      mesh: {
        positionsMm: new Float32Array([15, 0, 0, 0, 15, 0, -15, 0, 0]),
        indices: new Uint32Array([0, 1, 2]),
        edgePositionsMm: loop.edgePositionsMm,
        edgeGroups: [{ edgeId: 10, start: 0, count: loop.vertexCount }],
      },
    };
    const solids = [box, circleSolid];
    const project = (pt: Vec3Mm) => ({
      x: 400 + pt.x * 5,
      y: 300 - pt.y * 5,
      visible: true,
    });
    const targets = collectUniversalSnapTargets(solids);
    expect(targets.some((t) => t.kind === 'circle-center')).toBe(true);
    expect(targets.some((t) => t.kind === 'part-center')).toBe(true);

    const matched = queryUniversalSnap({
      pointerPx: { x: 401.5, y: 300 },
      solids,
      projectWorldToScreen: project,
      enabled: true,
      displayUnit: 'mm',
      precision: 2,
    });
    expect(matched?.target.kind).toBe('circle-center');
    expect(formatSnapCoords({ x: 0, y: 0, z: 0 }, 'mm', 0.01)).toBe('0.00, 0.00, 0.00 mm');
    expect(formatSnapCoords({ x: 12.345, y: -5.5, z: 0 }, 'mm', 0.01)).toBe(
      '12.35, -5.50, 0.00 mm',
    );
    expect(formatSnapCoords({ x: 25.4, y: 0, z: 0 }, 'in', 0.001)).toBe('1.000, 0.000, 0.000 in');

    const disabled = queryUniversalSnap({
      pointerPx: { x: 401.5, y: 300 },
      solids,
      projectWorldToScreen: project,
      enabled: false,
    });
    expect(disabled).toBeNull();
  });

  it('extracts face-center and 4 coplanar rect-midpoint cross-section targets on upright and rotated boxes', () => {
    const box = buildBoxSolid('box-rect', { x: -20, y: -15, z: 0 }, { x: 20, y: 15, z: 40 });
    const targets = extractSolidSnapTargets(box);
    const rectMids = targets.filter((t) => t.kind === 'rect-midpoint');
    expect(rectMids).toHaveLength(24);
    const topFaceMids = rectMids.filter((t) => t.faceId === 1);
    expect(topFaceMids).toHaveLength(4);
    const topPt = topFaceMids.find((t) => t.quadrant === 'top');
    const rightPt = topFaceMids.find((t) => t.quadrant === 'right');
    const bottomPt = topFaceMids.find((t) => t.quadrant === 'bottom');
    const leftPt = topFaceMids.find((t) => t.quadrant === 'left');
    expect(topPt?.worldMm).toEqual({ x: 0, y: 15, z: 40 });
    expect(rightPt?.worldMm).toEqual({ x: 20, y: 0, z: 40 });
    expect(bottomPt?.worldMm).toEqual({ x: 0, y: -15, z: 40 });
    expect(leftPt?.worldMm).toEqual({ x: -20, y: 0, z: 40 });
    expect(topPt?.crossSection?.shape).toBe('rect');

    // Rotate rectangle 35 deg about Z in world space and verify midpoints follow rotated edges cleanly.
    const rad = (35 * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const rotPts = [
      { x: -20, y: -10, z: 10 },
      { x: 20, y: -10, z: 10 },
      { x: 20, y: 10, z: 10 },
      { x: -20, y: 10, z: 10 },
    ].map((p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c, z: p.z }));
    const rotPos = new Float32Array(rotPts.flatMap((p) => [p.x, p.y, p.z]));
    const rotIdx = new Uint32Array([0, 1, 2, 0, 2, 3]);
    const rotFit = fitRectangularFaceInLocalPlane(rotPos, rotIdx, 0, 2);
    expect(rotFit).not.toBeNull();
    if (!rotFit) return;
    expect(rotFit.centerMm.x).toBeCloseTo(0, 4);
    expect(rotFit.centerMm.y).toBeCloseTo(0, 4);
    expect(rotFit.centerMm.z).toBeCloseTo(10, 4);
    expect(Math.abs(dot(rotFit.u, rotFit.v))).toBeLessThan(1e-5);
    expect(rotFit.midpoints).toHaveLength(4);
    for (const m of rotFit.midpoints) {
      expect(m.worldMm.z).toBeCloseTo(10, 4);
    }

    // Camera-facing tie break chooses top (+Z) face over bottom (-Z) face when projected to the same pixel.
    const orthoProject = (pt: Vec3Mm) => ({
      x: 400 + pt.x * 5,
      y: 300 - pt.y * 5,
      visible: true,
    });
    const frontHit = queryUniversalSnap({
      pointerPx: { x: 400, y: 300 - 15 * 5 },
      solids: [box],
      projectWorldToScreen: orthoProject,
      enabled: true,
      cameraPositionMm: { x: 0, y: 0, z: 200 },
      cameraTargetMm: { x: 0, y: 0, z: 20 },
    });
    expect(frontHit?.target.kind).toBe('rect-midpoint');
    expect(frontHit?.target.worldMm.z).toBeCloseTo(40, 3);
  });

  it('rejects non-rectangular polygons and recovers outer rect perimeter on a plate with an inner hole', () => {
    // Pentagon (5 corners) -> null
    const pentPts: number[] = [];
    const pentIdx: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2;
      pentPts.push(Math.cos(a) * 15, Math.sin(a) * 15, 0);
    }
    pentIdx.push(0, 1, 2, 0, 2, 3, 0, 3, 4);
    expect(
      fitRectangularFaceInLocalPlane(new Float32Array(pentPts), new Uint32Array(pentIdx), 0, 3),
    ).toBeNull();

    // Outer 40x40 square + inner 4-vertex hole -> chained separately, largest area loop = 40x40!
    const platePts = new Float32Array([
      -20, -20, 0, 20, -20, 0, 20, 20, 0, -20, 20, 0, -5, -5, 0, 5, -5, 0, 5, 5, 0, -5, 5, 0,
    ]);
    const plateIdx = new Uint32Array([
      0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7,
    ]);
    const fittedPlate = fitRectangularFaceInLocalPlane(platePts, plateIdx, 0, 8);
    expect(fittedPlate).not.toBeNull();
    expect(fittedPlate?.halfU).toBeCloseTo(20, 3);
    expect(fittedPlate?.halfV).toBeCloseTo(20, 3);
  });
});
