import { describe, expect, it } from 'vitest';
import { BufferAttribute, BufferGeometry, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import {
  addAxisCommand,
  addPlaneCommand,
  addScanNodeCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  setScanReferenceVisibilityInPartCommand,
  upsertScanReFeatureCommand,
  upsertScanSelectionCommand,
  type DocumentStore,
  type NodeId,
  type ScanNode,
} from '@3da/core';
import { packProjectArchive, unpackProjectArchive } from '@3da/io';
import {
  applyCaliperCalibrationToCloud,
  applySelectionOp,
  buildFittedSketchCommands,
  buildMountingBossCommands,
  buildMountingHoleCommands,
  buildMountingSlotCommands,
  buildPointCloudData,
  buildPrimitivePlaneCommands,
  buildScanBridgeCommands,
  buildScanExtrudeCommands,
  buildScanFilletCommands,
  buildScanLoftCommands,
  buildScanRevolveCommands,
  buildSliceSketchCommands,
  buildSnapped3DSketchCommands,
  clipMeshByPlane,
  computeClearanceAndInterference,
  computeClearanceOffset,
  computeDeviationHeatmap,
  computeScanBounds,
  computeSectionSlice,
  computeWallThicknessHeatmap,
  cropPointCloud,
  decodeScanBinary,
  deleteSelectedTriangles,
  detectFloatingFragments,
  encodeScanBinary,
  fillScanMeshHoles,
  findConnectedComponents,
  fitOrganicSurfacePatch,
  fitPrimitiveCylinder,
  fitPrimitivePlane,
  fitSectionContoursToPrimitives,
  fixScanMeshNormals,
  measureDistance3D,
  offsetAndThickenSurface,
  parseScanBytes,
  refineRegistrationIcp,
  removeFloatingFragments,
  removeOutliers,
  selectTapToGrow,
  simplifyScanMesh,
  snapStrokeToScanMesh,
  solveDatum321Alignment,
  solveKabschRigidTransform,
  taubinSmoothMesh,
  transformPositionsByScan,
  trimSurfaceByLoop3D,
  analyzeScanMesh,
  type ScanMeshData,
} from './index';
import {
  buildClosedCutterFromOpenMesh,
  classifyBooleanRoute,
  inspectTriangleMeshWatertight,
  weldTriangleMesh,
} from './scanHybridBoolean';

function makeStore() {
  let seq = 1;
  const nextId = (): NodeId => `p0-${String(seq++)}`;
  const store = createDocumentStore(createDocument({ name: 'P0 Full Audit' }));
  return { store, nextId };
}

function getXyPlaneId(store: DocumentStore): NodeId {
  const doc = store.getDocument();
  const plane =
    Object.values(doc.nodes).find(
      (n) => n.kind === 'plane' && n.source.kind === 'base' && n.source.plane === 'XY',
    ) ?? Object.values(doc.nodes).find((n) => n.kind === 'plane');
  if (!plane) throw new Error('Expected XY plane node');
  return plane.id;
}

function makeHollowCollar(outerR = 15, innerR = 8, height = 20, segs = 36): ScanMeshData {
  const verts: number[] = [];
  const indices: number[] = [];
  const addQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    const base = verts.length / 3;
    verts.push(...a, ...b, ...c, ...d);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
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
    const zm = height * 0.5;
    addQuad([ox0, oy0, 0], [ox1, oy1, 0], [ox1, oy1, zm], [ox0, oy0, zm]);
    addQuad([ox0, oy0, zm], [ox1, oy1, zm], [ox1, oy1, height], [ox0, oy0, height]);
    addQuad([ix1, iy1, 0], [ix0, iy0, 0], [ix0, iy0, zm], [ix1, iy1, zm]);
    addQuad([ix1, iy1, zm], [ix0, iy0, zm], [ix0, iy0, height], [ix1, iy1, height]);
    addQuad([ox0, oy0, height], [ox1, oy1, height], [ix1, iy1, height], [ix0, iy0, height]);
    addQuad([ix0, iy0, 0], [ix1, iy1, 0], [ox1, oy1, 0], [ox0, oy0, 0]);
  }
  const w = weldTriangleMesh(new Float32Array(verts), new Uint32Array(indices));
  return { positions: w.positions, indices: w.indices };
}

