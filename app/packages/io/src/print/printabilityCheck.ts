export type PrintabilityMeshInput = {
  readonly positionsMm: Float32Array;
  readonly indices: Uint32Array;
  readonly triangleCount?: number | undefined;
};

export type PrintabilityCheckOptions = {
  /** Steep overhang threshold measured from horizontal in degrees (`90 - angleFromVertical`); default 45. */
  readonly overhangAngleDeg?: number | undefined;
  /** Minimum wall thickness in mm; faces thinner than this are flagged. Default 1.2. */
  readonly minWallMm?: number | undefined;
  /** Height tolerance in mm above `minZ` to treat downward faces as touching the build plate. Default 0.45. */
  readonly bedEpsMm?: number | undefined;
};

export type PrintabilitySummary = {
  readonly status: 'ready' | 'warn';
  readonly overhangTriangleCount: number;
  readonly overhangAreaMm2: number;
  readonly thinWallTriangleCount: number;
  readonly minWallMm: number | null;
  readonly bedContactAreaMm2: number;
  readonly bodyCount: number;
};

export type PrintabilityOverlayData = {
  readonly revision: number;
  readonly summary: PrintabilitySummary;
  readonly overhangPositions: Float32Array;
  readonly thinWallPositions: Float32Array;
  readonly bedContactPositions: Float32Array;
};

type TriRecord = {
  readonly meshIdx: number;
  readonly ax: number;
  readonly ay: number;
  readonly az: number;
  readonly bx: number;
  readonly by: number;
  readonly bz: number;
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly centX: number;
  readonly centY: number;
  readonly centZ: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly area: number;
};

type MeshSpan = {
  readonly spanX: number;
  readonly spanY: number;
  readonly spanZ: number;
};

const MAX_THIN_WALL_TRIS = 4000;

function computeMeshSpan(pos: Float32Array): MeshSpan {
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
  if (!Number.isFinite(minX)) return { spanX: 0, spanY: 0, spanZ: 0 };
  return { spanX: maxX - minX, spanY: maxY - minY, spanZ: maxZ - minZ };
}

function collectGlobalMinZ(meshes: readonly PrintabilityMeshInput[]): number {
  let minZ = Infinity;
  for (const mesh of meshes) {
    const pos = mesh.positionsMm;
    for (let i = 2; i < pos.length; i += 3) {
      const z = pos[i] ?? 0;
      if (z < minZ) minZ = z;
    }
  }
  return Number.isFinite(minZ) ? minZ : 0;
}

function appendTriangle(out: number[], tri: TriRecord): void {
  out.push(tri.ax, tri.ay, tri.az, tri.bx, tri.by, tri.bz, tri.cx, tri.cy, tri.cz);
}

/** Moller-Trumbore distance along unit ray `(ox, oy, oz) + t * (dx, dy, dz)` inside `(1e-4, maxDist)`. */
function rayTriangleDistance(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  tri: TriRecord,
  maxDist: number,
): number | null {
  const e1x = tri.bx - tri.ax;
  const e1y = tri.by - tri.ay;
  const e1z = tri.bz - tri.az;
  const e2x = tri.cx - tri.ax;
  const e2y = tri.cy - tri.ay;
  const e2z = tri.cz - tri.az;
  const px = dy * e2z - dz * e2y;
  const py = dz * e2x - dx * e2z;
  const pz = dx * e2y - dy * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-8) return null;
  const invDet = 1 / det;
  const tx = ox - tri.ax;
  const ty = oy - tri.ay;
  const tz = oz - tri.az;
  const u = (tx * px + ty * py + tz * pz) * invDet;
  if (u < 0 || u > 1) return null;
  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * invDet;
  if (v < 0 || u + v > 1) return null;
  const t = (e2x * qx + e2y * qy + e2z * qz) * invDet;
  return t > 1e-4 && t < maxDist ? t : null;
}

function buildTriRecord(
  meshIdx: number,
  pos: Float32Array,
  ia: number,
  ib: number,
  ic: number,
): TriRecord | null {
  const ax = pos[ia] ?? 0;
  const ay = pos[ia + 1] ?? 0;
  const az = pos[ia + 2] ?? 0;
  const bx = pos[ib] ?? 0;
  const by = pos[ib + 1] ?? 0;
  const bz = pos[ib + 2] ?? 0;
  const cx = pos[ic] ?? 0;
  const cy = pos[ic + 1] ?? 0;
  const cz = pos[ic + 2] ?? 0;
  const crx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
  const cry = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
  const crz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const len = Math.hypot(crx, cry, crz);
  if (len < 1e-9) return null;
  return {
    meshIdx,
    ax,
    ay,
    az,
    bx,
    by,
    bz,
    cx,
    cy,
    cz,
    nx: crx / len,
    ny: cry / len,
    nz: crz / len,
    centX: (ax + bx + cx) / 3,
    centY: (ay + by + cy) / 3,
    centZ: (az + bz + cz) / 3,
    minX: Math.min(ax, bx, cx),
    maxX: Math.max(ax, bx, cx),
    minY: Math.min(ay, by, cy),
    maxY: Math.max(ay, by, cy),
    minZ: Math.min(az, bz, cz),
    maxZ: Math.max(az, bz, cz),
    area: 0.5 * len,
  };
}

