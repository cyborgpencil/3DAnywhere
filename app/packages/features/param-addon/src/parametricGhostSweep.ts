import type {
  ParametricBasePlane,
  ParametricContourPoint,
  ParametricFeatureBuildSpec,
  ParametricPlaneBuildSpec,
  ParametricSketchBuildSpec,
  Vec2Mm,
  Vec3,
} from '@3da/core';

export type GhostFrame3D = {
  readonly origin: Vec3;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
  readonly normal: Vec3;
};

export type GhostMeshAcc = {
  readonly positions: number[];
  readonly normals: number[];
  readonly indices: number[];
};

function norm3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len > 1e-8 ? { x: v.x / len, y: v.y / len, z: v.z / len } : { x: 0, y: 0, z: 1 };
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

/** Resolves explicit custom free frame or base+offset frame for ghost mesh generation. */
export function resolveCustomPlaneFrame(
  spec: ParametricPlaneBuildSpec,
  baseFrames: Readonly<Record<ParametricBasePlane, GhostFrame3D>>,
): GhostFrame3D {
  if (spec.frame) {
    const n = norm3(spec.frame.normal);
    const x = norm3(spec.frame.xAxis);
    const y = norm3(cross3(n, x));
    return { origin: spec.frame.originMm, xAxis: x, yAxis: y, normal: n };
  }
  const base = baseFrames[spec.base ?? 'XY'];
  return {
    origin: {
      x: base.normal.x * spec.offsetMm,
      y: base.normal.y * spec.offsetMm,
      z: base.normal.z * spec.offsetMm,
    },
    xAxis: base.xAxis,
    yAxis: base.yAxis,
    normal: base.normal,
  };
}

function pushTri(acc: GhostMeshAcc, a: Vec3, b: Vec3, c: Vec3, flip: boolean): void {
  const p1 = flip ? c : b;
  const p2 = flip ? b : c;
  const ux = p1.x - a.x;
  const uy = p1.y - a.y;
  const uz = p1.z - a.z;
  const vx = p2.x - a.x;
  const vy = p2.y - a.y;
  const vz = p2.z - a.z;
  const n = norm3({ x: uy * vz - uz * vy, y: uz * vx - ux * vz, z: ux * vy - uy * vx });
  const baseIdx = acc.positions.length / 3;
  for (const pt of [a, p1, p2]) {
    acc.positions.push(pt.x, pt.y, pt.z);
    acc.normals.push(n.x, n.y, n.z);
  }
  acc.indices.push(baseIdx, baseIdx + 1, baseIdx + 2);
}

function to3D(fr: GhostFrame3D, pt: Vec2Mm): Vec3 {
  return {
    x: fr.origin.x + fr.xAxis.x * pt.x + fr.yAxis.x * pt.y,
    y: fr.origin.y + fr.xAxis.y * pt.x + fr.yAxis.y * pt.y,
    z: fr.origin.z + fr.xAxis.z * pt.x + fr.yAxis.z * pt.y,
  };
}

function sampleArc3Pt(
  a: ParametricContourPoint,
  mid: ParametricContourPoint,
  b: ParametricContourPoint,
  steps = 6,
): Vec2Mm[] {
  const d = 2 * (a.x * (mid.y - b.y) + mid.x * (b.y - a.y) + b.x * (a.y - mid.y));
  if (Math.abs(d) < 1e-6) return [b];
  const a2 = a.x * a.x + a.y * a.y;
  const m2 = mid.x * mid.x + mid.y * mid.y;
  const b2 = b.x * b.x + b.y * b.y;
  const cx = (a2 * (mid.y - b.y) + m2 * (b.y - a.y) + b2 * (a.y - mid.y)) / d;
  const cy = (a2 * (b.x - mid.x) + m2 * (a.x - b.x) + b2 * (mid.x - a.x)) / d;
  const r = Math.hypot(a.x - cx, a.y - cy);
  if (!Number.isFinite(r) || r > 1e5) return [b];
  const angA = Math.atan2(a.y - cy, a.x - cx);
  const normAngle = (t: number) => {
    const v = (t - angA) % (2 * Math.PI);
    return v < 0 ? v + 2 * Math.PI : v;
  };
  const dm = normAngle(Math.atan2(mid.y - cy, mid.x - cx));
  let db = normAngle(Math.atan2(b.y - cy, b.x - cx));
  if (dm > db) db -= 2 * Math.PI;
  const out: Vec2Mm[] = [];
  for (let i = 1; i <= steps; i += 1) {
    const theta = angA + (db * i) / steps;
    out.push({ x: cx + r * Math.cos(theta), y: cy + r * Math.sin(theta) });
  }
  return out;
}

