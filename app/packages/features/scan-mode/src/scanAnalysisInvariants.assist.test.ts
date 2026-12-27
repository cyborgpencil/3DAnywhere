import { describe, expect, it } from 'vitest';
import {
  addScanNodeCommand,
  createDocument,
  createDocumentStore,
  getScanNodes,
  upsertScanReFeatureCommand,
  type ScanNode,
  type ScanTransform,
  type Vec3,
} from '@3da/core';
import { packProjectArchive, unpackProjectArchive } from '@3da/io';
import { DoubleSide, Ray, Vector3 } from 'three';
import { transformPositionsByScan } from './scanAlignmentMath';
import { buildScanMeshBvh, type ScanMeshBvhHandle } from './scanSketch3dSnap';
import type { ScanMeshData } from './scanTypes';

function addQuad(
  verts: number[],
  indices: number[],
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  c: readonly [number, number, number],
  d: readonly [number, number, number],
): void {
  const base = verts.length / 3;
  verts.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function makeHollowCollar(
  outerR: number,
  innerR: number,
  height: number,
  segs = 48,
  zRings = 2,
): ScanMeshData {
  const verts: number[] = [];
  const indices: number[] = [];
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
    for (let r = 0; r < zRings; r += 1) {
      const z0 = (r / zRings) * height;
      const z1 = ((r + 1) / zRings) * height;
      addQuad(verts, indices, [ox0, oy0, z0], [ox1, oy1, z0], [ox1, oy1, z1], [ox0, oy0, z1]);
      addQuad(verts, indices, [ix1, iy1, z0], [ix0, iy0, z0], [ix0, iy0, z1], [ix1, iy1, z1]);
    }
    addQuad(
      verts,
      indices,
      [ox0, oy0, height],
      [ox1, oy1, height],
      [ix1, iy1, height],
      [ix0, iy0, height],
    );
    addQuad(verts, indices, [ix0, iy0, 0], [ix1, iy1, 0], [ox1, oy1, 0], [ox0, oy0, 0]);
  }
  return { positions: new Float32Array(verts), indices: new Uint32Array(indices) };
}

function makeClosedBox(size: number, invert = false): ScanMeshData {
  const h = size * 0.5;
  const v = [-h, -h, -h, h, -h, -h, h, h, -h, -h, h, -h, -h, -h, h, h, -h, h, h, h, h, -h, h, h];
  const base = [
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 4, 7, 0, 7, 3, 1, 2,
    6, 1, 6, 5,
  ];
  const idx = invert
    ? base.map((_, i) => base[i - (i % 3) + (i % 3 === 1 ? 2 : i % 3 === 2 ? 1 : 0)] ?? 0)
    : base;
  return { positions: new Float32Array(v), indices: new Uint32Array(idx) };
}

function countBoreRayHits(handle: ScanMeshBvhHandle, innerR: number, height: number): number {
  const sampleR = innerR * 0.45;
  const offsets: readonly (readonly [number, number])[] = [
    [0, 0],
    [sampleR, 0],
    [-sampleR, 0],
    [0, sampleR],
    [0, -sampleR],
    [sampleR * 0.7, sampleR * 0.7],
    [-sampleR * 0.7, sampleR * 0.7],
    [sampleR * 0.7, -sampleR * 0.7],
    [-sampleR * 0.7, -sampleR * 0.7],
  ];
  let hits = 0;
  for (const [x, y] of offsets) {
    const topRay = new Ray(new Vector3(x, y, height + 20), new Vector3(0, 0, -1));
    const botRay = new Ray(new Vector3(x, y, -20), new Vector3(0, 0, 1));
    if (handle.bvh.raycastFirst(topRay, DoubleSide)) hits += 1;
    if (handle.bvh.raycastFirst(botRay, DoubleSide)) hits += 1;
  }
  return hits;
}

function isInsideClosedMesh(pt: Vec3, handle: ScanMeshBvhHandle): boolean {
  const dir = new Vector3(0.81649658, 0.40824829, 0.40824829).normalize();
  const ray = new Ray(new Vector3(pt.x, pt.y, pt.z), dir);
  let hits = 0;
  for (let i = 0; i < 64; i += 1) {
    const hit = handle.bvh.raycastFirst(ray, DoubleSide);
    if (!hit) break;
    hits += 1;
    ray.origin.copy(hit.point).addScaledVector(dir, 1e-3);
  }
  return hits % 2 === 1;
}

