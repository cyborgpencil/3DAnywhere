import { BufferAttribute, BufferGeometry, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { describe, expect, it } from 'vitest';
import { offsetAndThickenSurface } from './scanSurfaceThicken';
import type { ScanMeshData } from './scanTypes';

function makeCurvedPatch(nx = 10, ny = 10, span = 20): ScanMeshData {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let iy = 0; iy <= ny; iy += 1) {
    const y = (iy / ny - 0.5) * span;
    for (let ix = 0; ix <= nx; ix += 1) {
      const x = (ix / nx - 0.5) * span;
      const z = 2.0 * Math.exp(-(((x - 0.8) ** 2 + y ** 2) / 100));
      pos.push(x, y, z);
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

function makeAnnularOpenBorePatch(innerR = 8, outerR = 16, segs = 24): ScanMeshData {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < segs; i += 1) {
    const a = (i / segs) * Math.PI * 2;
    pos.push(Math.cos(a) * innerR, Math.sin(a) * innerR, 0);
    pos.push(Math.cos(a) * outerR, Math.sin(a) * outerR, 0);
  }
  for (let i = 0; i < segs; i += 1) {
    const next = (i + 1) % segs;
    const i0 = i * 2;
    const o0 = i * 2 + 1;
    const i1 = next * 2;
    const o1 = next * 2 + 1;
    idx.push(i0, o0, o1, i0, o1, i1);
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

describe('scanSurfaceThicken (F5.2)', () => {
  it('thickens a curved patch into a closed watertight manifold solid in all 3 directions', () => {
    const patch = makeCurvedPatch();
    for (const direction of ['outside', 'inside', 'both'] as const) {
      const res = offsetAndThickenSurface(patch, {
        offsetMm: 0.2,
        thicknessMm: 1.8,
        direction,
        smoothOffsetIters: 0,
      });
      expect(res.watertight).toBe(true);
      expect(res.boundaryEdgeCount).toBe(0);
      expect(res.nonManifoldEdgeCount).toBe(0);
      expect(res.invertedTriangleIndices.length).toBe(0);
      expect(res.volumeMm3).toBeGreaterThan(500);
      expect(res.minThicknessMm).toBeCloseTo(1.8, 1);
      expect(res.warning).toBeNull();
    }
  });

  it('closes an annular hollow patch watertight while keeping the center bore open (R23)', () => {
    const ring = makeAnnularOpenBorePatch(8, 16, 24);
    const res = offsetAndThickenSurface(ring, {
      offsetMm: 0,
      thicknessMm: 2.0,
      direction: 'outside',
      smoothOffsetIters: 0,
    });
    expect(res.watertight).toBe(true);
    expect(res.boundaryEdgeCount).toBe(0);
    expect(res.nonManifoldEdgeCount).toBe(0);
    expect(res.volumeMm3).toBeCloseTo(Math.PI * (16 * 16 - 8 * 8) * 2.0, -2);

    // Ray through the bore center must hit 0 triangles (confirming both ends stay open).
    const geom = new BufferGeometry();
    geom.setAttribute('position', new BufferAttribute(res.mesh.positions, 3));
    geom.setIndex(new BufferAttribute(res.mesh.indices, 1));
    const bvh = new MeshBVH(geom);
    const hit = bvh.raycastFirst(new Ray(new Vector3(0, 0, 20), new Vector3(0, 0, -1)), 2);
    expect(hit).toBeNull();
  });

  it('flags inverted triangles when an extreme inward offset folds a concave region', () => {
    const tightDome = makeCurvedPatch(14, 14, 10);
    const res = offsetAndThickenSurface(tightDome, {
      offsetMm: -25,
      thicknessMm: 2.0,
      direction: 'inside',
      smoothOffsetIters: 0,
    });
    expect(res.invertedTriangleIndices.length).toBeGreaterThan(0);
    expect(res.warning).toMatch(/inverted|self-intersecting/i);
  });
});