function extractTriangles(meshes: readonly PrintabilityMeshInput[]): {
  readonly tris: TriRecord[];
  readonly spans: readonly MeshSpan[];
} {
  const tris: TriRecord[] = [];
  const spans: MeshSpan[] = [];
  for (let m = 0; m < meshes.length; m += 1) {
    const mesh = meshes[m];
    if (!mesh) continue;
    const pos = mesh.positionsMm;
    const idx = mesh.indices;
    spans.push(computeMeshSpan(pos));
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const rec = buildTriRecord(
        m,
        pos,
        (idx[t] ?? 0) * 3,
        (idx[t + 1] ?? 0) * 3,
        (idx[t + 2] ?? 0) * 3,
      );
      if (rec) tris.push(rec);
    }
  }
  return { tris, spans };
}

function thinSpanThickness(
  tri: TriRecord,
  span: MeshSpan | undefined,
  minWallMm: number,
): number | null {
  if (!span) return null;
  let best: number | null = null;
  if (span.spanX > 0 && span.spanX < minWallMm && Math.abs(tri.nx) > 0.85) best = span.spanX;
  if (span.spanY > 0 && span.spanY < minWallMm && Math.abs(tri.ny) > 0.85) {
    best = best === null ? span.spanY : Math.min(best, span.spanY);
  }
  if (span.spanZ > 0 && span.spanZ < minWallMm && Math.abs(tri.nz) > 0.85) {
    best = best === null ? span.spanZ : Math.min(best, span.spanZ);
  }
  return best;
}

function measureOpposingThickness(
  source: TriRecord,
  tris: readonly TriRecord[],
  stride: number,
  minWallMm: number,
): number | null {
  const dx = -source.nx;
  const dy = -source.ny;
  const dz = -source.nz;
  const endX = source.centX + dx * minWallMm;
  const endY = source.centY + dy * minWallMm;
  const endZ = source.centZ + dz * minWallMm;
  const rMinX = Math.min(source.centX, endX);
  const rMaxX = Math.max(source.centX, endX);
  const rMinY = Math.min(source.centY, endY);
  const rMaxY = Math.max(source.centY, endY);
  const rMinZ = Math.min(source.centZ, endZ);
  const rMaxZ = Math.max(source.centZ, endZ);
  let best = minWallMm;
  let found = false;
  for (let j = 0; j < tris.length; j += stride) {
    const other = tris[j];
    if (!other || other === source || other.meshIdx !== source.meshIdx) continue;
    if (source.nx * other.nx + source.ny * other.ny + source.nz * other.nz > -0.75) continue;
    if (
      other.maxX < rMinX ||
      other.minX > rMaxX ||
      other.maxY < rMinY ||
      other.minY > rMaxY ||
      other.maxZ < rMinZ ||
      other.minZ > rMaxZ
    ) {
      continue;
    }
    const dist = rayTriangleDistance(
      source.centX,
      source.centY,
      source.centZ,
      dx,
      dy,
      dz,
      other,
      best,
    );
    if (dist !== null) {
      best = dist;
      found = true;
    }
  }
  return found ? best : null;
}

/**
 * Classifies downward build-plate contact faces, steep `> 45 deg` overhangs, and `< 1.2 mm` thin
 * walls across one or more triangle meshes so the Files panel and viewport can preview issues
 * before STL/3MF export.
 */
export function analyzeMeshesPrintability(
  meshes: readonly PrintabilityMeshInput[],
  options: PrintabilityCheckOptions = {},
  revision = 1,
): PrintabilityOverlayData {
  const overhangDeg = options.overhangAngleDeg ?? 45;
  const minWallMm = options.minWallMm ?? 1.2;
  const bedEpsMm = options.bedEpsMm ?? 0.45;
  const minZ = collectGlobalMinZ(meshes);
  const overhangCutoff = -Math.sin((overhangDeg * Math.PI) / 180);
  const { tris, spans } = extractTriangles(meshes);
  const stride = Math.max(1, Math.ceil(tris.length / MAX_THIN_WALL_TRIS));

  const overhangs: number[] = [];
  const thinWalls: number[] = [];
  const bedContacts: number[] = [];
  let overhangAreaMm2 = 0;
  let overhangTriangleCount = 0;
  let thinWallTriangleCount = 0;
  let bedContactAreaMm2 = 0;
  let observedMinWall: number | null = null;

  for (let i = 0; i < tris.length; i += 1) {
    const tri = tris[i];
    if (!tri) continue;
    const heightAboveBed = tri.centZ - minZ;
    if (tri.nz < -0.985 && heightAboveBed <= bedEpsMm) {
      bedContactAreaMm2 += tri.area;
      appendTriangle(bedContacts, tri);
    } else if (tri.nz < overhangCutoff && heightAboveBed > bedEpsMm) {
      overhangAreaMm2 += tri.area;
      overhangTriangleCount += 1;
      appendTriangle(overhangs, tri);
    }
    if (i % stride !== 0) continue;
    const thickness =
      thinSpanThickness(tri, spans[tri.meshIdx], minWallMm) ??
      measureOpposingThickness(tri, tris, stride, minWallMm);
    if (thickness !== null && thickness < minWallMm) {
      thinWallTriangleCount += 1;
      observedMinWall = observedMinWall === null ? thickness : Math.min(observedMinWall, thickness);
      appendTriangle(thinWalls, tri);
    }
  }

  const hasWarn =
    overhangTriangleCount > 0 ||
    thinWallTriangleCount > 0 ||
    (meshes.length > 0 && bedContactAreaMm2 < 1);
  return {
    revision,
    summary: {
      status: hasWarn ? 'warn' : 'ready',
      overhangTriangleCount,
      overhangAreaMm2,
      thinWallTriangleCount,
      minWallMm: observedMinWall,
      bedContactAreaMm2,
      bodyCount: meshes.length,
    },
    overhangPositions: new Float32Array(overhangs),
    thinWallPositions: new Float32Array(thinWalls),
    bedContactPositions: new Float32Array(bedContacts),
  };
}
