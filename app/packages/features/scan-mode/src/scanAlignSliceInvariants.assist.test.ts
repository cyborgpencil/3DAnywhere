import { describe, expect, it } from 'vitest';
import {
  addScanNodeCommand,
  createDocument,
  createDocumentStore,
  getScanNodes,
  updateScanNodeCommand,
  type PlaneNode,
  type ScanNode,
  type SketchNode,
  type Vec3,
} from '@3da/core';
import { packProjectArchive, unpackProjectArchive } from '@3da/io';
import { stripReferenceScansFromDocument } from '../../../app/src/files/stripReferenceScans';
import { buildPointCloudData, scalePointCloudData } from './scanParsers';
import { buildSliceSketchCommands, computeSectionSlice } from './scanSlice';
import type { ScanMeshData, ScanPointCloudData } from './scanTypes';

const OUTER_R = 14;
const INNER_R = 8;
const HEIGHT = 20;
const SEGMENTS = 32;

function buildHollowCollarMesh(): ScanMeshData {
  const positions: number[] = [];
  const indices: number[] = [];
  const pushRing = (r: number, z: number): number => {
    const base = positions.length / 3;
    for (let i = 0; i < SEGMENTS; i += 1) {
      const a = (i / SEGMENTS) * Math.PI * 2;
      positions.push(Math.cos(a) * r, Math.sin(a) * r, z);
    }
    return base;
  };
  const outerBot = pushRing(OUTER_R, 0);
  const outerTop = pushRing(OUTER_R, HEIGHT);
  const innerBot = pushRing(INNER_R, 0);
  const innerTop = pushRing(INNER_R, HEIGHT);

  const pushQuad = (a: number, b: number, c: number, d: number) => {
    indices.push(a, b, c, a, c, d);
  };
  for (let i = 0; i < SEGMENTS; i += 1) {
    const next = (i + 1) % SEGMENTS;
    // Outer wall (+normal outward)
    pushQuad(outerBot + i, outerBot + next, outerTop + next, outerTop + i);
    // Inner bore wall (+normal inward toward Z axis)
    pushQuad(innerBot + next, innerBot + i, innerTop + i, innerTop + next);
    // Bottom annular cap (leaves central bore open)
    pushQuad(outerBot + next, outerBot + i, innerBot + i, innerBot + next);
    // Top annular cap (leaves central bore open)
    pushQuad(outerTop + i, outerTop + next, innerTop + next, innerTop + i);
  }
  return {
    positions: new Float32Array(positions),
    indices: new Uint32Array(indices),
  };
}

function makeSeqId(prefix: string): () => string {
  let n = 0;
  return () => {
    n += 1;
    return `${prefix}-${String(n)}`;
  };
}

function makeCollarCloud(): ScanPointCloudData {
  const mesh = buildHollowCollarMesh();
  return buildPointCloudData(new Float32Array(mesh.positions), undefined, undefined, mesh);
}

function rayIntersectsTri(
  origin: Vec3,
  dir: Vec3,
  a: Vec3,
  b: Vec3,
  c: Vec3,
): boolean {
  const eps = 1e-7;
  const e1 = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const e2 = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z };
  const h = {
    x: dir.y * e2.z - dir.z * e2.y,
    y: dir.z * e2.x - dir.x * e2.z,
    z: dir.x * e2.y - dir.y * e2.x,
  };
  const det = e1.x * h.x + e1.y * h.y + e1.z * h.z;
  if (Math.abs(det) < eps) return false;
  const invDet = 1 / det;
  const s = { x: origin.x - a.x, y: origin.y - a.y, z: origin.z - a.z };
  const u = invDet * (s.x * h.x + s.y * h.y + s.z * h.z);
  if (u < -eps || u > 1 + eps) return false;
  const q = {
    x: s.y * e1.z - s.z * e1.y,
    y: s.z * e1.x - s.x * e1.z,
    z: s.x * e1.y - s.y * e1.x,
  };
  const v = invDet * (dir.x * q.x + dir.y * q.y + dir.z * q.z);
  if (v < -eps || u + v > 1 + eps) return false;
  const t = invDet * (e2.x * q.x + e2.y * q.y + e2.z * q.z);
  return t > eps;
}