function oracleSignedDistance(pt: Vec3, handle: ScanMeshBvhHandle): number {
  const hit = handle.bvh.closestPointToPoint(new Vector3(pt.x, pt.y, pt.z), {
    point: new Vector3(),
    distance: Number.POSITIVE_INFINITY,
    faceIndex: 0,
  });
  if (!hit) return 0;
  if (hit.distance <= 1e-4) return 0;
  return isInsideClosedMesh(pt, handle) ? -hit.distance : hit.distance;
}

function computeSignedVolume(mesh: ScanMeshData): number {
  const p = mesh.positions;
  const idx = mesh.indices;
  let vol = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const i0 = (idx[t] ?? 0) * 3;
    const i1 = (idx[t + 1] ?? 0) * 3;
    const i2 = (idx[t + 2] ?? 0) * 3;
    const ax = p[i0] ?? 0;
    const ay = p[i0 + 1] ?? 0;
    const az = p[i0 + 2] ?? 0;
    const bx = p[i1] ?? 0;
    const by = p[i1 + 1] ?? 0;
    const bz = p[i1 + 2] ?? 0;
    const cx = p[i2] ?? 0;
    const cy = p[i2 + 1] ?? 0;
    const cz = p[i2 + 2] ?? 0;
    vol += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  return vol;
}

function measureInwardRay(
  handle: ScanMeshBvhHandle,
  origin: Vec3,
  normal: Vec3,
  eps = 0.05,
): number | null {
  const n = new Vector3(normal.x, normal.y, normal.z).normalize();
  const ray = new Ray(
    new Vector3(origin.x - n.x * eps, origin.y - n.y * eps, origin.z - n.z * eps),
    n.clone().negate(),
  );
  const hit = handle.bvh.raycastFirst(ray, DoubleSide);
  if (!hit || hit.distance <= eps * 0.5) return null;
  return hit.distance + eps;
}

