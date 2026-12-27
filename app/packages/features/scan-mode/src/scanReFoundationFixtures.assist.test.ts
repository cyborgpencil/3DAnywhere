import { describe, expect, it } from 'vitest';
import { SCAN_MAX_DISPLAY_POINTS, type ScanUnit } from '@3da/core';
import { buildPointCloudData, parseScanBytes } from './scanParsers';
import { decodeScanBinary, encodeScanBinary } from './scanTypes';

type Vec3Tuple = readonly [number, number, number];
type TriTuple = readonly [number, number, number];

type IndexedFixtureMesh = {
  readonly vertices: readonly Vec3Tuple[];
  readonly triangles: readonly TriTuple[];
};

const UNIT_SCALE_MM: Readonly<Record<ScanUnit, number>> = {
  mm: 1,
  cm: 10,
  m: 1000,
  in: 25.4,
};

function encodeAscii(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/** Builds a watertight hollow collar mesh centered on the Z axis (open through-bore). */
function buildHollowCollarMesh(
  outerDiameterMm = 40,
  innerDiameterMm = 24,
  heightMm = 20,
  segments = 32,
): IndexedFixtureMesh {
  const rOut = outerDiameterMm * 0.5;
  const rIn = innerDiameterMm * 0.5;
  const vertices: Vec3Tuple[] = [];
  const triangles: TriTuple[] = [];

  for (let i = 0; i < segments; i += 1) {
    const theta = (i / segments) * Math.PI * 2;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    vertices.push([rOut * c, rOut * s, 0]);
    vertices.push([rOut * c, rOut * s, heightMm]);
    vertices.push([rIn * c, rIn * s, 0]);
    vertices.push([rIn * c, rIn * s, heightMm]);
  }

  for (let i = 0; i < segments; i += 1) {
    const n = (i + 1) % segments;
    const ob = i * 4;
    const ot = ob + 1;
    const ib = ob + 2;
    const it = ob + 3;
    const nob = n * 4;
    const not = nob + 1;
    const nib = nob + 2;
    const nit = nob + 3;
    // Outer wall (outward normal)
    triangles.push([ob, nob, not], [ob, not, ot]);
    // Inner bore wall (inward toward Z axis)
    triangles.push([ib, it, nit], [ib, nit, nib]);
    // Top annulus (normal +Z)
    triangles.push([ot, not, nit], [ot, nit, it]);
    // Bottom annulus (normal -Z)
    triangles.push([ob, ib, nib], [ob, nib, nob]);
  }

  return { vertices, triangles };
}

function edgeStats(mesh: IndexedFixtureMesh): {
  readonly openEdges: number;
  readonly nonManifoldEdges: number;
  readonly signedVolumeMm3: number;
} {
  const directed = new Map<string, number>();
  let signedVol6 = 0;

  for (const [a, b, c] of mesh.triangles) {
    const va = mesh.vertices[a]!;
    const vb = mesh.vertices[b]!;
    const vc = mesh.vertices[c]!;
    const cx = vb[1] * vc[2] - vb[2] * vc[1];
    const cy = vb[2] * vc[0] - vb[0] * vc[2];
    const cz = vb[0] * vc[1] - vb[1] * vc[0];
    signedVol6 += va[0] * cx + va[1] * cy + va[2] * cz;

    const pairs: readonly (readonly [number, number])[] = [
      [a, b],
      [b, c],
      [c, a],
    ];
    for (const [u, v] of pairs) {
      const key = `${String(u)}:${String(v)}`;
      directed.set(key, (directed.get(key) ?? 0) + 1);
    }
  }

  let openEdges = 0;
  let nonManifoldEdges = 0;
  for (const [key, count] of directed.entries()) {
    const [u, v] = key.split(':');
    const rev = directed.get(`${v}:${u}`) ?? 0;
    if (count > 1) nonManifoldEdges += 1;
    if (rev === 0) openEdges += 1;
  }

  return { openEdges, nonManifoldEdges, signedVolumeMm3: signedVol6 / 6 };
}

/** Tests whether a vertical ray at (rx, ry) traveling +Z hits any triangle in the mesh. */
function countAxialRayHitsZ(mesh: IndexedFixtureMesh, rx: number, ry: number): number {
  let hits = 0;
  for (const [a, b, c] of mesh.triangles) {
    const va = mesh.vertices[a]!;
    const vb = mesh.vertices[b]!;
    const vc = mesh.vertices[c]!;
    const e1x = vb[0] - va[0];
    const e1y = vb[1] - va[1];
    const e1z = vb[2] - va[2];
    const e2x = vc[0] - va[0];
    const e2y = vc[1] - va[1];
    const e2z = vc[2] - va[2];
    // Ray direction d = (0, 0, 1) => h = d x e2 = (-e2y, e2x, 0)
    const det = e1x * -e2y + e1y * e2x;
    if (Math.abs(det) < 1e-9) continue;
    const invDet = 1 / det;
    const sx = rx - va[0];
    const sy = ry - va[1];
    const sz = -10 - va[2];
    const u = invDet * (sx * -e2y + sy * e2x);
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y;
    const qy = sz * e1x - sx * e1z;
    const qz = sx * e1y - sy * e1x;
    const v = invDet * qz;
    if (v < 0 || u + v > 1) continue;
    const t = invDet * (e2x * qx + e2y * qy + e2z * qz);
    if (t > 1e-6) hits += 1;
  }
  return hits;
}

/** Builds an open curved saddle patch Wavefront OBJ with normals and quad faces. */
function buildCurvedPadObj(nx = 6, ny = 4, widthMm = 30, depthMm = 20): string {
  const lines: string[] = ['# Generic open curved saddle patch'];
  for (let iy = 0; iy <= ny; iy += 1) {
    const v = iy / ny - 0.5;
    const y = v * depthMm;
    for (let ix = 0; ix <= nx; ix += 1) {
      const u = ix / nx - 0.5;
      const x = u * widthMm;
      const z = 4 * u * u - 2.5 * v * v;
      const dzdx = (8 * u) / widthMm;
      const dzdy = (-5 * v) / depthMm;
      const len = Math.hypot(-dzdx, -dzdy, 1) || 1;
      lines.push(`v ${x.toFixed(4)} ${y.toFixed(4)} ${z.toFixed(4)}`);
      lines.push(`vn ${(-dzdx / len).toFixed(5)} ${(-dzdy / len).toFixed(5)} ${(1 / len).toFixed(5)}`);
    }
  }
  const stride = nx + 1;
  for (let iy = 0; iy < ny; iy += 1) {
    for (let ix = 0; ix < nx; ix += 1) {
      const i0 = iy * stride + ix + 1;
      const i1 = i0 + 1;
      const i2 = i0 + stride + 1;
      const i3 = i0 + stride;
      lines.push(`f ${i0}//${i0} ${i1}//${i1} ${i2}//${i2} ${i3}//${i3}`);
    }
  }
  return lines.join('\n');
}

/** Builds a minimal ASCII mesh PLY with normals, RGB vertex colors, and triangle faces. */
function buildBossPlatePly(): string {
  return [
    'ply',
    'format ascii 1.0',
    'element vertex 8',
    'property float x',
    'property float y',
    'property float z',
    'property float nx',
    'property float ny',
    'property float nz',
    'property uchar red',
    'property uchar green',
    'property uchar blue',
    'element face 12',
    'property list uchar int vertex_indices',
    'end_header',
    '0 0 0 0 0 -1 46 196 198',
    '30 0 0 0 0 -1 46 196 198',
    '30 20 0 0 0 -1 46 196 198',
    '0 20 0 0 0 -1 46 196 198',
    '0 0 6 0 0 1 255 159 28',
    '30 0 6 0 0 1 255 159 28',
    '30 20 6 0 0 1 255 159 28',
    '0 20 6 0 0 1 255 159 28',
    '3 0 2 1',
    '3 0 3 2',
    '3 4 5 6',
    '3 4 6 7',
    '3 0 1 5',
    '3 0 5 4',
    '3 1 2 6',
    '3 1 6 5',
    '3 2 3 7',
    '3 2 7 6',
    '3 3 0 4',
    '3 3 4 7',
  ].join('\n');
}

describe('generic reverse-engineering foundation fixtures', () => {
  it('verifies hollow collar watertightness, volume, and unobstructed open bore (R23)', () => {
    const collar = buildHollowCollarMesh(40, 24, 20, 32);
    expect(collar.triangles.length).toBe(256);

    const stats = edgeStats(collar);
    expect(stats.openEdges).toBe(0);
    expect(stats.nonManifoldEdges).toBe(0);

    // Analytic annulus volume for a 32-gon approximation of OD 40 / ID 24 / H 20
    const expectedVol = Math.PI * (20 * 20 - 12 * 12) * 20;
    expect(stats.signedVolumeMm3).toBeGreaterThan(expectedVol * 0.99);
    expect(stats.signedVolumeMm3).toBeLessThan(expectedVol * 1.01);

    // 3x3 axial ray grid inside r <= 9 mm (well inside inner radius 12 mm)
    let totalHits = 0;
    for (const rx of [-6, 0, 6]) {
      for (const ry of [-6, 0, 6]) {
        totalHits += countAxialRayHitsZ(collar, rx, ry);
      }
    }
    expect(totalHits).toBe(0);
  });

  it('parses an open curved OBJ patch across mm/cm/m/in with exact unit scaling and quad triangulation', () => {
    const objBytes = encodeAscii(buildCurvedPadObj(6, 4, 30, 20));
    const units: readonly ScanUnit[] = ['mm', 'cm', 'm', 'in'];

    for (const unit of units) {
      const parsed = parseScanBytes('curved-pad.obj', objBytes, unit);
      const scale = UNIT_SCALE_MM[unit];
      expect(parsed.format).toBe('obj');
      expect(parsed.sourceUnits).toBe(unit);
      expect(parsed.cloud.pointCount).toBe(35);
      expect(parsed.cloud.mesh?.indices.length).toBe(6 * 4 * 2 * 3);
      expect(parsed.cloud.normals?.length).toBe(35 * 3);
      expect(parsed.cloud.boundsMm.minX).toBeCloseTo(-15 * scale, 2);
      expect(parsed.cloud.boundsMm.maxX).toBeCloseTo(15 * scale, 2);
      expect(parsed.cloud.boundsMm.minY).toBeCloseTo(-10 * scale, 2);
      expect(parsed.cloud.boundsMm.maxY).toBeCloseTo(10 * scale, 2);
    }
  });

  it('parses colored mesh PLY and round-trips positions, normals, colors, and topology via binary payload', () => {
    const parsed = parseScanBytes('boss-plate-mesh.ply', encodeAscii(buildBossPlatePly()), 'mm');
    expect(parsed.format).toBe('ply');
    expect(parsed.cloud.pointCount).toBe(8);
    expect(parsed.cloud.normals?.length).toBe(24);
    expect(parsed.cloud.colors?.length).toBe(24);
    expect(parsed.cloud.mesh?.indices.length).toBe(36);
    expect(parsed.cloud.colors?.[0]).toBe(46);
    expect(parsed.cloud.colors?.[21]).toBe(255);
    expect(parsed.cloud.colors?.[22]).toBe(159);
    expect(parsed.cloud.colors?.[23]).toBe(28);

    const encoded = encodeScanBinary(parsed.cloud);
    const decoded = decodeScanBinary(encoded);
    expect(decoded.positions).toEqual(parsed.cloud.positions);
    expect(decoded.normals).toEqual(parsed.cloud.normals);
    expect(decoded.colors).toEqual(parsed.cloud.colors);
    expect(decoded.mesh?.positions).toEqual(parsed.cloud.mesh?.positions);
    expect(decoded.mesh?.indices).toEqual(parsed.cloud.mesh?.indices);
  });

  it('enforces the display LOD stride cap above 500k points while preserving exact bounds', () => {
    const pointCount = 550_000;
    const positions = new Float32Array(pointCount * 3);
    for (let i = 0; i < pointCount; i += 1) {
      const o = i * 3;
      positions[o] = (i % 1000) * 0.1 - 50;
      positions[o + 1] = Math.floor(i / 1000) * 0.1;
      positions[o + 2] = i === pointCount - 1 ? 12.5 : 0;
    }

    const cloud = buildPointCloudData(positions);
    expect(cloud.pointCount).toBe(pointCount);
    expect(cloud.displayedPositions.length / 3).toBeLessThanOrEqual(SCAN_MAX_DISPLAY_POINTS);
    expect(cloud.displayedPositions.length / 3).toBeGreaterThan(0);
    expect(cloud.boundsMm.minX).toBeCloseTo(-50, 4);
    expect(cloud.boundsMm.maxX).toBeCloseTo(49.9, 4);
    expect(cloud.boundsMm.minY).toBeCloseTo(0, 4);
    expect(cloud.boundsMm.maxY).toBeCloseTo(54.9, 4);
    expect(cloud.boundsMm.minZ).toBeCloseTo(0, 4);
    expect(cloud.boundsMm.maxZ).toBeCloseTo(12.5, 4);
  });
});