function buildSweepSpine3D(sk: ParametricSketchBuildSpec, fr: GhostFrame3D): Vec3[] {
  const contour = sk.contours?.[0];
  if (!contour) return [];
  const pts2: Vec2Mm[] = [{ x: contour.start.x, y: contour.start.y }];
  let cur: ParametricContourPoint = contour.start;
  for (const seg of contour.segments) {
    if (seg.kind === 'arc') pts2.push(...sampleArc3Pt(cur, seg.mid, seg.to, 6));
    else pts2.push({ x: seg.to.x, y: seg.to.y });
    cur = seg.to;
  }
  const out: Vec3[] = [];
  for (const pt2 of pts2) {
    const pt3 = to3D(fr, pt2);
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt3.x - prev.x, pt3.y - prev.y, pt3.z - prev.z) > 1e-4) {
      out.push(pt3);
    }
  }
  return out;
}

/** Appends a low-poly tubular sweep preview mesh for round parametric hook wires. */
export function appendSweepFeature(
  acc: GhostMeshAcc,
  feat: ParametricFeatureBuildSpec,
  sketches: ReadonlyMap<string, ParametricSketchBuildSpec>,
  frames: ReadonlyMap<string, GhostFrame3D>,
  baseFrames: Readonly<Record<ParametricBasePlane, GhostFrame3D>>,
): void {
  if (!feat.pathSketchId) return;
  const profSk = sketches.get(feat.sketchId);
  const pathSk = sketches.get(feat.pathSketchId);
  if (!profSk || !pathSk) return;
  const r = (profSk.circles?.[0]?.d ?? 6) * 0.5;
  if (!(r > 0)) return;
  const pathFr =
    (pathSk.planeId ? frames.get(pathSk.planeId) : undefined) ?? baseFrames[pathSk.base ?? 'XY'];
  const spine = buildSweepSpine3D(pathSk, pathFr);
  if (spine.length < 2) return;

  const sides = 12;
  const upRef = pathFr.normal;
  const rings: Vec3[][] = [];
  for (let i = 0; i < spine.length; i += 1) {
    const pPrev = spine[Math.max(0, i - 1)] ?? spine[0];
    const pNext = spine[Math.min(spine.length - 1, i + 1)] ?? spine[spine.length - 1];
    const pCur = spine[i];
    if (!pPrev || !pNext || !pCur) continue;
    const t = norm3({ x: pNext.x - pPrev.x, y: pNext.y - pPrev.y, z: pNext.z - pPrev.z });
    const rawB = cross3(t, upRef);
    const bLen = Math.hypot(rawB.x, rawB.y, rawB.z);
    const b = bLen > 1e-5 ? norm3(rawB) : norm3(cross3(t, { x: 1, y: 0, z: 0 }));
    const n = norm3(cross3(b, t));
    const ring: Vec3[] = [];
    for (let s = 0; s < sides; s += 1) {
      const ang = (s * 2 * Math.PI) / sides;
      const ca = Math.cos(ang) * r;
      const sa = Math.sin(ang) * r;
      ring.push({
        x: pCur.x + b.x * ca + n.x * sa,
        y: pCur.y + b.y * ca + n.y * sa,
        z: pCur.z + b.z * ca + n.z * sa,
      });
    }
    rings.push(ring);
  }
  for (let i = 0; i + 1 < rings.length; i += 1) {
    const a = rings[i];
    const b = rings[i + 1];
    if (!a || !b) continue;
    for (let s = 0; s < sides; s += 1) {
      const sNext = (s + 1) % sides;
      const a0 = a[s];
      const a1 = a[sNext];
      const b0 = b[s];
      const b1 = b[sNext];
      if (!a0 || !a1 || !b0 || !b1) continue;
      pushTri(acc, a0, a1, b1, false);
      pushTri(acc, a0, b1, b0, false);
    }
  }
  const firstRing = rings[0];
  const firstCenter = spine[0];
  if (firstRing && firstCenter) {
    for (let s = 0; s < sides; s += 1) {
      const p1 = firstRing[s];
      const p2 = firstRing[(s + 1) % sides];
      if (p1 && p2) pushTri(acc, firstCenter, p1, p2, true);
    }
  }
  const lastRing = rings[rings.length - 1];
  const lastCenter = spine[spine.length - 1];
  if (lastRing && lastCenter) {
    for (let s = 0; s < sides; s += 1) {
      const p1 = lastRing[s];
      const p2 = lastRing[(s + 1) % sides];
      if (p1 && p2) pushTri(acc, lastCenter, p1, p2, false);
    }
  }
}
