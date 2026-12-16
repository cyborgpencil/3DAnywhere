import type { HoleCylinderAxisSpec, Vec3Mm } from '@3da/core';

export type CylinderMeshInput = {
  readonly positionsMm: Float32Array;
  readonly indices: Uint32Array;
  readonly faceGroups?:
    | readonly {
        readonly faceId: number;
        readonly start: number;
        readonly count: number;
        readonly planar?: boolean | undefined;
      }[]
    | undefined;
};

const r3 = (v: number): number => Math.round(v * 1000) / 1000;

function extractTriNormalsAndVerts(
  pos: Float32Array,
  idx: Uint32Array,
  startTri: number,
  endTri: number,
) {
  const normals: { x: number; y: number; z: number }[] = [];
  const vertIndices = new Set<number>();
  for (let t = startTri; t < endTri; t += 1) {
    const ia = idx[t * 3] ?? 0;
    const ib = idx[t * 3 + 1] ?? 0;
    const ic = idx[t * 3 + 2] ?? 0;
    vertIndices.add(ia);
    vertIndices.add(ib);
    vertIndices.add(ic);
    const ax = pos[ia * 3] ?? 0;
    const ay = pos[ia * 3 + 1] ?? 0;
    const az = pos[ia * 3 + 2] ?? 0;
    const ux = (pos[ib * 3] ?? 0) - ax;
    const uy = (pos[ib * 3 + 1] ?? 0) - ay;
    const uz = (pos[ib * 3 + 2] ?? 0) - az;
    const vx = (pos[ic * 3] ?? 0) - ax;
    const vy = (pos[ic * 3 + 1] ?? 0) - ay;
    const vz = (pos[ic * 3 + 2] ?? 0) - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-6) normals.push({ x: nx / len, y: ny / len, z: nz / len });
  }
  return { normals, vertIndices };
}

function computeFaceTriAxis(pos: Float32Array, idx: Uint32Array, startTri: number, endTri: number) {
  const { normals, vertIndices } = extractTriNormalsAndVerts(pos, idx, startTri, endTri);
  const n0 = normals[0];
  if (!n0 || normals.length < 2) return null;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let refX = 0;
  let refY = 0;
  let refZ = 0;
  let hasRef = false;
  for (let i = 1; i < Math.min(normals.length, 48); i += 1) {
    const ni = normals[i];
    if (!ni || Math.abs(n0.x * ni.x + n0.y * ni.y + n0.z * ni.z) > 0.96) continue;
    let cx = n0.y * ni.z - n0.z * ni.y;
    let cy = n0.z * ni.x - n0.x * ni.z;
    let cz = n0.x * ni.y - n0.y * ni.x;
    const clen = Math.hypot(cx, cy, cz);
    if (clen < 1e-6) continue;
    cx /= clen;
    cy /= clen;
    cz /= clen;
    if (!hasRef) {
      refX = cx;
      refY = cy;
      refZ = cz;
      hasRef = true;
    } else if (cx * refX + cy * refY + cz * refZ < 0) {
      cx = -cx;
      cy = -cy;
      cz = -cz;
    }
    sx += cx;
    sy += cy;
    sz += cz;
  }
  const alen = Math.hypot(sx, sy, sz);
  if (alen < 1e-6) return null;
  const axis = { x: sx / alen, y: sy / alen, z: sz / alen };
  for (let i = 0; i < Math.min(normals.length, 24); i += 1) {
    const ni = normals[i];
    if (ni && Math.abs(ni.x * axis.x + ni.y * axis.y + ni.z * axis.z) > 0.35) return null;
  }
  return { axis, vertIndices };
}

