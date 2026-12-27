import {
  addFeatureCommand,
  addNodeCommand,
  removeNodeCommand,
  upsertScanReFeatureCommand,
  type BasePlaneName,
  type BodyNode,
  type Command,
  type FacePlaneSource,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type ShellDirection,
  type ShellFeature,
  type SplitFeature,
  type SplitKeep,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import { buildPlanarCapTriangles, finalizeHalfMesh, type Seg3 } from './scanShellSplitCap';
import type { ScanMeshData } from './scanTypes';
import { applyVariableOffsetRelief } from './scanVariableOffset';

export type ShellOpenFacesMode = 'none' | 'top' | 'bottom' | 'both';

export type MeshSplitHalfResult = {
  readonly mesh: ScanMeshData;
  readonly watertight: boolean;
  readonly boundaryEdgeCount: number;
  readonly nonManifoldEdgeCount: number;
  readonly volumeMm3: number;
};

export type MeshSplitResult = {
  readonly positive: MeshSplitHalfResult | null;
  readonly negative: MeshSplitHalfResult | null;
  readonly cutSegmentCount: number;
};

const norm3 = (v: Vec3): Vec3 => {
  const l = Math.hypot(v.x, v.y, v.z);
  return l > 1e-12 ? { x: v.x / l, y: v.y / l, z: v.z / l } : { x: 0, y: 0, z: 1 };
};
const dot3 = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const sub3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross3 = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});

function nextName(doc: ProjectDocument, prefix: string): string {
  const c = doc.nodes[doc.activeComponentId];
  const n =
    c?.kind === 'component' ? c.features.filter((f) => f.name.startsWith(prefix)).length + 1 : 1;
  return `${prefix} ${String(n)}`;
}

function findBodyBySourceFeature(doc: ProjectDocument, sourceId: NodeId): BodyNode | null {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId === sourceId) return node;
  }
  return null;
}

/** F5.8 — Emits a native Parts `ShellFeature` + Scan RE history record. */
export function buildScanShellCommands(
  doc: ProjectDocument,
  params: {
    readonly bodyFeatureId: NodeId;
    readonly thicknessMm: number;
    readonly direction: ShellDirection;
    readonly openFacesMode: ShellOpenFacesMode;
    readonly scanId?: NodeId | null;
  },
  nextId: IdGenerator,
): { readonly commands: readonly Command[]; readonly featureId: NodeId; readonly name: string } {
  const featureId = nextId();
  const name = nextName(doc, 'Scan Shell');
  const openFaces: FacePlaneSource[] = [];
  if (params.openFacesMode === 'top' || params.openFacesMode === 'both') {
    openFaces.push({ kind: 'face', featureId: params.bodyFeatureId, role: 'top' });
  }
  if (params.openFacesMode === 'bottom' || params.openFacesMode === 'both') {
    openFaces.push({ kind: 'face', featureId: params.bodyFeatureId, role: 'bottom' });
  }
  const feature: ShellFeature = {
    id: featureId,
    name,
    suppressed: false,
    kind: 'shell',
    bodyId: params.bodyFeatureId,
    thicknessMm: Math.max(0.2, params.thicknessMm),
    direction: params.direction,
    openFaces,
  };
  const commands: Command[] = [addFeatureCommand(doc.activeComponentId, feature)];
  if (params.scanId) {
    commands.push(
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-shell',
        name,
        scanId: params.scanId,
        suppressed: false,
        params: {
          featureId,
          bodyFeatureId: params.bodyFeatureId,
          thicknessMm: feature.thicknessMm,
          direction: feature.direction,
          openFacesMode: params.openFacesMode,
        },
      }),
    );
  }
  return { commands, featureId, name };
}