function countAxialBoreHits(mesh: ScanMeshData, directionZ: 1 | -1): number {
  const rays: Vec3[] = [{ x: 0, y: 0, z: directionZ === 1 ? -10 : HEIGHT + 10 }];
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    rays.push({
      x: Math.cos(a) * 4,
      y: Math.sin(a) * 4,
      z: directionZ === 1 ? -10 : HEIGHT + 10,
    });
  }
  const dir: Vec3 = { x: 0, y: 0, z: directionZ };
  let hits = 0;
  for (const origin of rays) {
    let hit = false;
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const i0 = (mesh.indices[t] ?? 0) * 3;
      const i1 = (mesh.indices[t + 1] ?? 0) * 3;
      const i2 = (mesh.indices[t + 2] ?? 0) * 3;
      const p0: Vec3 = {
        x: mesh.positions[i0] ?? 0,
        y: mesh.positions[i0 + 1] ?? 0,
        z: mesh.positions[i0 + 2] ?? 0,
      };
      const p1: Vec3 = {
        x: mesh.positions[i1] ?? 0,
        y: mesh.positions[i1 + 1] ?? 0,
        z: mesh.positions[i1 + 2] ?? 0,
      };
      const p2: Vec3 = {
        x: mesh.positions[i2] ?? 0,
        y: mesh.positions[i2 + 1] ?? 0,
        z: mesh.positions[i2 + 2] ?? 0,
      };
      if (rayIntersectsTri(origin, dir, p0, p1, p2)) {
        hit = true;
        break;
      }
    }
    if (hit) hits += 1;
  }
  return hits;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function loopMeanRadius(loop: readonly { readonly x: number; readonly y: number }[]): number {
  let sum = 0;
  for (const p of loop) sum += Math.hypot(p.x, p.y);
  return sum / loop.length;
}

