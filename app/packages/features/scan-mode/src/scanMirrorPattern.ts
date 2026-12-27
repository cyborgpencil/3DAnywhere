import {
  addFeatureCommand,
  addNodeCommand,
  upsertScanReFeatureCommand,
  type BodyNode,
  type CircularPatternAxis,
  type CircularPatternFeature,
  type Command,
  type IdGenerator,
  type LinearPatternFeature,
  type MirrorBodyFeature,
  type MirrorBodyPlane,
  type NodeId,
  type PatternBaseAxis,
  type PatternDirection,
  type PatternResultMode,
  type ProjectDocument,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import type { ScanMeshData } from './scanTypes';

export type ScanPlaneChoice = {
  readonly id: string;
  readonly label: string;
  readonly originMm: Vec3Mm;
  readonly normal: Vec3;
  readonly mirrorPlane: MirrorBodyPlane;
};

export type ScanAxisChoice = {
  readonly id: string;
  readonly label: string;
  readonly originMm: Vec3Mm;
  readonly dir: Vec3;
  readonly circularAxis: CircularPatternAxis;
  readonly baseAxis?: PatternBaseAxis | undefined;
};

export type PatternMeshResult = {
  readonly meshes: readonly ScanMeshData[];
  readonly ghostCentroidsMm: readonly Vec3Mm[];
  readonly volumeMm3: number;
};

const dot3 = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const sub3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const norm3 = (v: Vec3): Vec3 => {
  const l = Math.hypot(v.x, v.y, v.z);
  return l > 1e-12 ? { x: v.x / l, y: v.y / l, z: v.z / l } : { x: 0, y: 0, z: 1 };
};

function nextName(doc: ProjectDocument, prefix: string): string {
  const c = doc.nodes[doc.activeComponentId];
  return `${prefix} ${String(c?.kind === 'component' ? c.features.filter((f) => f.name.startsWith(prefix)).length + 1 : 1)}`;
}

function findBodyBySourceFeature(doc: ProjectDocument, sourceId: NodeId): BodyNode | null {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId === sourceId) return node;
  }
  return null;
}

/** Collects base XY/XZ/YZ plus all `PlaneNode`s (including Symmetry & Datum planes) for F5.9 Mirror. */
export function collectMirrorPlaneChoices(doc: ProjectDocument): ScanPlaneChoice[] {
  const base: ScanPlaneChoice[] = [
    {
      id: 'base:YZ',
      label: 'YZ (X=0)',
      originMm: { x: 0, y: 0, z: 0 },
      normal: { x: 1, y: 0, z: 0 },
      mirrorPlane: { kind: 'base', plane: 'YZ' },
    },
    {
      id: 'base:XZ',
      label: 'XZ (Y=0)',
      originMm: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 1, z: 0 },
      mirrorPlane: { kind: 'base', plane: 'XZ' },
    },
    {
      id: 'base:XY',
      label: 'XY (Z=0)',
      originMm: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      mirrorPlane: { kind: 'base', plane: 'XY' },
    },
  ];
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'plane') continue;
    base.push({
      id: `plane:${node.id}`,
      label: node.name,
      originMm: node.originMm,
      normal: norm3(node.normal),
      mirrorPlane: { kind: 'plane-node', planeId: node.id },
    });
  }
  return base;
}

/** Collects base X/Y/Z plus all fitted `AxisNode`s for F5.9 Circular Pattern. */
export function collectPatternAxisChoices(doc: ProjectDocument): ScanAxisChoice[] {
  const base: ScanAxisChoice[] = [
    {
      id: 'base:Z',
      label: 'Z axis',
      originMm: { x: 0, y: 0, z: 0 },
      dir: { x: 0, y: 0, z: 1 },
      circularAxis: { kind: 'base', axis: 'z' },
      baseAxis: 'z',
    },
    {
      id: 'base:X',
      label: 'X axis',
      originMm: { x: 0, y: 0, z: 0 },
      dir: { x: 1, y: 0, z: 0 },
      circularAxis: { kind: 'base', axis: 'x' },
      baseAxis: 'x',
    },
    {
      id: 'base:Y',
      label: 'Y axis',
      originMm: { x: 0, y: 0, z: 0 },
      dir: { x: 0, y: 1, z: 0 },
      circularAxis: { kind: 'base', axis: 'y' },
      baseAxis: 'y',
    },
  ];
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'axis') continue;
    base.push({
      id: `axis:${node.id}`,
      label: node.name,
      originMm: node.originMm,
      dir: norm3(node.direction),
      circularAxis: { kind: 'axis-node', axisId: node.id },
    });
  }
  return base;
}

