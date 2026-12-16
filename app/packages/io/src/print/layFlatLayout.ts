import type { ImportedMesh } from '../stl/stlCodec';
import {
  combineGroupMesh,
  computeMeshBounds,
  findInterlockingMeshGroups,
  type MeshBounds,
} from './layFlatGrouping';

export type LayFlatInput = {
  readonly mesh: ImportedMesh;
  readonly name?: string | undefined;
  readonly colorHex?: string | undefined;
};

export type LayFlatOptions = {
  readonly spacingMm?: number | undefined;
  readonly startX?: number | undefined;
  readonly startY?: number | undefined;
  readonly preserveAssembly?: boolean | undefined;
  readonly autoGroupInterlocking?: boolean | undefined;
};

export type LayFlatResult = {
  readonly meshes: readonly ImportedMesh[];
  readonly colorsHex: readonly (string | undefined)[];
  readonly orientations: readonly OrientationId[];
};

export type OrientationId = '-z' | '+z' | '-x' | '+x' | '-y' | '+y';

const ALL_ORIENTATIONS: readonly OrientationId[] = ['-z', '+z', '-x', '+x', '-y', '+y'];
const LATCH_ORIENTATIONS: readonly OrientationId[] = ['-x', '+x'];
const LATCH_NAME_RE = /latch\s*arm/i;
const WORM_ORIENTATIONS: readonly OrientationId[] = ['-x', '+x'];
const WORM_NAME_RE = /\bworm\b(?!.*\bwheel\b)/i;

const BED_EPS_MM = 0.45;
const NEAR_BED_EPS_MM = 1.25;
const CANTILEVER_HEIGHT_MM = 2.0;
// Ignore ~60 deg ISO screw thread flanks (uz = -0.866) so threaded fasteners stay upright.
const OVERHANG_COS_THRESHOLD = -0.88;
const CANTILEVER_COS_THRESHOLD = -0.88;
const CANTILEVER_WEIGHT = 4.5;
const CANTILEVER_HEIGHT_CAP = 2.5;
const MIN_FLAT_BED_RATIO = 0.05;

/** Maps a vertex by a det=+1 90-degree rotation so the chosen cardinal direction points to -Z. */
function rotatePoint(
  x: number,
  y: number,
  z: number,
  orient: OrientationId,
): [number, number, number] {
  switch (orient) {
    case '-z':
      return [x, y, z];
    case '+z':
      return [x, -y, -z];
    case '-x':
      return [-z, y, x];
    case '+x':
      return [z, y, -x];
    case '-y':
      return [x, -z, y];
    case '+y':
      return [x, z, -y];
  }
}

function rotatePositions(src: Float32Array, orient: OrientationId): Float32Array {
  const out = new Float32Array(src.length);
  for (let i = 0; i + 2 < src.length; i += 3) {
    const [rx, ry, rz] = rotatePoint(src[i] ?? 0, src[i + 1] ?? 0, src[i + 2] ?? 0, orient);
    out[i] = rx;
    out[i + 1] = ry;
    out[i + 2] = rz;
  }
  return out;
}

function collectSupportFootprint(
  pos: Float32Array,
  idx: Uint32Array,
  minZ: number,
): {
  readonly hasSupport: boolean;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const ia = (idx[t] ?? 0) * 3;
    const ib = (idx[t + 1] ?? 0) * 3;
    const ic = (idx[t + 2] ?? 0) * 3;
    const az = pos[ia + 2] ?? 0;
    const bz = pos[ib + 2] ?? 0;
    const cz = pos[ic + 2] ?? 0;
    const centZ = (az + bz + cz) / 3;
    if (centZ > minZ + NEAR_BED_EPS_MM) continue;
    for (const base of [ia, ib, ic]) {
      const px = pos[base] ?? 0;
      const py = pos[base + 1] ?? 0;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
  }
  return { hasSupport: Number.isFinite(minX), minX, maxX, minY, maxY };
}