/** F5.8 — Emits a native Parts `SplitFeature` + replaces source BodyNode with kept halves. */
export function buildScanSplitCommands(
  doc: ProjectDocument,
  params: {
    readonly bodyFeatureId: NodeId;
    readonly plane: BasePlaneName;
    readonly offsetMm: number;
    readonly keep: SplitKeep;
    readonly scanId?: NodeId | null;
  },
  nextId: IdGenerator,
): { readonly commands: readonly Command[]; readonly featureId: NodeId; readonly name: string } {
  const featureId = nextId();
  const name = nextName(doc, 'Scan Split');
  const feature: SplitFeature = {
    id: featureId,
    name,
    suppressed: false,
    kind: 'split',
    bodyId: params.bodyFeatureId,
    tool: { kind: 'plane', plane: params.plane, offsetMm: params.offsetMm },
    keep: params.keep,
  };
  const oldBody = findBodyBySourceFeature(doc, params.bodyFeatureId);
  const baseName = oldBody?.name ?? 'Body';
  const parentId = oldBody?.parentId ?? doc.activeComponentId;
  const visible = oldBody?.visible ?? true;
  const resultIds =
    params.keep === 'a'
      ? [`${featureId}.A`]
      : params.keep === 'b'
        ? [`${featureId}.B`]
        : [`${featureId}.A`, `${featureId}.B`];
  const commands: Command[] = [addFeatureCommand(doc.activeComponentId, feature)];
  if (oldBody) commands.push(removeNodeCommand(oldBody.id));
  resultIds.forEach((sourceFeatureId, idx) => {
    commands.push(
      addNodeCommand({
        id: nextId(),
        kind: 'body',
        name: idx === 1 && params.keep === 'both' ? `${baseName} (2)` : baseName,
        parentId,
        visible,
        locked: false,
        sourceFeatureId,
      }),
    );
  });
  if (params.scanId) {
    commands.push(
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-split-body',
        name,
        scanId: params.scanId,
        suppressed: false,
        params: {
          featureId,
          bodyFeatureId: params.bodyFeatureId,
          plane: params.plane,
          offsetMm: params.offsetMm,
          keep: params.keep,
        },
      }),
    );
  }
  return { commands, featureId, name };
}

/** F5.8 — Hollows a mesh body by optionally removing top/bottom faces along +Z/-Z and thickening watertight. */
export function buildMeshShell(
  mesh: ScanMeshData,
  opts: {
    readonly thicknessMm: number;
    readonly direction: ShellDirection;
    readonly openFacesMode: ShellOpenFacesMode;
  },
) {
  const keepIdx: number[] = [];
  for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
    const i0 = mesh.indices[i] ?? 0;
    const i1 = mesh.indices[i + 1] ?? 0;
    const i2 = mesh.indices[i + 2] ?? 0;
    if (opts.openFacesMode !== 'none') {
      const p0: Vec3 = {
        x: mesh.positions[i0 * 3] ?? 0,
        y: mesh.positions[i0 * 3 + 1] ?? 0,
        z: mesh.positions[i0 * 3 + 2] ?? 0,
      };
      const p1: Vec3 = {
        x: mesh.positions[i1 * 3] ?? 0,
        y: mesh.positions[i1 * 3 + 1] ?? 0,
        z: mesh.positions[i1 * 3 + 2] ?? 0,
      };
      const p2: Vec3 = {
        x: mesh.positions[i2 * 3] ?? 0,
        y: mesh.positions[i2 * 3 + 1] ?? 0,
        z: mesh.positions[i2 * 3 + 2] ?? 0,
      };
      const n = norm3(cross3(sub3(p1, p0), sub3(p2, p0)));
      if ((opts.openFacesMode === 'top' || opts.openFacesMode === 'both') && n.z > 0.85) continue;
      if ((opts.openFacesMode === 'bottom' || opts.openFacesMode === 'both') && n.z < -0.85)
        continue;
    }
    keepIdx.push(i0, i1, i2);
  }
  const src: ScanMeshData = {
    positions: mesh.positions,
    indices: new Uint32Array(keepIdx.length >= 3 ? keepIdx : mesh.indices),
  };
  const res = applyVariableOffsetRelief(src, {
    baseOffsetMm: 0,
    baseThicknessMm: Math.max(0.2, opts.thicknessMm),
    minThicknessMm: 0.2,
    direction: opts.direction,
    laplacianIters: 0,
    zones: [],
  });
  return {
    mesh: res.mesh,
    watertight: res.watertight,
    boundaryEdgeCount: res.boundaryEdgeCount,
    nonManifoldEdgeCount: res.nonManifoldEdgeCount,
    volumeMm3: res.volumeMm3,
    warning: res.warning,
  };
}

