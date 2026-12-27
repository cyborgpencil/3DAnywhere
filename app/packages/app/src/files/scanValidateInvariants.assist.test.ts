import {
  addNodeCommand,
  createDocument,
  createDocumentStore,
  setNodeVisibilityCommand,
  type BodyNode,
} from '@3da/core';
import {
  layFlatForPrint,
  meshFromTessellation,
  parseStl,
  parseThreeMf,
  writeBinaryStl,
  writeThreeMf,
} from '@3da/io';
import { describe, expect, it } from 'vitest';

const MM_PER_INCH = 25.4;

type Vec3 = readonly [number, number, number];

function makeHollowCollarMesh(outerR = 15, innerR = 8, height = 20, segs = 32) {
  const pos: number[] = [];
  const idx: number[] = [];
  const pushQuad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3) => {
    const base = pos.length / 3;
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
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
    pushQuad([ox0, oy0, 0], [ox1, oy1, 0], [ox1, oy1, height], [ox0, oy0, height]);
    pushQuad([ix1, iy1, 0], [ix0, iy0, 0], [ix0, iy0, height], [ix1, iy1, height]);
    pushQuad([ox0, oy0, height], [ox1, oy1, height], [ix1, iy1, height], [ix0, iy0, height]);
    pushQuad([ix0, iy0, 0], [ix1, iy1, 0], [ox1, oy1, 0], [ox0, oy0, 0]);
  }
  return meshFromTessellation(new Float32Array(pos), new Uint32Array(idx));
}

function measureBounds(positionsMm: Float32Array) {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < positionsMm.length; i += 3) {
    const x = positionsMm[i] ?? 0;
    const y = positionsMm[i + 1] ?? 0;
    const z = positionsMm[i + 2] ?? 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  return {
    minX,
    minY,
    minZ,
    maxX,
    maxY,
    maxZ,
    sizeX: maxX - minX,
    sizeY: maxY - minY,
    sizeZ: maxZ - minZ,
  };
}

function scalePositions(pos: Float32Array, factor: number): Float32Array {
  const out = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 1) {
    out[i] = (pos[i] ?? 0) * factor;
  }
  return out;
}

function countEdgeIssues(positionsMm: Float32Array, indices: Uint32Array) {
  const grid = 1e-4;
  const vCount = Math.floor(positionsMm.length / 3);
  const remap = new Uint32Array(vCount);
  const vMap = new Map<string, number>();
  let nextV = 0;
  for (let i = 0; i < vCount; i += 1) {
    const key = `${String(Math.round((positionsMm[i * 3] ?? 0) / grid))},${String(
      Math.round((positionsMm[i * 3 + 1] ?? 0) / grid),
    )},${String(Math.round((positionsMm[i * 3 + 2] ?? 0) / grid))}`;
    const existing = vMap.get(key);
    if (existing !== undefined) {
      remap[i] = existing;
    } else {
      vMap.set(key, nextV);
      remap[i] = nextV;
      nextV += 1;
    }
  }
  const edges = new Map<string, number>();
  const addEdge = (u: number, v: number) => {
    if (u === v) return;
    const a = u < v ? u : v;
    const b = u < v ? v : u;
    const key = `${String(a)}:${String(b)}`;
    edges.set(key, (edges.get(key) ?? 0) + 1);
  };
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const i0 = remap[indices[t] ?? 0] ?? 0;
    const i1 = remap[indices[t + 1] ?? 0] ?? 0;
    const i2 = remap[indices[t + 2] ?? 0] ?? 0;
    if (i0 === i1 || i1 === i2 || i2 === i0) continue;
    addEdge(i0, i1);
    addEdge(i1, i2);
    addEdge(i2, i0);
  }
  let boundary = 0;
  let nonManifold = 0;
  for (const count of edges.values()) {
    if (count === 1) boundary += 1;
    else if (count > 2) nonManifold += 1;
  }
  return { boundary, nonManifold };
}

function countAxialRayHits(positionsMm: Float32Array, indices: Uint32Array, xy: Vec3): number {
  const ox = xy[0];
  const oy = xy[1];
  let hits = 0;
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = (indices[t] ?? 0) * 3;
    const b = (indices[t + 1] ?? 0) * 3;
    const c = (indices[t + 2] ?? 0) * 3;
    const ax = positionsMm[a] ?? 0;
    const ay = positionsMm[a + 1] ?? 0;
    const bx = positionsMm[b] ?? 0;
    const by = positionsMm[b + 1] ?? 0;
    const cx = positionsMm[c] ?? 0;
    const cy = positionsMm[c + 1] ?? 0;
    const denom = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(denom) < 1e-9) continue;
    const u = ((by - cy) * (ox - cx) + (cx - bx) * (oy - cy)) / denom;
    const v = ((cy - ay) * (ox - cx) + (ax - cx) * (oy - cy)) / denom;
    const w = 1 - u - v;
    if (u >= -1e-6 && v >= -1e-6 && w >= -1e-6) hits += 1;
  }
  return hits;
}

