import type { ImportedMesh } from '../stl/stlCodec';

export type LayFlatInput = {
  readonly mesh: ImportedMesh;
  readonly name?: string | undefined;
  readonly colorHex?: string | undefined;
};

export type LayFlatOptions = {
  readonly spacingMm?: number | undefined;
  readonly startX?: number | undefined;
  readonly startY?: number | undefined;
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

type Bounds = {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
};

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
      return [x, z, -y];
    case '+y':
      return [x, -z, y];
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

function computeBounds(pos: Float32Array): Bounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i + 2 < pos.length; i += 3) {
    const x = pos[i] ?? 0;
    const y = pos[i + 1] ?? 0;
    const z = pos[i + 2] ?? 0;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 };
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

function scoreOrientation(pos: Float32Array, idx: Uint32Array, orient: OrientationId): number {
  const { minZ } = computeBounds(pos);
  const eps = 0.45;
  let contactArea = 0;
  let overhangArea = 0;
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
    if (uz < -0.985 && centZ <= minZ + eps) {
      contactArea += area;
    } else if (uz < -0.5 && centZ > minZ + eps) {
      overhangArea += area * -uz;
    }
  }
  const baseScore = contactArea - 0.8 * overhangArea;
  return orient === '-z' ? baseScore + 1e-3 + Math.abs(baseScore) * 0.01 : baseScore;
}

function pickBestOrientation(
  mesh: ImportedMesh,
  name: string | undefined,
): { readonly orient: OrientationId; readonly positions: Float32Array; readonly bounds: Bounds } {
  const candidates = name && LATCH_NAME_RE.test(name) ? LATCH_ORIENTATIONS : ALL_ORIENTATIONS;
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
  return { orient: bestOrient, positions: bestPos, bounds: computeBounds(bestPos) };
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

/** Orients every mesh flat onto Z = 0 for 3D printing and shelf-packs multi-body plates cleanly. */
export function layFlatForPrint(
  inputs: readonly LayFlatInput[],
  options?: LayFlatOptions,
): LayFlatResult {
  if (inputs.length === 0) return { meshes: [], colorsHex: [], orientations: [] };
  const spacing = Math.max(0, options?.spacingMm ?? 6);
  const startX = options?.startX ?? 0;
  const startY = options?.startY ?? 0;

  const oriented = inputs.map((item, index) => {
    const picked = pickBestOrientation(item.mesh, item.name);
    const dx = Math.max(0.1, picked.bounds.maxX - picked.bounds.minX);
    const dy = Math.max(0.1, picked.bounds.maxY - picked.bounds.minY);
    return { index, item, picked, dx, dy };
  });

  if (oriented.length === 1) {
    const only = oriented[0];
    if (!only) return { meshes: [], colorsHex: [], orientations: [] };
    const grounded = translateMesh(
      only.picked.positions,
      only.item.mesh.indices,
      -only.picked.bounds.minX + startX,
      -only.picked.bounds.minY + startY,
      -only.picked.bounds.minZ,
    );
    return {
      meshes: [grounded],
      colorsHex: [only.item.colorHex],
      orientations: [only.picked.orient],
    };
  }

  let totalArea = 0;
  let maxWidth = 0;
  for (const part of oriented) {
    totalArea += (part.dx + spacing) * (part.dy + spacing);
    if (part.dx > maxWidth) maxWidth = part.dx;
  }
  const rowLimit = Math.max(maxWidth, Math.sqrt(totalArea * 1.35));
  const sorted = [...oriented].sort((a, b) => b.dy - a.dy || b.dx - a.dx);

  const outMeshes: ImportedMesh[] = new Array<ImportedMesh>(oriented.length);
  const outColors: (string | undefined)[] = new Array<string | undefined>(oriented.length);
  const outOrients: OrientationId[] = new Array<OrientationId>(oriented.length);

  let cursorX = startX;
  let cursorY = startY;
  let rowHeight = 0;

  for (const part of sorted) {
    if (cursorX > startX && cursorX - startX + part.dx > rowLimit) {
      cursorX = startX;
      cursorY += rowHeight + spacing;
      rowHeight = 0;
    }
    outMeshes[part.index] = translateMesh(
      part.picked.positions,
      part.item.mesh.indices,
      cursorX - part.picked.bounds.minX,
      cursorY - part.picked.bounds.minY,
      -part.picked.bounds.minZ,
    );
    outColors[part.index] = part.item.colorHex;
    outOrients[part.index] = part.picked.orient;
    cursorX += part.dx + spacing;
    if (part.dy > rowHeight) rowHeight = part.dy;
  }

  return { meshes: outMeshes, colorsHex: outColors, orientations: outOrients };
}