/** F5.9 — Emits a native Parts `MirrorBodyFeature` + BodyNode + Scan RE history record. */
export function buildScanMirrorCommands(
  doc: ProjectDocument,
  params: {
    readonly bodyFeatureId: NodeId;
    readonly plane: MirrorBodyPlane;
    readonly result: 'join' | 'new-body';
    readonly scanId?: NodeId | null;
  },
  nextId: IdGenerator,
): { readonly commands: readonly Command[]; readonly featureId: NodeId; readonly name: string } {
  const featureId = nextId();
  const name = nextName(doc, 'Scan Mirror');
  const feature: MirrorBodyFeature = {
    id: featureId,
    name,
    suppressed: false,
    kind: 'mirror-body',
    bodyId: params.bodyFeatureId,
    plane: params.plane,
    result: params.result,
  };
  const commands: Command[] = [addFeatureCommand(doc.activeComponentId, feature)];
  if (params.result === 'new-body') {
    const seed = findBodyBySourceFeature(doc, params.bodyFeatureId);
    commands.push(
      addNodeCommand({
        id: nextId(),
        kind: 'body',
        name: `${seed?.name ?? 'Body'} (Mirror)`,
        parentId: seed?.parentId ?? doc.activeComponentId,
        visible: seed?.visible ?? true,
        locked: false,
        sourceFeatureId: `${featureId}.1`,
      }),
    );
  }
  if (params.scanId) {
    commands.push(
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-mirror',
        name,
        scanId: params.scanId,
        suppressed: false,
        params: {
          featureId,
          bodyFeatureId: params.bodyFeatureId,
          plane: params.plane,
          result: params.result,
        },
      }),
    );
  }
  return { commands, featureId, name };
}

/** F5.9 — Emits a native Parts `LinearPatternFeature` + copy BodyNodes + Scan RE record. */
export function buildScanLinearPatternCommands(
  doc: ProjectDocument,
  params: {
    readonly bodyFeatureId: NodeId;
    readonly direction: PatternDirection;
    readonly count: number;
    readonly spacingMm: number;
    readonly result: PatternResultMode;
    readonly scanId?: NodeId | null;
  },
  nextId: IdGenerator,
): { readonly commands: readonly Command[]; readonly featureId: NodeId; readonly name: string } {
  const featureId = nextId();
  const name = nextName(doc, 'Scan Linear Pattern');
  const count = Math.max(2, Math.min(24, Math.round(params.count)));
  const feature: LinearPatternFeature = {
    id: featureId,
    name,
    suppressed: false,
    kind: 'linear-pattern',
    bodyId: params.bodyFeatureId,
    direction: params.direction,
    count,
    distanceMode: 'spacing',
    distanceMm: params.spacingMm,
    result: params.result,
    targetKind: 'bodies',
    arrangement: 'linear',
  };
  const commands: Command[] = [addFeatureCommand(doc.activeComponentId, feature)];
  if (params.result === 'new-bodies') {
    const seed = findBodyBySourceFeature(doc, params.bodyFeatureId);
    for (let i = 1; i < count; i += 1) {
      commands.push(
        addNodeCommand({
          id: nextId(),
          kind: 'body',
          name: `${seed?.name ?? 'Body'} (${String(i + 1)})`,
          parentId: seed?.parentId ?? doc.activeComponentId,
          visible: seed?.visible ?? true,
          locked: false,
          sourceFeatureId: `${featureId}.${String(i)}`,
        }),
      );
    }
  }
  if (params.scanId) {
    commands.push(
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-pattern',
        name,
        scanId: params.scanId,
        suppressed: false,
        params: {
          mode: 'linear',
          featureId,
          count,
          spacingMm: params.spacingMm,
          result: params.result,
        },
      }),
    );
  }
  return { commands, featureId, name };
}

/** F5.9 — Emits a native Parts `CircularPatternFeature` + copy BodyNodes + Scan RE record. */
export function buildScanCircularPatternCommands(
  doc: ProjectDocument,
  params: {
    readonly bodyFeatureId: NodeId;
    readonly axis: CircularPatternAxis;
    readonly count: number;
    readonly totalAngleDeg: number;
    readonly result: PatternResultMode;
    readonly scanId?: NodeId | null;
  },
  nextId: IdGenerator,
): { readonly commands: readonly Command[]; readonly featureId: NodeId; readonly name: string } {
  const featureId = nextId();
  const name = nextName(doc, 'Scan Circular Pattern');
  const count = Math.max(2, Math.min(24, Math.round(params.count)));
  const feature: CircularPatternFeature = {
    id: featureId,
    name,
    suppressed: false,
    kind: 'circular-pattern',
    bodyId: params.bodyFeatureId,
    axis: params.axis,
    count,
    totalAngleDeg: params.totalAngleDeg,
    result: params.result,
  };
  const commands: Command[] = [addFeatureCommand(doc.activeComponentId, feature)];
  if (params.result === 'new-bodies') {
    const seed = findBodyBySourceFeature(doc, params.bodyFeatureId);
    for (let i = 1; i < count; i += 1) {
      commands.push(
        addNodeCommand({
          id: nextId(),
          kind: 'body',
          name: `${seed?.name ?? 'Body'} (${String(i + 1)})`,
          parentId: seed?.parentId ?? doc.activeComponentId,
          visible: seed?.visible ?? true,
          locked: false,
          sourceFeatureId: `${featureId}.${String(i)}`,
        }),
      );
    }
  }
  if (params.scanId) {
    commands.push(
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-pattern',
        name,
        scanId: params.scanId,
        suppressed: false,
        params: {
          mode: 'circular',
          featureId,
          count,
          totalAngleDeg: params.totalAngleDeg,
          axis: params.axis,
          result: params.result,
        },
      }),
    );
  }
  return { commands, featureId, name };
}