describe('scanValidateInvariants (F6.3/F6.4 export & topology invariants)', () => {
  it('round-trips millimeter 3MF accurately and documents why pre-scaling by 1/25.4 shrinks exports 25.4x', () => {
    const collar = makeHollowCollarMesh(15, 8, 20, 32);
    const mmBytes = writeThreeMf([collar], 'Collar');
    const mmParsed = parseThreeMf(mmBytes);
    const mmBounds = measureBounds(mmParsed.positionsMm);
    expect(mmBounds.sizeX).toBeCloseTo(30, 3);
    expect(mmBounds.sizeY).toBeCloseTo(30, 3);
    expect(mmBounds.sizeZ).toBeCloseTo(20, 3);

    // writeThreeMf hardcodes unit="millimeter", so callers must NOT pre-scale vertices by 1/25.4
    // unless writeThreeMf also writes unit="inch".
    const inchScaledCollar = meshFromTessellation(
      scalePositions(collar.positionsMm, 1 / MM_PER_INCH),
      collar.indices,
    );
    const badBytes = writeThreeMf([inchScaledCollar], 'Collar');
    const badParsed = parseThreeMf(badBytes);
    const badBounds = measureBounds(badParsed.positionsMm);
    expect(badBounds.sizeX).toBeCloseTo(30 / MM_PER_INCH, 3);
    expect(badBounds.sizeY).toBeCloseTo(30 / MM_PER_INCH, 3);
    expect(badBounds.sizeZ).toBeCloseTo(20 / MM_PER_INCH, 3);
  });

  it('preserves watertight open-bore collar geometry across layFlatForPrint and binary STL round-trip (R23)', () => {
    const collar = makeHollowCollarMesh(15, 8, 20, 32);
    const shifted = meshFromTessellation(
      Float32Array.from(collar.positionsMm, (v, idx) => (idx % 3 === 2 ? v + 12 : v)),
      collar.indices,
    );
    const arranged = layFlatForPrint([{ name: 'Collar', mesh: shifted }], {
      preserveAssembly: false,
    });
    const laid = arranged.meshes[0];
    expect(laid).toBeDefined();
    if (!laid) return;
    const stlBytes = writeBinaryStl([laid], '3danywhere');
    const parsed = parseStl(stlBytes);
    const bounds = measureBounds(parsed.positionsMm);
    expect(bounds.minZ).toBeCloseTo(0, 4);
    expect(bounds.sizeX).toBeCloseTo(30, 3);
    expect(bounds.sizeY).toBeCloseTo(30, 3);
    expect(bounds.sizeZ).toBeCloseTo(20, 3);

    const edges = countEdgeIssues(parsed.positionsMm, parsed.indices);
    expect(edges.boundary).toBe(0);
    expect(edges.nonManifold).toBe(0);

    const boreProbes: readonly Vec3[] = [
      [0, 0, 0],
      [3, 0, 0],
      [-3, 0, 0],
      [0, 3, 0],
      [0, -3, 0],
    ];
    for (const pt of boreProbes) {
      expect(countAxialRayHits(parsed.positionsMm, parsed.indices, pt)).toBe(0);
    }
  });

  it('distinguishes visible vs hidden B-rep BodyNodes so feature-indexed collectors never leak hidden bodies', () => {
    const store = createDocumentStore(createDocument({ name: 'Visibility Audit' }));
    const compId = store.getDocument().activeComponentId;
    const visibleBody: BodyNode = {
      id: 'body-vis',
      kind: 'body',
      name: 'Visible Solid',
      parentId: compId,
      visible: true,
      locked: false,
      sourceFeatureId: 'feat-vis',
    };
    const hiddenBody: BodyNode = {
      id: 'body-hid',
      kind: 'body',
      name: 'Hidden Solid',
      parentId: compId,
      visible: false,
      locked: false,
      sourceFeatureId: 'feat-hid',
    };
    store.dispatch(addNodeCommand(visibleBody));
    store.dispatch(addNodeCommand(hiddenBody));
    store.dispatch(setNodeVisibilityCommand('body-hid', false));

    const doc = store.getDocument();
    const byFeatureAll = new Map<string, BodyNode>();
    for (const node of Object.values(doc.nodes)) {
      if (node.kind === 'body' && node.sourceFeatureId) {
        byFeatureAll.set(node.sourceFeatureId, node);
      }
    }
    expect(byFeatureAll.get('feat-vis')?.visible).toBe(true);
    expect(byFeatureAll.get('feat-hid')?.visible).toBe(false);
    // Indexing only visible bodies loses the ability to skip hidden feature meshes when iterating rebuild views.
    const visibleOnly = Object.values(doc.nodes).filter(
      (n): n is BodyNode => n.kind === 'body' && n.visible && n.sourceFeatureId !== null,
    );
    expect(visibleOnly.map((b) => b.id)).toEqual(['body-vis']);
  });
});