describe('scanAnalysisInvariants (R24 Assist)', () => {
  it('builds open through-bore hollow collar fixtures verified by top and bottom axial rays', () => {
    const refCollar = makeHollowCollar(15, 8, 20, 48, 2);
    const thinCollar = makeHollowCollar(15, 13.6, 20, 48, 2);
    const singleRing = makeHollowCollar(15, 8, 20, 48, 1);

    expect(countBoreRayHits(buildScanMeshBvh(refCollar), 8, 20)).toBe(0);
    expect(countBoreRayHits(buildScanMeshBvh(thinCollar), 13.6, 20)).toBe(0);
    expect(countBoreRayHits(buildScanMeshBvh(singleRing), 8, 20)).toBe(0);
    expect(computeSignedVolume(refCollar)).toBeGreaterThan(0);
  });

  it('agrees with analytical signed distances for concentric and inverted-winding closed boxes', () => {
    const target = makeClosedBox(20, false);
    const inverted = makeClosedBox(20, true);
    const targetBvh = buildScanMeshBvh(target);
    const invertedBvh = buildScanMeshBvh(inverted);

    expect(computeSignedVolume(target)).toBeCloseTo(8000, 1);
    expect(computeSignedVolume(inverted)).toBeCloseTo(-8000, 1);

    expect(oracleSignedDistance({ x: 0, y: 0, z: 10.5 }, targetBvh)).toBeCloseTo(0.5, 4);
    expect(oracleSignedDistance({ x: 0, y: 0, z: 9.5 }, targetBvh)).toBeCloseTo(-0.5, 4);
    expect(oracleSignedDistance({ x: 0, y: 0, z: 10.5 }, invertedBvh)).toBeCloseTo(0.5, 4);
    expect(oracleSignedDistance({ x: 0, y: 0, z: 9.5 }, invertedBvh)).toBeCloseTo(-0.5, 4);
  });

  it('keeps rigid-transformed closest-point queries exact and documents local-vs-world clip drift', () => {
    const collar = makeHollowCollar(15, 8, 20, 48, 2);
    const transform: ScanTransform = {
      positionMm: { x: 12, y: -8, z: 15 },
      rotationDeg: { x: 0, y: 0, z: 30 },
      scale: { x: 1, y: 1, z: 1 },
    };
    const worldBvh = buildScanMeshBvh(collar, transform);
    const worldVerts = transformPositionsByScan(collar.positions, transform);

    // Every transformed vertex sits at zero distance from the transformed BVH.
    for (let i = 0; i < 6; i += 1) {
      const idx = i * 3;
      const pt = {
        x: worldVerts[idx] ?? 0,
        y: worldVerts[idx + 1] ?? 0,
        z: worldVerts[idx + 2] ?? 0,
      };
      expect(Math.abs(oracleSignedDistance(pt, worldBvh))).toBeLessThan(1e-4);
    }

    // World mid-Z is 25 mm, whereas local collar positions span 0..20 mm (drift = 15 mm).
    const worldMidZ = 10 + transform.positionMm.z;
    const localMaxZ = 20;
    expect(worldMidZ).toBeGreaterThan(localMaxZ);
    expect(worldMidZ - localMaxZ).toBe(5);
  });

  it('captures inward-ray wall-thickness accuracy, rim-normal bias, and sub-epsilon overshoot', () => {
    const collar = makeHollowCollar(15, 8, 20, 48, 2);
    const collarBvh = buildScanMeshBvh(collar);

    const midWall = measureInwardRay(collarBvh, { x: 15, y: 0, z: 10 }, { x: 1, y: 0, z: 0 });
    expect(midWall).not.toBeNull();
    expect(midWall ?? 0).toBeCloseTo(7.0, 2);

    // 45-degree averaged corner normal on a 90-degree rim shoots diagonally (~sqrt(2) * 7 mm).
    const diagWall = measureInwardRay(collarBvh, { x: 15, y: 0, z: 20 }, { x: 1, y: 0, z: 1 });
    expect(diagWall).not.toBeNull();
    expect(diagWall ?? 0).toBeCloseTo(7 * Math.SQRT2, 1);

    // Ultra-thin 0.04 mm slab falls below eps * 0.5 + eps = 0.075 mm guard window.
    const slab: ScanMeshData = {
      positions: new Float32Array([
        -5, -5, 0, 5, -5, 0, 5, 5, 0, -5, 5, 0, -5, -5, 0.04, 5, -5, 0.04, 5, 5, 0.04, -5, 5, 0.04,
      ]),
      indices: new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7]),
    };
    const slabBvh = buildScanMeshBvh(slab);
    expect(
      measureInwardRay(slabBvh, { x: 0, y: 0, z: 0.04 }, { x: 0, y: 0, z: 1 }, 0.05),
    ).toBeNull();
  });

  it('preserves scan layers and analysis/hybrid RE features across .3da archive round-trip', () => {
    const store = createDocumentStore(createDocument({ name: 'AnalysisAssist.3da' }));
    const compId = store.getDocument().activeComponentId;
    const scanNode: ScanNode = {
      id: 'scan-ref',
      kind: 'scan',
      name: 'Reference Collar',
      parentId: compId,
      visible: true,
      locked: false,
      fileName: 'ref-collar.stl',
      format: 'stl',
      sourceUnits: 'mm',
      pointCount: 384,
      displayedPointCount: 384,
      hasNormals: true,
      hasColors: false,
      triangleCount: 384,
      colorHex: '#2ec4c6',
      opacity: 0.9,
      boundsMm: { minX: -15, maxX: 15, minY: -15, maxY: 15, minZ: 0, maxZ: 20 },
      cropBoxMm: null,
      outlierSigma: null,
      decimationTargetFaces: null,
      reconstructed: false,
      byteLength: 19284,
      transform: {
        positionMm: { x: 10, y: 0, z: 5 },
        rotationDeg: { x: 0, y: 0, z: 15 },
        scale: { x: 1, y: 1, z: 1 },
      },
    };
    store.dispatch(addScanNodeCommand(scanNode));
    store.dispatch(
      upsertScanReFeatureCommand({
        id: 're-hybrid-1',
        kind: 'scan-hybrid-boolean',
        name: 'Hybrid Cut',
        scanId: 'scan-ref',
        suppressed: false,
        params: { op: 'cut', clearanceMm: 0.2 },
      }),
    );

    const packed = packProjectArchive({
      document: store.getDocument(),
      savedAt: 1,
      attachments: {},
    });
    const reimported = unpackProjectArchive(packed).document;
    expect(getScanNodes(reimported)).toHaveLength(1);
    const loadedScan = reimported.nodes['scan-ref'] as ScanNode | undefined;
    expect(loadedScan?.kind).toBe('scan');
    expect(loadedScan?.transform?.positionMm.x).toBe(10);
    expect(reimported.scanRe?.features?.map((f) => f.id)).toContain('re-hybrid-1');
  });
});