function computeSignedVolume(positions: Float32Array, indices: Uint32Array): number {
  let vol = 0;
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i] ?? 0;
    const b = indices[i + 1] ?? 0;
    const c = indices[i + 2] ?? 0;
    const ax = positions[a * 3] ?? 0;
    const ay = positions[a * 3 + 1] ?? 0;
    const az = positions[a * 3 + 2] ?? 0;
    const bx = positions[b * 3] ?? 0;
    const by = positions[b * 3 + 1] ?? 0;
    const bz = positions[b * 3 + 2] ?? 0;
    const cx = positions[c * 3] ?? 0;
    const cy = positions[c * 3 + 1] ?? 0;
    const cz = positions[c * 3 + 2] ?? 0;
    vol += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  return vol;
}

function computeVertexNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i] ?? 0;
    const b = indices[i + 1] ?? 0;
    const c = indices[i + 2] ?? 0;
    const ax = (positions[b * 3] ?? 0) - (positions[a * 3] ?? 0);
    const ay = (positions[b * 3 + 1] ?? 0) - (positions[a * 3 + 1] ?? 0);
    const az = (positions[b * 3 + 2] ?? 0) - (positions[a * 3 + 2] ?? 0);
    const bx = (positions[c * 3] ?? 0) - (positions[a * 3] ?? 0);
    const by = (positions[c * 3 + 1] ?? 0) - (positions[a * 3 + 1] ?? 0);
    const bz = (positions[c * 3 + 2] ?? 0) - (positions[a * 3 + 2] ?? 0);
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    for (const vi of [a, b, c]) {
      normals[vi * 3] = (normals[vi * 3] ?? 0) + nx;
      normals[vi * 3 + 1] = (normals[vi * 3 + 1] ?? 0) + ny;
      normals[vi * 3 + 2] = (normals[vi * 3 + 2] ?? 0) + nz;
    }
  }
  for (let i = 0; i + 2 < normals.length; i += 3) {
    const l = Math.hypot(normals[i] ?? 0, normals[i + 1] ?? 0, normals[i + 2] ?? 0);
    if (l > 1e-12) {
      normals[i] = (normals[i] ?? 0) / l;
      normals[i + 1] = (normals[i + 1] ?? 0) / l;
      normals[i + 2] = (normals[i + 2] ?? 0) / l;
    } else normals[i + 2] = 1;
  }
  return normals;
}

function meshCentroid(positions: Float32Array): Vec3Mm {
  const n = Math.max(1, Math.floor(positions.length / 3));
  let x = 0;
  let y = 0;
  let z = 0;
  for (let i = 0; i < n; i += 1) {
    x += positions[i * 3] ?? 0;
    y += positions[i * 3 + 1] ?? 0;
    z += positions[i * 3 + 2] ?? 0;
  }
  return { x: x / n, y: y / n, z: z / n };
}

/**
 * F5.9 — Reflects a mesh across `(originMm, normal)` and flips triangle winding
 * `(i0, i2, i1)` so orientation and signed volume remain positive outward.
 */
export function mirrorMeshAcrossPlane(
  mesh: ScanMeshData,
  originMm: Vec3Mm,
  normal: Vec3,
): { readonly mesh: ScanMeshData; readonly volumeMm3: number; readonly centroidMm: Vec3Mm } {
  const n = norm3(normal);
  const positions = new Float32Array(mesh.positions.length);
  const vCount = Math.floor(mesh.positions.length / 3);
  for (let v = 0; v < vCount; v += 1) {
    const p: Vec3 = {
      x: mesh.positions[v * 3] ?? 0,
      y: mesh.positions[v * 3 + 1] ?? 0,
      z: mesh.positions[v * 3 + 2] ?? 0,
    };
    const d = dot3(sub3(p, originMm), n);
    positions[v * 3] = p.x - 2 * d * n.x;
    positions[v * 3 + 1] = p.y - 2 * d * n.y;
    positions[v * 3 + 2] = p.z - 2 * d * n.z;
  }
  const indices = new Uint32Array(mesh.indices.length);
  for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
    indices[i] = mesh.indices[i] ?? 0;
    indices[i + 1] = mesh.indices[i + 2] ?? 0;
    indices[i + 2] = mesh.indices[i + 1] ?? 0;
  }
  let volumeMm3 = computeSignedVolume(positions, indices);
  if (volumeMm3 < 0) {
    for (let i = 0; i + 2 < indices.length; i += 3) {
      const tmp = indices[i + 1] ?? 0;
      indices[i + 1] = indices[i + 2] ?? 0;
      indices[i + 2] = tmp;
    }
    volumeMm3 = -volumeMm3;
  }
  return {
    mesh: { positions, indices, normals: computeVertexNormals(positions, indices) },
    volumeMm3,
    centroidMm: meshCentroid(positions),
  };
}