function interpPt(a: Vec3Mm, b: Vec3Mm, da: number, db: number): Vec3Mm {
  const t = Math.max(0, Math.min(1, da / (da - db)));
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}

function clipTriangleByPlane(
  p: readonly [Vec3Mm, Vec3Mm, Vec3Mm],
  d: readonly [number, number, number],
  posTris: [Vec3Mm, Vec3Mm, Vec3Mm][],
  negTris: [Vec3Mm, Vec3Mm, Vec3Mm][],
  cutSegs: Seg3[],
): void {
  const eps = 1e-5;
  if (d[0] >= -eps && d[1] >= -eps && d[2] >= -eps) {
    posTris.push([p[0], p[1], p[2]]);
    return;
  }
  if (d[0] <= eps && d[1] <= eps && d[2] <= eps) {
    negTris.push([p[0], p[1], p[2]]);
    return;
  }
  const posStrict = [0, 1, 2].filter((k) => (d[k] ?? 0) > eps);
  const negStrict = [0, 1, 2].filter((k) => (d[k] ?? 0) < -eps);
  const loneOnPos = posStrict.length === 1;
  const lone = (loneOnPos ? posStrict[0] : negStrict[0]) ?? 0;
  const a = (lone + 1) % 3;
  const b = (lone + 2) % 3;
  const pL = p[lone] ?? p[0];
  const pA = p[a] ?? p[0];
  const pB = p[b] ?? p[0];
  const dL = d[lone] ?? 0;
  const dA = d[a] ?? 0;
  const dB = d[b] ?? 0;
  const ia = interpPt(pL, pA, dL, dA);
  const ib = interpPt(pL, pB, dL, dB);
  if (loneOnPos) {
    posTris.push([pL, ia, ib]);
    negTris.push([ia, pA, pB], [ia, pB, ib]);
    cutSegs.push({ a: ia, b: ib });
  } else {
    negTris.push([pL, ia, ib]);
    posTris.push([ia, pA, pB], [ia, pB, ib]);
    cutSegs.push({ a: ib, b: ia });
  }
}

/**
 * F5.8 — Splits a closed triangle mesh by a plane `(originMm, normal)` and caps the cut
 * section with hole-preserving planar triangulation (preserves open bores in hollow parts).
 */
export function splitMeshByPlaneWithCap(
  mesh: ScanMeshData,
  originMm: Vec3Mm,
  normal: Vec3,
): MeshSplitResult {
  const n = norm3(normal);
  const posTris: [Vec3Mm, Vec3Mm, Vec3Mm][] = [];
  const negTris: [Vec3Mm, Vec3Mm, Vec3Mm][] = [];
  const cutSegs: Seg3[] = [];
  const getP = (vi: number): Vec3Mm => ({
    x: mesh.positions[vi * 3] ?? 0,
    y: mesh.positions[vi * 3 + 1] ?? 0,
    z: mesh.positions[vi * 3 + 2] ?? 0,
  });

  for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
    const p: readonly [Vec3Mm, Vec3Mm, Vec3Mm] = [
      getP(mesh.indices[i] ?? 0),
      getP(mesh.indices[i + 1] ?? 0),
      getP(mesh.indices[i + 2] ?? 0),
    ];
    const d: readonly [number, number, number] = [
      dot3(sub3(p[0], originMm), n),
      dot3(sub3(p[1], originMm), n),
      dot3(sub3(p[2], originMm), n),
    ];
    clipTriangleByPlane(p, d, posTris, negTris, cutSegs);
  }

  for (const [c0, c1, c2] of buildPlanarCapTriangles(cutSegs, originMm, n)) {
    posTris.push([c0, c2, c1]);
    negTris.push([c0, c1, c2]);
  }
  return {
    positive: finalizeHalfMesh(posTris),
    negative: finalizeHalfMesh(negTris),
    cutSegmentCount: cutSegs.length,
  };
}