function scoreOrientation(pos: Float32Array, idx: Uint32Array, orient: OrientationId): number {
  const bounds = computeMeshBounds(pos);
  const support = collectSupportFootprint(pos, idx, bounds.minZ);
  let contactArea = 0;
  let overhangArea = 0;
  let cantileverPenalty = 0;

  for (let t = 0; t + 2 < idx.length; t += 3) {
    const ia = (idx[t] ?? 0) * 3;
    const ib = (idx[t + 1] ?? 0) * 3;
    const ic = (idx[t + 2] ?? 0) * 3;
    const ax = pos[ia] ?? 0;
    const ay = pos[ia + 1] ?? 0;
    const az = pos[ia + 2] ?? 0;
    const bx = pos[ib] ?? 0;
    const by = pos[ib + 1] ?? 0;
    const bz = pos[ib + 2] ?? 0;
    const cx = pos[ic] ?? 0;
    const cy = pos[ic + 1] ?? 0;
    const cz = pos[ic + 2] ?? 0;
    const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const area2 = Math.hypot(nx, ny, nz);
    if (area2 < 1e-9) continue;
    const area = 0.5 * area2;
    const uz = nz / area2;
    const centZ = (az + bz + cz) / 3;
    const heightAboveBed = centZ - bounds.minZ;
    if (uz < -0.985 && heightAboveBed <= BED_EPS_MM) {
      contactArea += area;
    } else if (uz < -0.985 && heightAboveBed <= NEAR_BED_EPS_MM) {
      contactArea += area * 0.5;
    } else if (uz < OVERHANG_COS_THRESHOLD && heightAboveBed > BED_EPS_MM) {
      overhangArea += area * -uz;
      if (uz < CANTILEVER_COS_THRESHOLD && heightAboveBed > CANTILEVER_HEIGHT_MM) {
        const centX = (ax + bx + cx) / 3;
        const centY = (ay + by + cy) / 3;
        const outsideSupport =
          !support.hasSupport ||
          centX < support.minX - 1 ||
          centX > support.maxX + 1 ||
          centY < support.minY - 1 ||
          centY > support.maxY + 1;
        if (outsideSupport) {
          const heightFactor = 1 + Math.min(CANTILEVER_HEIGHT_CAP, heightAboveBed / 10);
          cantileverPenalty += area * -uz * CANTILEVER_WEIGHT * heightFactor;
        }
      }
    }
  }

  const spanX = bounds.maxX - bounds.minX;
  const spanY = bounds.maxY - bounds.minY;
  const spanZ = bounds.maxZ - bounds.minZ;
  const footprintArea = Math.max(1, spanX * spanY);
  const baseRef = Math.max(0.1, Math.sqrt(footprintArea));
  const rawStability = spanZ > baseRef * 1.15 ? (spanZ / baseRef - 1.15) * contactArea * 0.45 : 0;
  const stabilityPenalty = Math.min(contactArea * 0.55, rawStability);
  const lineContactPenalty =
    contactArea < footprintArea * MIN_FLAT_BED_RATIO ? footprintArea * 0.5 : 0;
  const baseScore =
    contactArea - 0.8 * overhangArea - cantileverPenalty - stabilityPenalty - lineContactPenalty;
  return orient === '-z' ? baseScore + 1e-3 + Math.abs(baseScore) * 0.01 : baseScore;
}

function pickBestOrientation(
  mesh: ImportedMesh,
  name: string | undefined,
): {
  readonly orient: OrientationId;
  readonly positions: Float32Array;
  readonly bounds: MeshBounds;
} {
  const candidates =
    name && LATCH_NAME_RE.test(name)
      ? LATCH_ORIENTATIONS
      : name && WORM_NAME_RE.test(name)
        ? WORM_ORIENTATIONS
        : ALL_ORIENTATIONS;
  let bestOrient: OrientationId = candidates[0] ?? '-z';
  let bestPos = rotatePositions(mesh.positionsMm, bestOrient);
  let bestScore = -Infinity;
  for (const orient of candidates) {
    const pos = orient === bestOrient ? bestPos : rotatePositions(mesh.positionsMm, orient);
    const s = scoreOrientation(pos, mesh.indices, orient);
    if (s > bestScore) {
      bestScore = s;
      bestOrient = orient;
      bestPos = pos;
    }
  }
  return { orient: bestOrient, positions: bestPos, bounds: computeMeshBounds(bestPos) };
}

function translateMesh(
  positions: Float32Array,
  indices: Uint32Array,
  dx: number,
  dy: number,
  dz: number,
): ImportedMesh {
  const out = new Float32Array(positions.length);
  for (let i = 0; i + 2 < positions.length; i += 3) {
    out[i] = (positions[i] ?? 0) + dx;
    out[i + 1] = (positions[i + 1] ?? 0) + dy;
    out[i + 2] = (positions[i + 2] ?? 0) + dz;
  }
  return {
    positionsMm: out,
    indices,
    triangleCount: Math.floor(indices.length / 3),
    unitsAssumed: 'mm',
  };
}

type PackUnit = {
  readonly dx: number;
  readonly dy: number;
  readonly members: readonly {
    readonly index: number;
    readonly item: LayFlatInput;
    readonly orient: OrientationId;
    readonly positions: Float32Array;
  }[];
  readonly groupBounds: MeshBounds;
};

function mergeBoundsList(list: readonly MeshBounds[]): MeshBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const b of list) {
    if (b.minX < minX) minX = b.minX;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxY > maxY) maxY = b.maxY;
    if (b.minZ < minZ) minZ = b.minZ;
    if (b.maxZ > maxZ) maxZ = b.maxZ;
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

