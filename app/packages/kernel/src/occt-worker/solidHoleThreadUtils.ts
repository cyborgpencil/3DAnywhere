import { draw, Plane, revolution, type Shape3D, type Sketch } from 'replicad';
import type { HoleThreadSpec, ThreadGeometryParams, Vec2Mm, Vec3, Vec3Mm } from '@3da/core';
import type { KernelProfile2D } from '../protocol/types';

export const OVER_CUT_MM = 0.25;
export const r3 = (n: number): number => Math.round(n * 1000) / 1000;

export function asTuple(v: Vec3): [number, number, number] {
  return [v.x, v.y, v.z];
}

export function addVec(p: Vec3Mm, dir: Vec3, dist: number): Vec3Mm {
  return { x: p.x + dir.x * dist, y: p.y + dir.y * dist, z: p.z + dir.z * dist };
}

export function normVec(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len > 1e-9 ? { x: v.x / len, y: v.y / len, z: v.z / len } : { x: 0, y: 0, z: 1 };
}

export function crossVec(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

export function rotateAroundAxis(v: Vec3, axis: Vec3, deg: number): Vec3 {
  if (Math.abs(deg) <= 1e-6) return v;
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const kDotV = axis.x * v.x + axis.y * v.y + axis.z * v.z;
  const kCrossV = crossVec(axis, v);
  return normVec({
    x: v.x * c + kCrossV.x * s + axis.x * kDotV * (1 - c),
    y: v.y * c + kCrossV.y * s + axis.y * kDotV * (1 - c),
    z: v.z * c + kCrossV.z * s + axis.z * kDotV * (1 - c),
  });
}

export function perpAxis(axis: Vec3, hint?: Vec3): Vec3 {
  if (hint) {
    const dot = hint.x * axis.x + hint.y * axis.y + hint.z * axis.z;
    const proj = { x: hint.x - dot * axis.x, y: hint.y - dot * axis.y, z: hint.z - dot * axis.z };
    if (Math.hypot(proj.x, proj.y, proj.z) > 1e-4) {
      return normVec(proj);
    }
  }
  const ref = Math.abs(axis.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  return normVec(crossVec(ref, axis));
}

export function threadSpecToGeom(ts: HoleThreadSpec): ThreadGeometryParams {
  return {
    standard: ts.standard,
    majorDiaMm: ts.majorDiaMm,
    pitchMm: ts.pitchMm,
    starts: ts.starts,
    leadMm: ts.leadMm,
    hand: ts.leftHand ? 'left' : 'right',
    flankAngleDeg: ts.flankAngleDeg,
    crestFlatMm: ts.crestFlatMm,
    rootFlatMm: ts.rootFlatMm,
    screwMinorDiaMm: ts.minorDiaMm,
    pitchDiaMm: r3((ts.majorDiaMm + ts.minorDiaMm) * 0.5),
    nutMajorDiaMm: ts.majorDiaMm,
    nutMinorDiaMm: ts.minorDiaMm,
    radialClearanceMm: ts.radialClearanceMm,
    standardLabel: ts.system,
  };
}

export function buildRevolvedRingCut(args: {
  readonly entryMm: Vec3Mm;
  readonly inward: Vec3;
  readonly xAxis: Vec3;
  readonly ringPointsRZ: readonly Vec2Mm[];
  readonly seamAngleDeg?: number | undefined;
}): Shape3D {
  const rotXAxis = rotateAroundAxis(args.xAxis, args.inward, args.seamAngleDeg ?? 0);
  const outward = { x: -args.inward.x, y: -args.inward.y, z: -args.inward.z };
  const merYAxis = normVec(crossVec(outward, rotXAxis));
  const meridianPlane = new Plane(asTuple(args.entryMm), asTuple(rotXAxis), asTuple(merYAxis));
  const pts = args.ringPointsRZ;
  const first = pts[0] ?? { x: 1, y: 0 };
  let poly: ReturnType<typeof draw> | null = null;
  for (let i = 0; i < pts.length; i += 1) {
    const pt = pts[i];
    if (!pt) continue;
    poly = poly ? poly.lineTo([pt.x, pt.y]) : draw([pt.x, pt.y]);
  }
  const sketched = (poly ?? draw([first.x, first.y]))
    .close()
    .sketchOnPlane(meridianPlane) as Sketch;
  const face = sketched.face();
  try {
    return revolution(face, asTuple(args.entryMm), asTuple(args.inward), 360);
  } finally {
    face.delete();
    sketched.delete();
    meridianPlane.delete();
  }
}

export function makeMeridianProfile(
  id: string,
  originMm: Vec3Mm,
  merNormal: Vec3,
  xAxis: Vec3,
  pts: readonly Vec2Mm[],
): KernelProfile2D {
  const first = pts[0] ?? { x: 0, y: 0 };
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    id,
    closed: true,
    boundsMm: { minX, maxX, minY, maxY },
    planeOriginMm: originMm,
    planeNormal: merNormal,
    planeXAxis: xAxis,
    loopsMm: [
      {
        pointsMm: [...pts],
        startMm: { x: first.x, y: first.y },
        segmentsMm: pts.map((_p, idx) => {
          const next = pts[(idx + 1) % pts.length] ?? first;
          return { kind: 'line' as const, endMm: { x: next.x, y: next.y } };
        }),
      },
    ],
  };
}
