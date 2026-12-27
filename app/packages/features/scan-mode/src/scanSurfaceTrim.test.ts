import { describe, expect, it } from 'vitest';
import { fitOrganicSurfacePatch } from './scanSurfaceFit';
import {
  checkPolygonSelfIntersection2D,
  moveSurfaceBoundaryPoint,
  smoothBoundaryLoopOnSurface,
  trimSurfaceByLoop3D,
  trimSurfaceByPlane,
} from './scanSurfaceTrim';
import type { ScanMeshData } from './scanTypes';

function makeFlatWavePatch(nx = 14, ny = 14, span = 30): ScanMeshData {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let iy = 0; iy <= ny; iy += 1) {
    const y = (iy / ny - 0.5) * span;
    for (let ix = 0; ix <= nx; ix += 1) {
      const x = (ix / nx - 0.5) * span;
      pos.push(x, y, 2 * Math.sin(x * 0.15));
    }
  }
  const stride = nx + 1;
  for (let iy = 0; iy < ny; iy += 1) {
    for (let ix = 0; ix < nx; ix += 1) {
      const a = iy * stride + ix;
      idx.push(a, a + 1, a + stride + 1, a, a + stride + 1, a + stride);
    }
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

function meshAreaMm2(positions: Float32Array, indices: Uint32Array): number {
  let area = 0;
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = (indices[i] ?? 0) * 3;
    const b = (indices[i + 1] ?? 0) * 3;
    const c = (indices[i + 2] ?? 0) * 3;
    const ax = (positions[b] ?? 0) - (positions[a] ?? 0);
    const ay = (positions[b + 1] ?? 0) - (positions[a + 1] ?? 0);
    const az = (positions[b + 2] ?? 0) - (positions[a + 2] ?? 0);
    const bx = (positions[c] ?? 0) - (positions[a] ?? 0);
    const by = (positions[c + 1] ?? 0) - (positions[a + 1] ?? 0);
    const bz = (positions[c + 2] ?? 0) - (positions[a + 2] ?? 0);
    area += 0.5 * Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
  }
  return area;
}

describe('scanSurfaceTrim (F4.3)', () => {
  it('trims inside and outside a closed 3D sketch loop and keeps boundary loops clean', () => {
    const surf = fitOrganicSurfacePatch({
      mesh: makeFlatWavePatch(),
      smoothness: 15,
      autoFit: false,
      extensionPct: 10,
      tessU: 16,
      tessV: 16,
    });
    const loop = [
      { x: -6, y: -6, z: 0 },
      { x: 6, y: -6, z: 0 },
      { x: 6, y: 6, z: 0 },
      { x: -6, y: 6, z: 0 },
    ];
    const origArea = meshAreaMm2(surf.mesh.positions, surf.mesh.indices);
    const inside = trimSurfaceByLoop3D(surf, loop, { keepSide: 'inside', smoothBoundaryIters: 2 });
    const outside = trimSurfaceByLoop3D(surf, loop, { keepSide: 'outside' });
    const insideArea = meshAreaMm2(inside.mesh.positions, inside.mesh.indices);
    const outsideArea = meshAreaMm2(outside.mesh.positions, outside.mesh.indices);
    expect(inside.selfIntersecting).toBe(false);
    expect(inside.warning).toBeNull();
    expect(inside.triangleCount).toBeGreaterThan(0);
    expect(outside.triangleCount).toBeGreaterThan(0);
    expect(insideArea).toBeLessThan(origArea);
    expect(outsideArea).toBeLessThan(origArea);
    expect(insideArea + outsideArea).toBeCloseTo(origArea, 0);
    expect(inside.boundaryLoops3D.length).toBeGreaterThanOrEqual(1);
  });

  it('rejects self-intersecting trim loops while preserving the original surface', () => {
    expect(
      checkPolygonSelfIntersection2D([
        { x: 0, y: 0 },
        { x: 10, y: 10 },
        { x: 10, y: 0 },
        { x: 0, y: 10 },
      ]),
    ).toBe(true);
    const surf = fitOrganicSurfacePatch({
      mesh: makeFlatWavePatch(),
      smoothness: 20,
      tessU: 10,
      tessV: 10,
    });
    const bowtie = [
      { x: -5, y: -5, z: 0 },
      { x: 5, y: 5, z: 0 },
      { x: 5, y: -5, z: 0 },
      { x: -5, y: 5, z: 0 },
    ];
    const res = trimSurfaceByLoop3D(surf, bowtie, { keepSide: 'inside' });
    expect(res.selfIntersecting).toBe(true);
    expect(res.warning).toBeTruthy();
    expect(res.triangleCount).toBe(surf.triangleCount);
  });

  it('supports plane trimming and anchor-pinned boundary smoothing/editing', () => {
    const surf = fitOrganicSurfacePatch({
      mesh: makeFlatWavePatch(),
      smoothness: 20,
      tessU: 12,
      tessV: 12,
    });
    const clipped = trimSurfaceByPlane(surf, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, true);
    expect(clipped.warning).toBeNull();
    expect(clipped.triangleCount).toBeLessThan(surf.triangleCount);

    const anchorLoop = [
      { x: -6, y: -6, z: 0 },
      { x: 0, y: -5, z: 0 },
      { x: 6, y: -6, z: 0 },
      { x: 6, y: 6, z: 0 },
    ];
    const smoothed = smoothBoundaryLoopOnSurface(anchorLoop, surf.grid, 3, [0, 2]);
    expect(smoothed[0]?.x).toBeCloseTo(-6, 4);
    expect(smoothed[2]?.x).toBeCloseTo(6, 4);
    const moved = moveSurfaceBoundaryPoint(anchorLoop, 1, { x: 1, y: -8, z: 0 }, surf.grid);
    expect(moved[1]?.y).toBeCloseTo(-8, 1);
  });
});