function buildPackUnits(inputs: readonly LayFlatInput[], options?: LayFlatOptions): PackUnit[] {
  if (options?.preserveAssembly) {
    const memberBounds = inputs.map((item) => computeMeshBounds(item.mesh.positionsMm));
    const groupBounds = mergeBoundsList(memberBounds);
    return [
      {
        dx: Math.max(0.1, groupBounds.maxX - groupBounds.minX),
        dy: Math.max(0.1, groupBounds.maxY - groupBounds.minY),
        groupBounds,
        members: inputs.map((item, index) => ({
          index,
          item,
          orient: '-z',
          positions: item.mesh.positionsMm,
        })),
      },
    ];
  }

  const indicesList =
    inputs.length > 1 && options?.autoGroupInterlocking !== false
      ? findInterlockingMeshGroups(inputs.map((i) => i.mesh))
      : inputs.map((_, i) => [i]);

  return indicesList.map((group) => {
    if (group.length === 1) {
      const idx = group[0] ?? 0;
      const item = inputs[idx];
      if (!item) {
        return {
          dx: 0.1,
          dy: 0.1,
          groupBounds: { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 },
          members: [],
        };
      }
      const picked = pickBestOrientation(item.mesh, item.name);
      return {
        dx: Math.max(0.1, picked.bounds.maxX - picked.bounds.minX),
        dy: Math.max(0.1, picked.bounds.maxY - picked.bounds.minY),
        groupBounds: picked.bounds,
        members: [{ index: idx, item, orient: picked.orient, positions: picked.positions }],
      };
    }

    const combined = combineGroupMesh(
      group.map((idx) => inputs[idx]?.mesh).filter((m): m is ImportedMesh => m !== undefined),
    );
    const picked = pickBestOrientation(combined, undefined);
    const members = group.flatMap((idx) => {
      const item = inputs[idx];
      if (!item) return [];
      const positions =
        picked.orient === '-z'
          ? item.mesh.positionsMm
          : rotatePositions(item.mesh.positionsMm, picked.orient);
      return [{ index: idx, item, orient: picked.orient, positions }];
    });
    return {
      dx: Math.max(0.1, picked.bounds.maxX - picked.bounds.minX),
      dy: Math.max(0.1, picked.bounds.maxY - picked.bounds.minY),
      groupBounds: picked.bounds,
      members,
    };
  });
}

/** Orients every mesh (or interlocking assembly) flat onto Z = 0 for 3D printing and shelf-packs cleanly. */
export function layFlatForPrint(
  inputs: readonly LayFlatInput[],
  options?: LayFlatOptions,
): LayFlatResult {
  if (inputs.length === 0) return { meshes: [], colorsHex: [], orientations: [] };
  const spacing = Math.max(0, options?.spacingMm ?? 6);
  const startX = options?.startX ?? 0;
  const startY = options?.startY ?? 0;

  const units = buildPackUnits(inputs, options);
  const outMeshes: ImportedMesh[] = new Array<ImportedMesh>(inputs.length);
  const outColors: (string | undefined)[] = new Array<string | undefined>(inputs.length);
  const outOrients: OrientationId[] = new Array<OrientationId>(inputs.length);

  let totalArea = 0;
  let maxWidth = 0;
  for (const unit of units) {
    totalArea += (unit.dx + spacing) * (unit.dy + spacing);
    if (unit.dx > maxWidth) maxWidth = unit.dx;
  }
  const rowLimit = Math.max(maxWidth, Math.sqrt(totalArea * 1.35));
  const sorted = [...units].sort((a, b) => b.dy - a.dy || b.dx - a.dx);

  let cursorX = startX;
  let cursorY = startY;
  let rowHeight = 0;

  for (const unit of sorted) {
    if (cursorX > startX && cursorX - startX + unit.dx > rowLimit) {
      cursorX = startX;
      cursorY += rowHeight + spacing;
      rowHeight = 0;
    }
    const shiftX = cursorX - unit.groupBounds.minX;
    const shiftY = cursorY - unit.groupBounds.minY;
    const shiftZ = -unit.groupBounds.minZ;
    for (const member of unit.members) {
      outMeshes[member.index] = translateMesh(
        member.positions,
        member.item.mesh.indices,
        shiftX,
        shiftY,
        shiftZ,
      );
      outColors[member.index] = member.item.colorHex;
      outOrients[member.index] = member.orient;
    }
    cursorX += unit.dx + spacing;
    if (unit.dy > rowHeight) rowHeight = unit.dy;
  }

  return { meshes: outMeshes, colorsHex: outColors, orientations: outOrients };
}