function makeClosedBox(size: number, cx = 0, cy = 0, cz = 0): ScanMeshData {
  const h = size * 0.5;
  const v = [
    cx - h,
    cy - h,
    cz - h,
    cx + h,
    cy - h,
    cz - h,
    cx + h,
    cy + h,
    cz - h,
    cx - h,
    cy + h,
    cz - h,
    cx - h,
    cy - h,
    cz + h,
    cx + h,
    cy - h,
    cz + h,
    cx + h,
    cy + h,
    cz + h,
    cx - h,
    cy + h,
    cz + h,
  ];
  const idx = [
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 4, 7, 0, 7, 3, 1, 2,
    6, 1, 6, 5,
  ];
  return { positions: new Float32Array(v), indices: new Uint32Array(idx) };
}

function makeCurvedPatch(nx = 12, ny = 12, span = 24): ScanMeshData {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let iy = 0; iy <= ny; iy += 1) {
    const y = (iy / ny - 0.5) * span;
    for (let ix = 0; ix <= nx; ix += 1) {
      const x = (ix / nx - 0.5) * span;
      pos.push(x, y, 2.5 * Math.exp(-(((x - 0.6) ** 2 + y ** 2) / 100)));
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

function makeOpenTubeWithSmallHole(segments = 20, radius = 15, height = 24): ScanMeshData {
  const posList: number[] = [];
  const idxList: number[] = [];
  for (let r = 0; r < 4; r += 1) {
    const z = (r / 3) * height;
    for (let i = 0; i < segments; i += 1) {
      const a = (i / segments) * Math.PI * 2;
      posList.push(Math.cos(a) * radius, Math.sin(a) * radius, z);
    }
  }
  for (let r = 0; r < 3; r += 1) {
    for (let i = 0; i < segments; i += 1) {
      if (r === 1 && i === 0) continue;
      const a = r * segments + i;
      const b = r * segments + ((i + 1) % segments);
      const c = (r + 1) * segments + i;
      const d = (r + 1) * segments + ((i + 1) % segments);
      idxList.push(a, b, d, a, d, c);
    }
  }
  return { positions: new Float32Array(posList), indices: new Uint32Array(idxList) };
}

function encodeMeshAsBinaryStl(mesh: ScanMeshData): Uint8Array {
  const triCount = Math.floor(mesh.indices.length / 3);
  const buf = new Uint8Array(84 + triCount * 50);
  const dv = new DataView(buf.buffer);
  dv.setUint32(80, triCount, true);
  let off = 84;
  for (let t = 0; t < triCount; t += 1) {
    off += 12;
    for (let v = 0; v < 3; v += 1) {
      const idx = (mesh.indices[t * 3 + v] ?? 0) * 3;
      dv.setFloat32(off, mesh.positions[idx] ?? 0, true);
      dv.setFloat32(off + 4, mesh.positions[idx + 1] ?? 0, true);
      dv.setFloat32(off + 8, mesh.positions[idx + 2] ?? 0, true);
      off += 12;
    }
    off += 2;
  }
  return buf;
}

function countAxialBoreHits(mesh: ScanMeshData, innerRadius = 8): number {
  const geom = new BufferGeometry();
  geom.setAttribute('position', new BufferAttribute(mesh.positions, 3));
  geom.setIndex(new BufferAttribute(mesh.indices, 1));
  const bvh = new MeshBVH(geom);
  const offsets = [
    [0, 0],
    [innerRadius * 0.4, 0],
    [-innerRadius * 0.4, 0],
    [0, innerRadius * 0.4],
    [0, -innerRadius * 0.4],
  ];
  let hits = 0;
  for (const [ox, oy] of offsets) {
    if (bvh.raycastFirst(new Ray(new Vector3(ox, oy, 100), new Vector3(0, 0, -1)), 2)) hits += 1;
    if (bvh.raycastFirst(new Ray(new Vector3(ox, oy, -100), new Vector3(0, 0, 1)), 2)) hits += 1;
  }
  return hits;
}

function makeScanNode(id: NodeId, parentId: NodeId, name: string, triCount: number): ScanNode {
  return {
    id,
    kind: 'scan',
    name,
    parentId,
    visible: true,
    locked: false,
    fileName: `${name}.stl`,
    format: 'stl',
    sourceUnits: 'mm',
    pointCount: triCount * 3,
    displayedPointCount: triCount * 3,
    hasNormals: false,
    hasColors: false,
    triangleCount: triCount,
    boundsMm: { minX: -15, minY: -15, minZ: 0, maxX: 15, maxY: 15, maxZ: 20 },
    cropBoxMm: null,
    outlierSigma: null,
    decimationTargetFaces: null,
    reconstructed: true,
    byteLength: 1024,
  };
}

describe('P0 25-feature individual-tool verification (Scan & Parts)', () => {
  it('Stage 1 (F1.1-F1.5): import, select, crop/clean, repair open bore, and decimate', async () => {
    // F1.1: binary STL parse + layer ScanNode + binary codec round-trip
    const collar = makeHollowCollar(15, 8, 20, 32);
    expect(countAxialBoreHits(collar, 8)).toBe(0);
    const parsed = parseScanBytes('collar.stl', encodeMeshAsBinaryStl(collar), 'mm', 1);
    expect(parsed.format).toBe('stl');
    expect(parsed.cloud.mesh ? parsed.cloud.mesh.indices.length / 3 : 0).toBe(
      collar.indices.length / 3,
    );
    const encoded = encodeScanBinary(parsed.cloud);
    const decoded = decodeScanBinary(encoded);
    expect(decoded.positions.length / 3).toBe(parsed.cloud.pointCount);

    // F1.2: tap-to-grow, selection ops, connected components
    const cloud = buildPointCloudData(collar.positions, undefined, undefined, collar);
    const grown = selectTapToGrow(collar.positions, collar.indices, 0, 20);
    expect(grown.length).toBeGreaterThan(0);
    const comps = findConnectedComponents(collar.positions, collar.indices);
    expect(comps).toHaveLength(1);
    const inv = applySelectionOp([0, 1], [1, 2], 'subtract', collar.indices.length / 3);
    expect([...inv]).toEqual([0]);

    // F1.3: crop, delete, plane clip, floating fragments, outlier removal
    const cropped = cropPointCloud(cloud.positions, cloud.normals, cloud.colors, {
      minX: -16,
      maxX: 16,
      minY: -16,
      maxY: 16,
      minZ: 0,
      maxZ: 10,
    });
    expect(cropped.cloud.boundsMm.maxZ).toBeLessThanOrEqual(10.01);
    const debrisPos = new Float32Array([
      ...collar.positions,
      60,
      0,
      0,
      62,
      0,
      0,
      61,
      2,
      0,
      0,
      0,
      0,
    ]);
    const baseV = collar.positions.length / 3;
    const debrisIdx = new Uint32Array([...collar.indices, baseV, baseV + 1, baseV + 2]);
    const debrisCloud = buildPointCloudData(debrisPos, undefined, undefined, {
      positions: debrisPos,
      indices: debrisIdx,
    });
    const det = detectFloatingFragments(debrisPos, debrisIdx, 4);
    expect(det.fragmentCount).toBe(1);
    const cleaned = removeFloatingFragments(debrisCloud, 4);
    expect(cleaned.removedFragments).toBe(1);
    const deleted = deleteSelectedTriangles(cloud, [0, 1]);
    expect(deleted.removedTriangles).toBe(2);
    const clipped = clipMeshByPlane(cloud, 'XY', 10, 'positive');
    expect(clipped.cloud.boundsMm.minZ).toBeGreaterThanOrEqual(9.99);
    const outlierPts = new Float32Array([
      0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0.5, 0.5, 0, 0.2, 0.8, 0, 0.8, 0.2, 0, 0.5, 0, 0, 0, 0.5,
      0, 1, 0.5, 0, 100, 100, 100,
    ]);
    const outlierRes = removeOutliers(
      outlierPts,
      undefined,
      undefined,
      computeScanBounds(outlierPts),
      1.2,
    );
    expect(outlierRes.removedCount).toBeGreaterThanOrEqual(1);

    // F1.4: repair small hole while keeping open tube bore open + normal fix + Taubin smooth
    const tubeMesh = makeOpenTubeWithSmallHole(20, 15, 24);
    const tubeCloud = buildPointCloudData(tubeMesh.positions, undefined, undefined, tubeMesh);
    const diagBefore = analyzeScanMesh(tubeMesh.positions, tubeMesh.indices);
    expect(diagBefore.holes).toHaveLength(3);
    const filled = fillScanMeshHoles(tubeCloud, { maxHoleEdges: 8 });
    expect(filled.filledHoleCount).toBe(1);
    if (!filled.cloud.mesh) throw new Error('Expected filled mesh');
    const diagAfter = analyzeScanMesh(filled.cloud.mesh.positions, filled.cloud.mesh.indices);
    expect(diagAfter.holes).toHaveLength(2);
    const flippedIdx = tubeMesh.indices.slice();
    const tmp = flippedIdx[1] ?? 0;
    flippedIdx[1] = flippedIdx[2] ?? 0;
    flippedIdx[2] = tmp;
    const fixed = fixScanMeshNormals(
      buildPointCloudData(tubeMesh.positions, undefined, undefined, {
        positions: tubeMesh.positions,
        indices: flippedIdx,
      }),
    );
    expect(fixed.flippedCount).toBeGreaterThan(0);
    const smoothed = taubinSmoothMesh(tubeCloud, { iterations: 2 });
    expect(smoothed.mesh?.positions.length).toBe(tubeMesh.positions.length);

    // F1.5: meshoptimizer decimation preserving open bore
    const decimated = await simplifyScanMesh(collar, Math.floor(collar.indices.length / 6), 0.25);
    expect(decimated.usedMeshoptimizer).toBe(true);
    expect(decimated.mesh.indices.length / 3).toBeLessThan(collar.indices.length / 3);
  });

  it('Stage 2 (F2.1-F2.2): 3-2-1 datum alignment and Kabsch + ICP registration', () => {
    // F2.1: 3-2-1 datum alignment locks DOFs cleanly
    const datum = solveDatum321Alignment({
      primary: {
        kind: 'plane',
        points: [
          { x: 0, y: 0, z: 5 },
          { x: 10, y: 0, z: 5 },
          { x: 0, y: 10, z: 5 },
        ],
        targetAxis: 'Z',
        flip: false,
        offsetMm: 0,
      },
      secondary: {
        kind: 'axis',
        p0: { x: 0, y: 0, z: 5 },
        p1: { x: 10, y: 0, z: 5 },
        targetAxis: 'X',
        flip: false,
        offsetMm: 0,
      },
      tertiary: {
        kind: 'point',
        point: { x: 2, y: 3, z: 5 },
        offsetMm: { x: 0, y: 0, z: 0 },
      },
    });
    expect(datum.lockedDof.tx).toBe(true);
    expect(datum.lockedDof.ty).toBe(true);
    expect(datum.lockedDof.tz).toBe(true);

    // F2.2: Kabsch rigid fit + ICP refinement recovers known offset/rotation
    const fixedMesh = makeHollowCollar(15, 8, 20, 32);
    const appliedTx = {
      positionMm: { x: 12, y: -6, z: 4 },
      rotationDeg: { x: 0, y: 0, z: 15 },
      scale: { x: 1, y: 1, z: 1 },
    };
    const movingPos = transformPositionsByScan(fixedMesh.positions, appliedTx);
    const pick = (arr: Float32Array, vi: number) => ({
      x: arr[vi * 3] ?? 0,
      y: arr[vi * 3 + 1] ?? 0,
      z: arr[vi * 3 + 2] ?? 0,
    });
    const movingPts = [0, 12, 24, 36].map((vi) => pick(movingPos, vi));
    const fixedPts = [0, 12, 24, 36].map((vi) => pick(fixedMesh.positions, vi));
    const kabsch = solveKabschRigidTransform(movingPts, fixedPts);
    expect(kabsch.rmsErrorMm).toBeLessThan(1e-4);
    const movingCloud = buildPointCloudData(movingPos, undefined, undefined, {
      positions: movingPos,
      indices: fixedMesh.indices,
    });
    const fixedCloud = buildPointCloudData(fixedMesh.positions, undefined, undefined, fixedMesh);
    const icp = refineRegistrationIcp(movingCloud, kabsch.transform, fixedCloud, undefined, {
      maxIterations: 8,
      maxDistanceMm: 2,
    });
    expect(icp.rmsErrorMm).toBeLessThan(0.05);
  });

  it('Stage 3 (F3.1-F3.5): slice, sketch fit, clearance offset, primitives, and measure', () => {
    const collar = makeHollowCollar(15, 8, 20, 36);
    const { store, nextId } = makeStore();
    const scanId = nextId();
    store.dispatch(
      addScanNodeCommand(
        makeScanNode(
          scanId,
          store.getDocument().activeComponentId,
          'Collar',
          collar.indices.length / 3,
        ),
      ),
    );

    // F3.1: cross-section slice at z=10 cuts outer + inner loops of hollow collar
    const collarCloud = buildPointCloudData(collar.positions, undefined, undefined, collar);
    const slice = computeSectionSlice(collarCloud, { plane: 'XY', offsetMm: 10, flip: false });
    expect(slice.loops2D.length).toBeGreaterThanOrEqual(2);
    const sliceCmds = buildSliceSketchCommands(store.getDocument(), slice, nextId, 'Collar Slice', {
      scanId,
    });
    store.dispatchBatch('Add Collar Slice', sliceCmds.commands);

    // F3.2: fit 2D sketch segments + F3.3: clearance offset outward
    const fitted = fitSectionContoursToPrimitives(slice.loops2D, [], { toleranceMm: 0.25 });
    expect(fitted.segments.length).toBeGreaterThanOrEqual(2);
    const clr = computeClearanceOffset(slice.loops2D, { offsetMm: 0.25, wallThicknessMm: 1.4 });
    expect(clr.combinedLoops2D.length).toBeGreaterThanOrEqual(1);
    if (!slice.frame) throw new Error('Expected slice frame');
    const fitCmds = buildFittedSketchCommands(
      store.getDocument(),
      slice.frame,
      fitted,
      clr.offsetLoops2D,
      nextId,
      'Fitted Collar',
      { scanId, offsetMm: 0.25, wallMm: 1.4 },
    );
    store.dispatchBatch('Add Fitted Collar', fitCmds.commands);
    expect(store.getDocument().nodes[fitCmds.sketchId]?.kind).toBe('sketch');

    // F3.4: primitive extraction (plane + cylinder)
    const planeBox = makeClosedBox(20);
    const planeCloud = buildPointCloudData(planeBox.positions, undefined, undefined, planeBox);
    // Note: sampleCloudPointsForFit samples 1 centroid per triangle in triangleFilter, so a 2-tri
    // face throws <3 pts; use 3+ coplanar/selection triangles or whole flat patch here.
    const planeMesh: ScanMeshData = {
      positions: new Float32Array([0, 0, 5, 10, 0, 5, 20, 0, 5, 0, 10, 5, 10, 10, 5, 20, 10, 5]),
      indices: new Uint32Array([0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4]),
    };
    const flatCloud = buildPointCloudData(planeMesh.positions, undefined, undefined, planeMesh);
    const planeFit = fitPrimitivePlane(flatCloud, undefined, {
      triangleFilter: new Set([0, 1, 2, 3]),
      toleranceMm: 0.1,
    });
    expect(planeFit.kind).toBe('plane');
    expect(planeCloud.pointCount).toBeGreaterThan(0);
    const planeCmds = buildPrimitivePlaneCommands(store.getDocument(), scanId, planeFit, nextId);
    store.dispatchBatch('Add Fitted Plane', planeCmds.commands);
    const cylFit = fitPrimitiveCylinder(collarCloud, undefined, { toleranceMm: 0.2 });
    expect(cylFit.kind).toBe('cylinder');

    // F3.5: distance measurement + caliper calibration
    const d = measureDistance3D({ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 });
    expect(d.distanceMm).toBeCloseTo(10, 6);
    const cal = applyCaliperCalibrationToCloud(collarCloud, 1.02);
    expect(cal.boundsMm.maxX).toBeCloseTo(collarCloud.boundsMm.maxX * 1.02, 2);
  });

  it('Stage 4 (F4.1-F4.3): 3D sketch snap, surface patch fit, and trim', () => {
    const patch = makeCurvedPatch(16, 16, 28);
    const { store, nextId } = makeStore();
    const scanId = nextId();
    store.dispatch(
      addScanNodeCommand(
        makeScanNode(
          scanId,
          store.getDocument().activeComponentId,
          'Patch',
          patch.indices.length / 3,
        ),
      ),
    );

    // F4.1: 3D sketch snapped to mesh
    const stroke = snapStrokeToScanMesh(
      patch,
      undefined,
      [
        { x: -6, y: -4, z: 10 },
        { x: 0, y: 0, z: 10 },
        { x: 6, y: 4, z: 10 },
      ],
      {
        mode: 'closest',
        closed: false,
        toleranceMm: 0.2,
        simplifyTolMm: 0.1,
        resampleSpacingMm: 2,
      },
    );
    expect(stroke.points.length).toBeGreaterThanOrEqual(2);
    const sk3d = buildSnapped3DSketchCommands(
      store.getDocument(),
      stroke.points.map((p) => p.point),
      false,
      scanId,
      nextId,
    );
    store.dispatchBatch('3D Snapped Sketch', sk3d.commands);
    expect(store.getDocument().nodes[sk3d.sketchId]?.kind).toBe('sketch');

    // F4.2: fitted organic surface patch
    const surf = fitOrganicSurfacePatch({
      mesh: patch,
      smoothness: 20,
      autoFit: true,
      targetTolMm: 0.12,
      extensionPct: 10,
      tessU: 14,
      tessV: 14,
    });
    expect(surf.p95Mm).toBeLessThanOrEqual(0.15);

    // F4.3: UV polygon surface trim
    const trimmed = trimSurfaceByLoop3D(
      surf,
      [
        { x: -6, y: -6, z: 0 },
        { x: 6, y: -6, z: 0 },
        { x: 6, y: 6, z: 0 },
        { x: -6, y: 6, z: 0 },
      ],
      { keepSide: 'inside', smoothBoundaryIters: 1 },
    );
    expect(trimmed.selfIntersecting).toBe(false);
    expect(trimmed.triangleCount).toBeGreaterThan(0);
  });

  it('Stage 5 (F5.1, F5.2, F5.4-F5.6): thicken, solids, bridge/loft, hybrid bool, fillet', () => {
    const { store, nextId } = makeStore();
    const xyId = getXyPlaneId(store);
    const sketchId = nextId();
    const cId = nextId();
    const axisId = nextId();
    store.dispatchBatch('Setup sketch & axis', [
      createSketchCommand({
        id: sketchId,
        name: 'Mount Profile',
        parentId: store.getDocument().activeComponentId,
        planeId: xyId,
        activate: false,
      }),
      addSketchEntityCommand(sketchId, {
        id: cId,
        kind: 'point',
        xMm: 0,
        yMm: 0,
        construction: false,
      }),
      addSketchEntityCommand(sketchId, {
        id: nextId(),
        kind: 'circle',
        centerPointId: cId,
        diameterMm: 14,
        construction: false,
      }),
      addAxisCommand({
        id: axisId,
        kind: 'axis',
        name: 'Mount Axis',
        parentId: store.getDocument().activeComponentId,
        visible: true,
        locked: false,
        originMm: { x: 0, y: 0, z: 0 },
        direction: { x: 0, y: 0, z: 1 },
        source: { kind: 'two-points', pointA: { x: 0, y: 0, z: 0 }, pointB: { x: 0, y: 0, z: 10 } },
      }),
    ]);

    // F5.1: extrude, revolve, hole, slot, boss
    const ext = buildScanExtrudeCommands(
      store.getDocument(),
      { sketchId, distanceMm: 12, direction: 'positive', operation: 'new-body' },
      nextId,
    );
    store.dispatchBatch(ext.name, ext.commands);
    const rev = buildScanRevolveCommands(
      store.getDocument(),
      {
        sketchId,
        angleDeg: 180,
        axisKind: 'fitted-axis',
        fittedAxisId: axisId,
        operation: 'new-body',
      },
      nextId,
    );
    store.dispatchBatch(rev.name, rev.commands);
    const mountRef = {
      id: axisId,
      kind: 'axis' as const,
      name: 'Mount Axis',
      originMm: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
      suggestedDiameterMm: 4,
    };
    const hole = buildMountingHoleCommands(
      store.getDocument(),
      {
        mountRef,
        diameterMm: 4.3,
        depthMm: 10,
        throughAll: true,
        holeType: 'simple',
        targetSolidId: ext.featureId,
      },
      nextId,
    );
    store.dispatchBatch(hole.name, hole.commands);
    const slot = buildMountingSlotCommands(
      store.getDocument(),
      {
        mountRef,
        slotLengthMm: 8,
        widthMm: 4,
        depthMm: 5,
        angleDeg: 0,
        targetSolidId: ext.featureId,
      },
      nextId,
    );
    store.dispatchBatch(slot.name, slot.commands);
    const boss = buildMountingBossCommands(
      store.getDocument(),
      {
        mountRef,
        outerDiaMm: 10,
        pilotHoleDiaMm: 3,
        heightMm: 6,
        operation: 'join',
        targetSolidId: ext.featureId,
      },
      nextId,
    );
    store.dispatchBatch(boss.name, boss.commands);

    // F5.2: offset & thicken curved patch into closed watertight solid
    const thickened = offsetAndThickenSurface(makeCurvedPatch(10, 10, 20), {
      offsetMm: 0.2,
      thicknessMm: 1.8,
      direction: 'outside',
      smoothOffsetIters: 0,
    });
    expect(thickened.watertight).toBe(true);
    expect(thickened.boundaryEdgeCount).toBe(0);

    // F5.4: exact-point Bridge (with offset construction plane) + Loft
    const offsetPlaneId = nextId();
    const sk2 = nextId();
    const p2 = nextId();
    store.dispatchBatch('Offset plane point', [
      addPlaneCommand({
        id: offsetPlaneId,
        kind: 'plane',
        name: 'Offset 15',
        parentId: store.getDocument().activeComponentId,
        visible: true,
        locked: false,
        originMm: { x: 0, y: 0, z: 15 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        source: { kind: 'offset', referencePlaneId: xyId, offsetMm: 15 },
        fixedPlacement: true,
      }),
      createSketchCommand({
        id: sk2,
        name: 'Top Profile',
        parentId: store.getDocument().activeComponentId,
        planeId: offsetPlaneId,
        activate: false,
      }),
      addSketchEntityCommand(sk2, { id: p2, kind: 'point', xMm: 2, yMm: 3, construction: false }),
      addSketchEntityCommand(sk2, {
        id: nextId(),
        kind: 'circle',
        centerPointId: p2,
        diameterMm: 10,
        construction: false,
      }),
    ]);
    const bridge = buildScanBridgeCommands(
      store.getDocument(),
      {
        start: { sketchId, pointId: cId },
        end: { sketchId: sk2, pointId: p2 },
        profile: { kind: 'round', diameterMm: 6 },
        operation: 'new-body',
      },
      nextId,
    );
    store.dispatchBatch(bridge.name, bridge.commands);
    const loft = buildScanLoftCommands(
      store.getDocument(),
      { profileSketchIds: [sketchId, sk2], ruled: false },
      nextId,
    );
    if (!loft) throw new Error('Expected loft commands');
    store.dispatchBatch(loft.name, loft.commands);

    // F5.5: hybrid boolean route classification + open-scan closed cutter + watertight check
    expect(
      classifyBooleanRoute(
        { id: 'b1', kind: 'brep', name: 'B1' },
        { id: 's1', kind: 'scan', name: 'S1' },
        0,
      ),
    ).toBe('hybrid-mesh');
    const openPatch = makeCurvedPatch(6, 6, 12);
    const closedCutter = buildClosedCutterFromOpenMesh(openPatch.positions, openPatch.indices, 2);
    expect(
      inspectTriangleMeshWatertight(closedCutter.positions, closedCutter.indices).watertight,
    ).toBe(true);

    // F5.6: fillet & chamfer command emission
    const fillet = buildScanFilletCommands(
      store.getDocument(),
      {
        mode: 'fillet',
        edges: [{ featureId: ext.featureId, roleA: 'top', roleB: 'side:0' }],
        radiusMm: 1.0,
      },
      nextId,
    );
    if (!fillet) throw new Error('Expected fillet commands');
    store.dispatchBatch(fillet.name, fillet.commands);
    expect(store.getDocument().scanRe?.features?.length).toBeGreaterThanOrEqual(8);
  });

  it('Stage 6 (F6.1-F6.5): deviation, clearance/thickness, watertight, undo/redo, offline archive', () => {
    const collar = makeHollowCollar(15, 8, 20, 36);
    const outerCollar = makeHollowCollar(15.3, 8.0, 20, 36);

    // F6.1: signed deviation heatmap
    const dev = computeDeviationHeatmap(outerCollar, collar, { toleranceMm: 0.5 });
    expect(dev.signedMode).toBe('signed');
    expect(dev.withinTolPct).toBeGreaterThan(90);

    // F6.2: clearance/interference + inward-ray wall thickness on open-bore collar
    const clr = computeClearanceAndInterference(outerCollar, collar, { targetClearanceMm: 0.25 });
    expect(clr.bothClosed).toBe(true);
    const thick = computeWallThicknessHeatmap(collar, { minWallMm: 6.0 });
    expect(thick.minThicknessMm).toBeGreaterThan(6.8);
    expect(thick.minThicknessMm).toBeLessThan(7.2);

    // F6.3: watertight check + undo/redo command reversibility
    const wt = inspectTriangleMeshWatertight(collar.positions, collar.indices);
    expect(wt.watertight).toBe(true);
    expect(wt.boundaryEdgeCount).toBe(0);
    expect(wt.nonManifoldEdgeCount).toBe(0);
    expect(wt.signedVolumeMm3).toBeGreaterThan(9500);

    // F6.5: offline .3da archive save/reopen preserving scans, selections, and RE features
    const { store, nextId } = makeStore();
    const scanId = nextId();
    store.dispatchBatch('Add scan state', [
      addScanNodeCommand(
        makeScanNode(scanId, store.getDocument().activeComponentId, 'Collar Ref', wt.triangleCount),
      ),
      setScanReferenceVisibilityInPartCommand(false),
      upsertScanSelectionCommand({
        id: 'sel-1',
        scanId,
        name: 'Contact Face',
        meshRevision: 1,
        triangleIndices: [0, 1, 2],
      }),
      upsertScanReFeatureCommand({
        id: 're-1',
        kind: 'scan-section-slice',
        name: 'Slice 1',
        scanId,
        suppressed: false,
        params: { offsetMm: 10 },
      }),
    ]);
    const packed = packProjectArchive({
      document: store.getDocument(),
      attachments: {
        [`scans/${scanId}.bin`]: encodeScanBinary(
          buildPointCloudData(collar.positions, undefined, undefined, collar),
        ),
      },
    });
    const unpacked = unpackProjectArchive(packed);
    expect(unpacked.document.nodes[scanId]?.kind).toBe('scan');
    expect(unpacked.document.scanRe?.referenceVisibleInPart).toBe(false);
    expect(unpacked.document.scanRe?.selections).toHaveLength(1);
    expect(unpacked.document.scanRe?.features).toHaveLength(1);
    expect(unpacked.attachments[`scans/${scanId}.bin`]).toBeDefined();

    store.undo();
    expect(store.getDocument().scanRe?.features).toBeUndefined();
    store.redo();
    expect(store.getDocument().scanRe?.features).toHaveLength(1);
  });
});