describe('scan-mode alignment, caliper scale, and slice invariants', () => {
  it('verifies hollow collar fixture has an open through-bore from both ends', () => {
    const cloud = makeCollarCloud();
    expect(cloud.mesh).toBeDefined();
    if (!cloud.mesh) return;
    expect(countAxialBoreHits(cloud.mesh, 1)).toBe(0);
    expect(countAxialBoreHits(cloud.mesh, -1)).toBe(0);
  });

  it('slices XY collar mid-plane into 2 concentric loops and maps sketch points back accurately', () => {
    const cloud = makeCollarCloud();
    const slice = computeSectionSlice(cloud, {
      plane: 'XY',
      offsetMm: 10,
      flip: false,
      simplifyTolMm: 0.05,
    });
    expect(slice.loops2D).toHaveLength(2);
    const radii = slice.loops2D.map(loopMeanRadius).sort((a, b) => a - b);
    expect(Math.abs((radii[0] ?? 0) - INNER_R)).toBeLessThan(0.15);
    expect(Math.abs((radii[1] ?? 0) - OUTER_R)).toBeLessThan(0.15);

    const store = createDocumentStore(createDocument({ name: 'CollarSlice.3da' }));
    const nextId = makeSeqId('slc');
    const built = buildSliceSketchCommands(store.getDocument(), slice, nextId, 'Collar Mid Slice');
    store.dispatchBatch('Create slice sketch', built.commands);

    const doc = store.getDocument();
    const sketch = doc.nodes[built.sketchId] as SketchNode;
    expect(sketch.kind).toBe('sketch');
    expect(sketch.parentId).toBe(doc.activeComponentId);
    const plane = doc.nodes[sketch.planeId] as PlaneNode;
    expect(plane.kind).toBe('plane');
    expect(plane.parentId).toBe(doc.activeComponentId);
    const yAxis = cross(plane.normal, plane.xAxis);

    const pts = Object.values(sketch.entities).filter((e) => e.kind === 'point');
    expect(pts.length).toBeGreaterThanOrEqual(16);
    for (const pt of pts) {
      const worldX = plane.originMm.x + pt.xMm * plane.xAxis.x + pt.yMm * yAxis.x;
      const worldY = plane.originMm.y + pt.xMm * plane.xAxis.y + pt.yMm * yAxis.y;
      const worldZ = plane.originMm.z + pt.xMm * plane.xAxis.z + pt.yMm * yAxis.z;
      const radial = Math.hypot(worldX, worldY);
      const err = Math.min(Math.abs(radial - INNER_R), Math.abs(radial - OUTER_R));
      expect(err).toBeLessThan(0.15);
      expect(Math.abs(worldZ - 10)).toBeLessThan(1e-4);
    }
  });

  it('produces closed loops on YZ cut plane without mutating source geometry', () => {
    const cloud = makeCollarCloud();
    const slice = computeSectionSlice(cloud, {
      plane: 'YZ',
      offsetMm: 0,
      flip: false,
      simplifyTolMm: 0.05,
    });
    expect(slice.loops2D).toHaveLength(2);
    for (const loop of slice.loops2D) {
      for (const p of loop) {
        expect(Math.abs(p.x)).toBeGreaterThanOrEqual(INNER_R - 0.15);
        expect(Math.abs(p.x)).toBeLessThanOrEqual(OUTER_R + 0.15);
        expect(p.y).toBeGreaterThanOrEqual(-0.01);
        expect(p.y).toBeLessThanOrEqual(HEIGHT + 0.01);
      }
    }
  });

  it('scales collar non-destructively by caliper ratio while preserving open bore', () => {
    const cloud = makeCollarCloud();
    const origPosCopy = new Float32Array(cloud.positions);
    const origMeshCopy = new Float32Array(cloud.mesh?.positions ?? []);
    const factor = 16.5 / 16.0;
    const scaled = scalePointCloudData(cloud, factor);

    // Original typed arrays stay untouched.
    expect(Array.from(cloud.positions)).toEqual(Array.from(origPosCopy));
    expect(Array.from(cloud.mesh?.positions ?? [])).toEqual(Array.from(origMeshCopy));

    expect(scaled.mesh).toBeDefined();
    if (!scaled.mesh) return;
    expect(countAxialBoreHits(scaled.mesh, 1)).toBe(0);
    expect(countAxialBoreHits(scaled.mesh, -1)).toBe(0);

    const slice = computeSectionSlice(scaled, {
      plane: 'XY',
      offsetMm: 10 * factor,
      flip: false,
      simplifyTolMm: 0.05,
    });
    expect(slice.loops2D).toHaveLength(2);
    const radii = slice.loops2D.map(loopMeanRadius).sort((a, b) => a - b);
    expect(Math.abs((radii[0] ?? 0) - INNER_R * factor)).toBeLessThan(0.15);
    expect(Math.abs((radii[1] ?? 0) - OUTER_R * factor)).toBeLessThan(0.15);
  });

  it('persists transform and scaleFactor through Undo/Redo, .3da archive, and share privacy strip', () => {
    const cloud = makeCollarCloud();
    const store = createDocumentStore(createDocument({ name: 'AlignPersist.3da' }));
    const compId = store.getDocument().activeComponentId;
    const scanNode: ScanNode = {
      id: 'scan-collar',
      kind: 'scan',
      name: 'Collar.stl',
      fileName: 'Collar.stl',
      parentId: compId,
      visible: true,
      locked: false,
      format: 'stl',
      sourceUnits: 'mm',
      scaleFactor: 1,
      pointCount: cloud.pointCount,
      displayedPointCount: cloud.pointCount,
      hasNormals: false,
      hasColors: false,
      triangleCount: (cloud.mesh?.indices.length ?? 0) / 3,
      boundsMm: cloud.boundsMm,
      cropBoxMm: null,
      outlierSigma: null,
      decimationTargetFaces: null,
      reconstructed: true,
      byteLength: 8,
      colorHex: '#2ec4c6',
      opacity: 0.9,
    };
    store.dispatch(addScanNodeCommand(scanNode));

    const nextTransform = {
      positionMm: { x: 12, y: -5, z: 3 },
      rotationDeg: { x: 0, y: 15, z: -30 },
      scale: { x: 1, y: 1, z: 1 },
    };
    const nextScale = 1.03125;
    store.dispatch(
      updateScanNodeCommand(
        scanNode.id,
        { transform: nextTransform, scaleFactor: nextScale },
        'Align and calibrate collar',
      ),
    );
    const updated = store.getDocument().nodes[scanNode.id] as ScanNode;
    expect(updated.transform).toEqual(nextTransform);
    expect(updated.scaleFactor).toBeCloseTo(nextScale, 6);

    // Slice sketch carries over to active component while scan remains visible reference geometry.
    const slice = computeSectionSlice(cloud, {
      plane: 'XY',
      offsetMm: 10,
      flip: false,
      simplifyTolMm: 0.05,
    });
    const nextId = makeSeqId('ref');
    const built = buildSliceSketchCommands(store.getDocument(), slice, nextId, 'Ref Slice');
    store.dispatchBatch('Send slice to sketch', built.commands);
    expect(store.getDocument().nodes[built.sketchId]?.parentId).toBe(compId);
    expect(getScanNodes(store.getDocument()).find((s) => s.id === scanNode.id)?.visible).toBe(true);

    // Full archive round-trip keeps transform & scaleFactor.
    const packedFull = packProjectArchive({
      document: store.getDocument(),
      savedAt: 1,
      attachments: { 'scans/scan-collar.bin': new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]) },
    });
    const reopened = unpackProjectArchive(packedFull);
    const restoredScan = reopened.document.nodes[scanNode.id] as ScanNode;
    expect(restoredScan.transform).toEqual(nextTransform);
    expect(restoredScan.scaleFactor).toBeCloseTo(nextScale, 6);

    // Privacy-stripped share removes reference scans cleanly while keeping sketch carry-over.
    const stripped = stripReferenceScansFromDocument(store.getDocument());
    expect(getScanNodes(stripped)).toHaveLength(0);
    expect(stripped.nodes[built.sketchId]?.kind).toBe('sketch');

    // Undo/Redo reverses slice batch then align/calibrate update.
    expect(store.undo()).toBe('document');
    expect(store.getDocument().nodes[built.sketchId]).toBeUndefined();
    expect(store.undo()).toBe('document');
    const reverted = store.getDocument().nodes[scanNode.id] as ScanNode;
    expect(reverted.transform).toBeUndefined();
    expect(reverted.scaleFactor).toBe(1);
    expect(store.redo()).toBe('document');
    const redone = store.getDocument().nodes[scanNode.id] as ScanNode;
    expect(redone.transform).toEqual(nextTransform);
    expect(redone.scaleFactor).toBeCloseTo(nextScale, 6);
  });
});
