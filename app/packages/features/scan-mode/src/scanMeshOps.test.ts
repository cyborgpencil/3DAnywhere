import { describe, expect, it } from 'vitest';
import {
  defeatureSelectedRegion,
  expandSelectionRings,
  smoothOpenBoundaryWithAnchors,
  suggestBoundaryCornerAnchors,
} from './scanDefeature';
import { concatAlignedScans, voxelRemeshScans } from './scanMergeRemesh';
import { buildPointCloudData } from './scanParsers';
import { mergeSegmentRegions, segmentMeshRegions, splitSegmentRegion } from './scanSegment';
import type { ScanMeshData } from './scanTypes';

function makeBoxMesh(size = 12, ox = 0, oy = 0, oz = 0): ScanMeshData {
  const s = size * 0.5;
  const pos = new Float32Array([
    -s + ox,
    -s + oy,
    -s + oz,
    s + ox,
    -s + oy,
    -s + oz,
    s + ox,
    s + oy,
    -s + oz,
    -s + ox,
    s + oy,
    -s + oz,
    -s + ox,
    -s + oy,
    s + oz,
    s + ox,
    -s + oy,
    s + oz,
    s + ox,
    s + oy,
    s + oz,
    -s + ox,
    s + oy,
    s + oz,
  ]);
  const idx = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 4, 7, 0, 7, 3, 1, 2,
    6, 1, 6, 5,
  ]);
  return { positions: pos, indices: idx };
}

function makeHollowCollar(outerR = 15, innerR = 8, height = 20, segs = 24): ScanMeshData {
  const pos: number[] = [];
  const idx: number[] = [];
  const addQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    const base = pos.length / 3;
    pos.push(
      a[0] ?? 0,
      a[1] ?? 0,
      a[2] ?? 0,
      b[0] ?? 0,
      b[1] ?? 0,
      b[2] ?? 0,
      c[0] ?? 0,
      c[1] ?? 0,
      c[2] ?? 0,
      d[0] ?? 0,
      d[1] ?? 0,
      d[2] ?? 0,
    );
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const ox0 = Math.cos(a0) * outerR;
    const oy0 = Math.sin(a0) * outerR;
    const ox1 = Math.cos(a1) * outerR;
    const oy1 = Math.sin(a1) * outerR;
    const ix0 = Math.cos(a0) * innerR;
    const iy0 = Math.sin(a0) * innerR;
    const ix1 = Math.cos(a1) * innerR;
    const iy1 = Math.sin(a1) * innerR;
    addQuad([ox0, oy0, 0], [ox1, oy1, 0], [ox1, oy1, height], [ox0, oy0, height]);
    addQuad([ix1, iy1, 0], [ix0, iy0, 0], [ix0, iy0, height], [ix1, iy1, height]);
    addQuad([ox0, oy0, height], [ox1, oy1, height], [ix1, iy1, height], [ix0, iy0, height]);
    addQuad([ix0, iy0, 0], [ix1, iy1, 0], [ox1, oy1, 0], [ox0, oy0, 0]);
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

function makeOpenRaggedSheet(): ScanMeshData {
  // 5x2 grid with bumped middle boundary vertex to verify anchor holding vs smoothing.
  const pos: number[] = [];
  const idx: number[] = [];
  for (let y = 0; y < 2; y += 1) {
    for (let x = 0; x < 5; x += 1) {
      const bump = y === 1 && x === 2 ? 4 : 0;
      pos.push(x * 5, y * 10 + bump, 0);
    }
  }
  for (let x = 0; x < 4; x += 1) {
    idx.push(x, x + 1, x + 6, x, x + 6, x + 5);
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

describe('scanMeshOps (Phase 6 P1: F1.6, F1.7, F1.8)', () => {
  it('F1.6 expands rings, de-features selected triangles with refill & fairing, and holds pinned boundary anchors', () => {
    const box = makeBoxMesh(12);
    const expanded0 = expandSelectionRings(box.indices, [0], 0);
    const expanded1 = expandSelectionRings(box.indices, [0], 1);
    expect(expanded0).toHaveLength(1);
    expect(expanded1.length).toBeGreaterThan(expanded0.length);

    const cloud = buildPointCloudData(box.positions, undefined, undefined, box);
    const df = defeatureSelectedRegion(cloud, [0], 0, 6);
    expect(df.removedTriangles).toBe(1);
    expect(df.filledHoles).toBeGreaterThanOrEqual(1);
    expect(df.cloud.mesh?.indices.length).toBeGreaterThan(0);

    const sheet = makeOpenRaggedSheet();
    const sheetCloud = buildPointCloudData(sheet.positions, undefined, undefined, sheet);
    const pins = suggestBoundaryCornerAnchors(sheetCloud, 2);
    expect(pins.length).toBeGreaterThan(0);
    const anchorIdx = 7; // bumped vertex (x=2, y=1)
    const heldBeforeY = sheet.positions[anchorIdx * 3 + 1];
    const held = smoothOpenBoundaryWithAnchors(sheetCloud, [anchorIdx], 6, 0.5);
    expect(held.smoothedVertices).toBeGreaterThan(0);
    expect(held.cloud.mesh?.positions[anchorIdx * 3 + 1]).toBeCloseTo(heldBeforeY ?? 0, 5);

    const moved = smoothOpenBoundaryWithAnchors(sheetCloud, [], 6, 0.5);
    expect(moved.cloud.mesh?.positions[anchorIdx * 3 + 1] ?? 0).toBeLessThan(heldBeforeY ?? 0);
  });

  it('F1.7 separates simple concatenation from volumetric SDF remesh fusion', () => {
    const a = makeBoxMesh(12, 0, 0, 0);
    const b = makeBoxMesh(12, 6, 0, 0);
    const concat = concatAlignedScans([
      { id: 's1', name: 'Front', mesh: a },
      { id: 's2', name: 'Back', mesh: b },
    ]);
    expect(concat.mode).toBe('concat');
    expect(concat.triangleCount).toBe(24);
    expect(concat.inputLayerCount).toBe(2);

    const remesh = voxelRemeshScans(
      [
        { id: 's1', name: 'Front', mesh: a },
        { id: 's2', name: 'Back', mesh: b },
      ],
      { preset: 'coarse' },
    );
    expect(remesh.mode).toBe('remesh');
    expect(remesh.triangleCount).toBeGreaterThan(24);
  });

  it('F1.8 segments flat and cylindrical regions and supports manual merge and split', () => {
    const box = makeBoxMesh(12);
    const boxSeg = segmentMeshRegions(box, 20);
    expect(boxSeg.regions.length).toBe(6);
    expect(boxSeg.regions.every((r) => r.kind === 'flat')).toBe(true);
    expect(boxSeg.vertexColors.length).toBe(box.positions.length);

    const merged = mergeSegmentRegions(box, boxSeg, [1, 2]);
    expect(merged.regions.length).toBe(5);

    const split = splitSegmentRegion(box, merged, 1, 15);
    expect(split.regions.length).toBe(6);

    const collar = makeHollowCollar();
    const collarSeg = segmentMeshRegions(collar, 25);
    expect(collarSeg.regions.some((r) => r.kind === 'cylindrical')).toBe(true);
  });
});