/** F5.9 — Builds translated mesh copies & ghost centroids for a linear pattern. */
export function buildLinearPatternMeshes(
  mesh: ScanMeshData,
  direction: Vec3,
  count: number,
  spacingMm: number,
): PatternMeshResult {
  const d = norm3(direction);
  const nCopies = Math.max(2, Math.min(24, Math.round(count)));
  const meshes: ScanMeshData[] = [];
  const ghostCentroidsMm: Vec3Mm[] = [];
  for (let i = 1; i < nCopies; i += 1) {
    const off = i * spacingMm;
    const pos = new Float32Array(mesh.positions.length);
    for (let v = 0; v < pos.length; v += 3) {
      pos[v] = (mesh.positions[v] ?? 0) + d.x * off;
      pos[v + 1] = (mesh.positions[v + 1] ?? 0) + d.y * off;
      pos[v + 2] = (mesh.positions[v + 2] ?? 0) + d.z * off;
    }
    const idx = new Uint32Array(mesh.indices);
    meshes.push({ positions: pos, indices: idx, normals: computeVertexNormals(pos, idx) });
    ghostCentroidsMm.push(meshCentroid(pos));
  }
  const volumeMm3 = Math.abs(computeSignedVolume(mesh.positions, mesh.indices));
  return { meshes, ghostCentroidsMm, volumeMm3 };
}

function rotatePointAroundAxis(p: Vec3, origin: Vec3, axis: Vec3, rad: number): Vec3Mm {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const r = sub3(p, origin);
  const kDotR = dot3(axis, r);
  const kx = axis.y * r.z - axis.z * r.y;
  const ky = axis.z * r.x - axis.x * r.z;
  const kz = axis.x * r.y - axis.y * r.x;
  return {
    x: origin.x + r.x * c + kx * s + axis.x * kDotR * (1 - c),
    y: origin.y + r.y * c + ky * s + axis.y * kDotR * (1 - c),
    z: origin.z + r.z * c + kz * s + axis.z * kDotR * (1 - c),
  };
}

/** F5.9 — Builds rotated mesh copies & ghost centroids around `(originMm, axisDir)`. */
export function buildCircularPatternMeshes(
  mesh: ScanMeshData,
  originMm: Vec3Mm,
  axisDir: Vec3,
  count: number,
  totalAngleDeg: number,
): PatternMeshResult {
  const axis = norm3(axisDir);
  const nCopies = Math.max(2, Math.min(24, Math.round(count)));
  const fullCircle = Math.abs(Math.abs(totalAngleDeg) - 360) < 1e-3;
  const stepDeg = fullCircle ? totalAngleDeg / nCopies : totalAngleDeg / (nCopies - 1);
  const meshes: ScanMeshData[] = [];
  const ghostCentroidsMm: Vec3Mm[] = [];
  const vCount = Math.floor(mesh.positions.length / 3);
  for (let i = 1; i < nCopies; i += 1) {
    const rad = (i * stepDeg * Math.PI) / 180;
    const pos = new Float32Array(mesh.positions.length);
    for (let v = 0; v < vCount; v += 1) {
      const rp = rotatePointAroundAxis(
        {
          x: mesh.positions[v * 3] ?? 0,
          y: mesh.positions[v * 3 + 1] ?? 0,
          z: mesh.positions[v * 3 + 2] ?? 0,
        },
        originMm,
        axis,
        rad,
      );
      pos[v * 3] = rp.x;
      pos[v * 3 + 1] = rp.y;
      pos[v * 3 + 2] = rp.z;
    }
    const idx = new Uint32Array(mesh.indices);
    meshes.push({ positions: pos, indices: idx, normals: computeVertexNormals(pos, idx) });
    ghostCentroidsMm.push(meshCentroid(pos));
  }
  const volumeMm3 = Math.abs(computeSignedVolume(mesh.positions, mesh.indices));
  return { meshes, ghostCentroidsMm, volumeMm3 };
}
