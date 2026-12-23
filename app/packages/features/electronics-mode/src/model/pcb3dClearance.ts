import type { ElectronicsProjectData, NodeId, Vec3 } from '@3da/core';
import { roundMm } from './geometry';
import { buildPcb3dComponents, computeBoardBounds3d } from './pcb3dModel';

export type EnclosureBodyInput = {
  readonly id: NodeId;
  readonly name: string;
  readonly positionsMm: Float32Array;
  readonly indices: Uint32Array;
};

export type Pcb3dClearanceFinding = {
  readonly id: string;
  readonly severity: 'clash' | 'warning';
  readonly code: 'ENCLOSURE_CLASH' | 'ENCLOSURE_CLEARANCE';
  readonly refDes: string;
  readonly bodyId: NodeId;
  readonly bodyName: string;
  readonly clearanceMm: number;
  readonly worldPointMm: Vec3;
  readonly boxMinMm: Vec3;
  readonly boxMaxMm: Vec3;
  readonly message: string;
};

export type Pcb3dClearanceReport = {
  readonly checkedAt: number;
  readonly linkedBodyCount: number;
  readonly minClearanceMm: number;
  readonly clashCount: number;
  readonly warningCount: number;
  readonly findings: readonly Pcb3dClearanceFinding[];
};

type Aabb = { readonly min: Vec3; readonly max: Vec3 };

function boxDistanceSq(p: Vec3, b: Aabb): number {
  const dx = p.x < b.min.x ? b.min.x - p.x : p.x > b.max.x ? p.x - b.max.x : 0;
  const dy = p.y < b.min.y ? b.min.y - p.y : p.y > b.max.y ? p.y - b.max.y : 0;
  const dz = p.z < b.min.z ? b.min.z - p.z : p.z > b.max.z ? p.z - b.max.z : 0;
  return dx * dx + dy * dy + dz * dz;
}

function aabbsOverlap(a: Aabb, b: Aabb): boolean {
  return (
    a.min.x <= b.max.x &&
    a.max.x >= b.min.x &&
    a.min.y <= b.max.y &&
    a.max.y >= b.min.y &&
    a.min.z <= b.max.z &&
    a.max.z >= b.min.z
  );
}

function sampleTriPoints(a: Vec3, b: Vec3, c: Vec3): readonly Vec3[] {
  return [
    a,
    b,
    c,
    { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 },
    { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2, z: (b.z + c.z) / 2 },
    { x: (c.x + a.x) / 2, y: (c.y + a.y) / 2, z: (c.z + a.z) / 2 },
    { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3, z: (a.z + b.z + c.z) / 3 },
  ];
}

function triIntersectsBox(a: Vec3, b: Vec3, c: Vec3, box: Aabb): boolean {
  const triMin = {
    x: Math.min(a.x, b.x, c.x),
    y: Math.min(a.y, b.y, c.y),
    z: Math.min(a.z, b.z, c.z),
  };
  const triMax = {
    x: Math.max(a.x, b.x, c.x),
    y: Math.max(a.y, b.y, c.y),
    z: Math.max(a.z, b.z, c.z),
  };
  if (!aabbsOverlap({ min: triMin, max: triMax }, box)) return false;
  // Exact separation for axis-aligned planar triangles (enclosure walls/lids/floors) & interior samples.
  const eps = 1e-6;
  const isFlatX = Math.abs(triMax.x - triMin.x) < eps;
  const isFlatY = Math.abs(triMax.y - triMin.y) < eps;
  const isFlatZ = Math.abs(triMax.z - triMin.z) < eps;
  if (isFlatX || isFlatY || isFlatZ) return true;
  for (const pt of sampleTriPoints(a, b, c)) {
    if (boxDistanceSq(pt, box) <= eps) return true;
  }
  return false;
}