function fitCylinderBounds(
  pos: Float32Array,
  vertIndices: Set<number>,
  axis: { readonly x: number; readonly y: number; readonly z: number },
  uAxis: { readonly x: number; readonly y: number; readonly z: number },
  vAxis: { readonly x: number; readonly y: number; readonly z: number },
) {
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  let minT = Infinity;
  let maxT = -Infinity;
  for (const vi of vertIndices) {
    const px = pos[vi * 3] ?? 0;
    const py = pos[vi * 3 + 1] ?? 0;
    const pz = pos[vi * 3 + 2] ?? 0;
    const u = px * uAxis.x + py * uAxis.y + pz * uAxis.z;
    const v = px * vAxis.x + py * vAxis.y + pz * vAxis.z;
    const t = px * axis.x + py * axis.y + pz * axis.z;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
    if (t < minT) minT = t;
    if (t > maxT) maxT = t;
  }
  const cu = (minU + maxU) * 0.5;
  const cv = (minV + maxV) * 0.5;
  let rSum = 0;
  for (const vi of vertIndices) {
    const px = pos[vi * 3] ?? 0;
    const py = pos[vi * 3 + 1] ?? 0;
    const pz = pos[vi * 3 + 2] ?? 0;
    const u = px * uAxis.x + py * uAxis.y + pz * uAxis.z;
    const v = px * vAxis.x + py * vAxis.y + pz * vAxis.z;
    rSum += Math.hypot(u - cu, v - cv);
  }
  return { cu, cv, minT, maxT, radiusMm: rSum / vertIndices.size };
}

/** Estimates cylinder origin (closest free end), inward axis, radius, and length from a face group. */
export function estimateCylinderFromFaceGroup(
  mesh: CylinderMeshInput,
  faceId: number,
  hitPointMm: Vec3Mm,
): HoleCylinderAxisSpec | null {
  const group = mesh.faceGroups?.find((g) => g.faceId === faceId);
  if (!group || group.planar === true) return null;
  const startTri = Math.floor(group.start / 3);
  const endTri = Math.floor((group.start + group.count) / 3);
  if (endTri - startTri < 2) return null;
  const axisData = computeFaceTriAxis(mesh.positionsMm, mesh.indices, startTri, endTri);
  if (!axisData || axisData.vertIndices.size < 4) return null;
  const { axis, vertIndices } = axisData;
  const up = Math.abs(axis.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  const ux0 = up.y * axis.z - up.z * axis.y;
  const uy0 = up.z * axis.x - up.x * axis.z;
  const uz0 = up.x * axis.y - up.y * axis.x;
  const uLen = Math.hypot(ux0, uy0, uz0) || 1;
  const uAxis = { x: ux0 / uLen, y: uy0 / uLen, z: uz0 / uLen };
  const vAxis = {
    x: axis.y * uAxis.z - axis.z * uAxis.y,
    y: axis.z * uAxis.x - axis.x * uAxis.z,
    z: axis.x * uAxis.y - axis.y * uAxis.x,
  };
  const { cu, cv, minT, maxT, radiusMm } = fitCylinderBounds(
    mesh.positionsMm,
    vertIndices,
    axis,
    uAxis,
    vAxis,
  );
  const lengthMm = maxT - minT;
  if (!(radiusMm > 0.4) || !(lengthMm > 0.4)) return null;
  const basePt = {
    x: uAxis.x * cu + vAxis.x * cv,
    y: uAxis.y * cu + vAxis.y * cv,
    z: uAxis.z * cu + vAxis.z * cv,
  };
  const hitT = hitPointMm.x * axis.x + hitPointMm.y * axis.y + hitPointMm.z * axis.z;
  const fromMin = Math.abs(hitT - minT) <= Math.abs(hitT - maxT);
  const t0 = fromMin ? minT : maxT;
  const dir = fromMin ? axis : { x: -axis.x, y: -axis.y, z: -axis.z };
  return {
    originMm: {
      x: r3(basePt.x + axis.x * t0),
      y: r3(basePt.y + axis.y * t0),
      z: r3(basePt.z + axis.z * t0),
    },
    axis: dir,
    radiusMm: r3(radiusMm),
    lengthMm: r3(lengthMm),
  };
}