function minTriBoxGap(a: Vec3, b: Vec3, c: Vec3, box: Aabb): number {
  const triBox: Aabb = {
    min: { x: Math.min(a.x, b.x, c.x), y: Math.min(a.y, b.y, c.y), z: Math.min(a.z, b.z, c.z) },
    max: { x: Math.max(a.x, b.x, c.x), y: Math.max(a.y, b.y, c.y), z: Math.max(a.z, b.z, c.z) },
  };
  const dx = Math.max(0, triBox.min.x - box.max.x, box.min.x - triBox.max.x);
  const dy = Math.max(0, triBox.min.y - box.max.y, box.min.y - triBox.max.y);
  const dz = Math.max(0, triBox.min.z - box.max.z, box.min.z - triBox.max.z);
  return Math.hypot(dx, dy, dz);
}

function readVec3(positions: Float32Array, index: number): Vec3 {
  const base = index * 3;
  return {
    x: positions[base] ?? 0,
    y: positions[base + 1] ?? 0,
    z: positions[base + 2] ?? 0,
  };
}

function evaluateBoxAgainstBody(
  refDes: string,
  box: Aabb,
  body: EnclosureBodyInput,
  minClearanceMm: number,
): Pcb3dClearanceFinding | null {
  let clash = false;
  let bestGap = Number.POSITIVE_INFINITY;
  const idx = body.indices;
  const pos = body.positionsMm;
  for (let i = 0; i + 2 < idx.length; i += 3) {
    const a = readVec3(pos, idx[i] ?? 0);
    const b = readVec3(pos, idx[i + 1] ?? 0);
    const c = readVec3(pos, idx[i + 2] ?? 0);
    if (triIntersectsBox(a, b, c, box)) {
      clash = true;
      bestGap = 0;
      break;
    }
    const gap = minTriBoxGap(a, b, c, box);
    if (gap < bestGap) bestGap = gap;
  }
  if (!clash && bestGap >= minClearanceMm - 1e-6) return null;
  const center: Vec3 = {
    x: roundMm((box.min.x + box.max.x) / 2),
    y: roundMm((box.min.y + box.max.y) / 2),
    z: roundMm(box.max.z),
  };
  const clearanceRounded = roundMm(bestGap);
  return {
    id: `clr-${body.id}-${refDes}`,
    severity: clash ? 'clash' : 'warning',
    code: clash ? 'ENCLOSURE_CLASH' : 'ENCLOSURE_CLEARANCE',
    refDes,
    bodyId: body.id,
    bodyName: body.name,
    clearanceMm: clearanceRounded,
    worldPointMm: center,
    boxMinMm: box.min,
    boxMaxMm: box.max,
    message: clash
      ? `${refDes} collides with "${body.name}".`
      : `${refDes} clearance ${clearanceRounded.toFixed(2)} mm < ${minClearanceMm.toFixed(2)} mm ("${body.name}").`,
  };
}

/**
 * Checks the FR-4 board slab and every populated 3D component body against linked enclosure bodies.
 * Emits `ENCLOSURE_CLASH` on collision and `ENCLOSURE_CLEARANCE` when closer than `minClearanceMm`.
 */
export function runEnclosureClearanceCheck(
  data: ElectronicsProjectData,
  allBodies: readonly EnclosureBodyInput[],
  nowMs: number = Date.now(),
): Pcb3dClearanceReport {
  const minClearanceMm = data.pcb3d.minClearanceMm ?? 1;
  const linkedIds = new Set(data.pcb3d.linkedEnclosureBodyIds);
  const bodies = allBodies.filter((b) => linkedIds.has(b.id));
  const findings: Pcb3dClearanceFinding[] = [];
  const board = computeBoardBounds3d(data);
  const components = buildPcb3dComponents(data);
  for (const body of bodies) {
    const boardFinding = evaluateBoxAgainstBody(
      'FR-4 Board',
      { min: board.minMm, max: board.maxMm },
      body,
      minClearanceMm,
    );
    if (boardFinding) findings.push(boardFinding);
    for (const c of components) {
      const f = evaluateBoxAgainstBody(
        c.refDes,
        { min: c.minMm, max: c.maxMm },
        body,
        minClearanceMm,
      );
      if (f) findings.push(f);
    }
  }
  return {
    checkedAt: nowMs,
    linkedBodyCount: bodies.length,
    minClearanceMm,
    clashCount: findings.filter((f) => f.severity === 'clash').length,
    warningCount: findings.filter((f) => f.severity === 'warning').length,
    findings,
  };
}
