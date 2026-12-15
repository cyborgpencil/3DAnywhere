import type {
  ApplyParametricObjectInput,
  ParametricBasePlane,
  ParametricContourBuildSpec,
  ParametricContourPoint,
  ParametricFeatureBuildSpec,
  ParametricPlaneBuildSpec,
  ParametricSketchBuildSpec,
  Vec2Mm,
  Vec3,
} from '@3da/core';
import { appendSweepFeature, resolveCustomPlaneFrame } from './parametricGhostSweep';

export type ParametricGhostMeshData = {
  readonly positionsMm: Float32Array;
  readonly indices: Uint32Array;
  readonly normals: Float32Array;
  readonly triangleCount: number;
};

type Frame3D = {
  readonly origin: Vec3;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
  readonly normal: Vec3;
};

const BASE_FRAMES: Readonly<Record<ParametricBasePlane, Frame3D>> = {
  XY: {
    origin: { x: 0, y: 0, z: 0 },
    xAxis: { x: 1, y: 0, z: 0 },
    yAxis: { x: 0, y: 1, z: 0 },
    normal: { x: 0, y: 0, z: 1 },
  },
  XZ: {
    origin: { x: 0, y: 0, z: 0 },
    xAxis: { x: 1, y: 0, z: 0 },
    yAxis: { x: 0, y: 0, z: -1 },
    normal: { x: 0, y: 1, z: 0 },
  },
  YZ: {
    origin: { x: 0, y: 0, z: 0 },
    xAxis: { x: 0, y: 1, z: 0 },
    yAxis: { x: 0, y: 0, z: 1 },
    normal: { x: 1, y: 0, z: 0 },
  },
};

function planeFrame(spec: ParametricPlaneBuildSpec): Frame3D {
  return resolveCustomPlaneFrame(spec, BASE_FRAMES);
}

function to3D(frame: Frame3D, pt: Vec2Mm, offsetAlongNormal = 0): Vec3 {
  return {
    x:
      frame.origin.x +
      frame.xAxis.x * pt.x +
      frame.yAxis.x * pt.y +
      frame.normal.x * offsetAlongNormal,
    y:
      frame.origin.y +
      frame.xAxis.y * pt.x +
      frame.yAxis.y * pt.y +
      frame.normal.y * offsetAlongNormal,
    z:
      frame.origin.z +
      frame.xAxis.z * pt.x +
      frame.yAxis.z * pt.y +
      frame.normal.z * offsetAlongNormal,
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
  const angM = Math.atan2(mid.y - cy, mid.x - cx);
  const angB = Math.atan2(b.y - cy, b.x - cx);
  const normAngle = (t: number) => {
    let v = (t - angA) % (2 * Math.PI);
    if (v < 0) v += 2 * Math.PI;
    return v;
  };
  const dm = normAngle(angM);
  let db = normAngle(angB);
  if (dm > db) db -= 2 * Math.PI;
  const out: Vec2Mm[] = [];
  for (let i = 1; i <= steps; i += 1) {
    const theta = angA + (db * i) / steps;
    out.push({ x: cx + r * Math.cos(theta), y: cy + r * Math.sin(theta) });
  }
  return out;
}

function contourToLoop(contour: ParametricContourBuildSpec): Vec2Mm[] {
  const pts: Vec2Mm[] = [{ x: contour.start.x, y: contour.start.y }];
  let cur: ParametricContourPoint = contour.start;
  for (const seg of contour.segments) {
    if (seg.kind === 'arc') {
      pts.push(...sampleArc3Pt(cur, seg.mid, seg.to));
    } else {
      pts.push({ x: seg.to.x, y: seg.to.y });
    }
    cur = seg.to;
  }
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (first && last && Math.hypot(last.x - first.x, last.y - first.y) < 1e-4) pts.pop();
  return pts;
}

function roundedRectLoop(x: number, y: number, w: number, h: number, rawR: number): Vec2Mm[] {
  const r = Math.max(0, Math.min(rawR, w / 2 - 0.01, h / 2 - 0.01));
  if (r < 0.05) {
    return [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
  }
  const corners: readonly { readonly cx: number; readonly cy: number; readonly a0: number }[] = [
    { cx: x + w - r, cy: y + r, a0: -Math.PI / 2 },
    { cx: x + w - r, cy: y + h - r, a0: 0 },
    { cx: x + r, cy: y + h - r, a0: Math.PI / 2 },
    { cx: x + r, cy: y + r, a0: Math.PI },
  ];
  const pts: Vec2Mm[] = [];
  const segs = 4;
  for (const corner of corners) {
    for (let i = 0; i <= segs; i += 1) {
      const a = corner.a0 + (Math.PI / 2) * (i / segs);
      pts.push({ x: corner.cx + r * Math.cos(a), y: corner.cy + r * Math.sin(a) });
    }
  }
  return pts;
}

function sketchToLoops(sketch: ParametricSketchBuildSpec): Vec2Mm[][] {
  const loops: Vec2Mm[][] = [];
  for (const r of sketch.rects) {
    if (r.w <= 0 || r.h <= 0) continue;
    loops.push([
      { x: r.x, y: r.y },
      { x: r.x + r.w, y: r.y },
      { x: r.x + r.w, y: r.y + r.h },
      { x: r.x, y: r.y + r.h },
    ]);
  }
  for (const c of sketch.circles ?? []) {
    if (c.d <= 0) continue;
    const rad = c.d / 2;
    const n = 16;
    const pts: Vec2Mm[] = [];
    for (let i = 0; i < n; i += 1) {
      const a = (2 * Math.PI * i) / n;
      pts.push({ x: c.x + rad * Math.cos(a), y: c.y + rad * Math.sin(a) });
    }
    loops.push(pts);
  }
  for (const g of sketch.polygons ?? []) {
    const n = Math.max(3, Math.round(g.sides));
    if (g.r <= 0) continue;
    const pts: Vec2Mm[] = [];
    for (let i = 0; i < n; i += 1) {
      const a = (2 * Math.PI * i) / n;
      pts.push({ x: g.x + g.r * Math.cos(a), y: g.y + g.r * Math.sin(a) });
    }
    loops.push(pts);
  }
  for (const rr of sketch.roundedRects ?? []) {
    if (rr.w > 0 && rr.h > 0) loops.push(roundedRectLoop(rr.x, rr.y, rr.w, rr.h, rr.r));
  }
  for (const cr of sketch.chamferedRects ?? []) {
    if (cr.w <= 0 || cr.h <= 0) continue;
    const c = Math.max(0, Math.min(cr.c, cr.w / 2 - 0.01, cr.h / 2 - 0.01));
    loops.push([
      { x: cr.x + c, y: cr.y },
      { x: cr.x + cr.w - c, y: cr.y },
      { x: cr.x + cr.w, y: cr.y + c },
      { x: cr.x + cr.w, y: cr.y + cr.h - c },
      { x: cr.x + cr.w - c, y: cr.y + cr.h },
      { x: cr.x + c, y: cr.y + cr.h },
      { x: cr.x, y: cr.y + cr.h - c },
      { x: cr.x, y: cr.y + c },
    ]);
  }
  for (const ct of sketch.contours ?? []) {
    const pts = contourToLoop(ct);
    if (pts.length >= 3) loops.push(pts);
  }
  return loops;
}

function signedArea2D(loop: readonly Vec2Mm[]): number {
  let area = 0;
  for (let i = 0; i < loop.length; i += 1) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    if (a && b) area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

function ensureCCW(loop: readonly Vec2Mm[]): Vec2Mm[] {
  const clean: Vec2Mm[] = [];
  for (const p of loop) {
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 1e-5) clean.push(p);
  }
  const first = clean[0];
  const last = clean[clean.length - 1];
  if (first && last && clean.length > 2 && Math.hypot(first.x - last.x, first.y - last.y) < 1e-5) {
    clean.pop();
  }
  return signedArea2D(clean) < 0 ? clean.reverse() : clean;
}

function pointInTri(p: Vec2Mm, a: Vec2Mm, b: Vec2Mm, c: Vec2Mm): boolean {
  const c1 = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  const c2 = (c.x - b.x) * (p.y - b.y) - (c.y - b.y) * (p.x - b.x);
  const c3 = (a.x - c.x) * (p.y - c.y) - (a.y - c.y) * (p.x - c.x);
  return c1 >= -1e-6 && c2 >= -1e-6 && c3 >= -1e-6;
}

function triangulateCCW(pts: readonly Vec2Mm[]): number[] {
  const n = pts.length;
  if (n < 3) return [];
  if (n === 3) return [0, 1, 2];
  const idx = Array.from({ length: n }, (_, i) => i);
  const tris: number[] = [];
  let guard = n * n + 10;
  while (idx.length > 3 && guard > 0) {
    guard -= 1;
    let clipped = false;
    for (let i = 0; i < idx.length; i += 1) {
      const i0 = idx[(i - 1 + idx.length) % idx.length];
      const i1 = idx[i];
      const i2 = idx[(i + 1) % idx.length];
      if (i0 === undefined || i1 === undefined || i2 === undefined) continue;
      const a = pts[i0];
      const b = pts[i1];
      const c = pts[i2];
      if (!a || !b || !c) continue;
      const crossZ = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (crossZ <= 1e-6) continue;
      let containsOther = false;
      for (const k of idx) {
        if (k === i0 || k === i1 || k === i2) continue;
        const p = pts[k];
        if (p && pointInTri(p, a, b, c)) {
          containsOther = true;
          break;
        }
      }
      if (containsOther) continue;
      tris.push(i0, i1, i2);
      idx.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (idx.length === 3 && idx[0] !== undefined && idx[1] !== undefined && idx[2] !== undefined) {
    tris.push(idx[0], idx[1], idx[2]);
  } else if (tris.length === 0) {
    for (let i = 1; i + 1 < n; i += 1) tris.push(0, i, i + 1);
  }
  return tris;
}

type MeshAccumulator = {
  readonly positions: number[];
  readonly normals: number[];
  readonly indices: number[];
};

function pushTri(acc: MeshAccumulator, a: Vec3, b: Vec3, c: Vec3, flip: boolean): void {
  const p1 = flip ? c : b;
  const p2 = flip ? b : c;
  const ux = p1.x - a.x;
  const uy = p1.y - a.y;
  const uz = p1.z - a.z;
  const vx = p2.x - a.x;
  const vy = p2.y - a.y;
  const vz = p2.z - a.z;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  const base = acc.positions.length / 3;
  acc.positions.push(a.x, a.y, a.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
  const nnx = nx / len;
  const nny = ny / len;
  const nnz = nz / len;
  acc.normals.push(nnx, nny, nnz, nnx, nny, nnz, nnx, nny, nnz);
  acc.indices.push(base, base + 1, base + 2);
}

function appendExtrudedLoop(
  acc: MeshAccumulator,
  frame: Frame3D,
  rawLoop: readonly Vec2Mm[],
  signedDist: number,
): void {
  if (Math.abs(signedDist) < 1e-4) return;
  const loop = ensureCCW(rawLoop);
  if (loop.length < 3) return;
  const tris = triangulateCCW(loop);
  const bot = loop.map((p) => to3D(frame, p, 0));
  const top = loop.map((p) => to3D(frame, p, signedDist));
  const neg = signedDist < 0;
  for (let i = 0; i + 2 < tris.length; i += 3) {
    const a = tris[i];
    const b = tris[i + 1];
    const c = tris[i + 2];
    if (a === undefined || b === undefined || c === undefined) continue;
    const ba = bot[a];
    const bb = bot[b];
    const bc = bot[c];
    const ta = top[a];
    const tb = top[b];
    const tc = top[c];
    if (ba && bb && bc) pushTri(acc, ba, bb, bc, !neg);
    if (ta && tb && tc) pushTri(acc, ta, tb, tc, neg);
  }
  const n = loop.length;
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    const b0 = bot[i];
    const b1 = bot[j];
    const t0 = top[i];
    const t1 = top[j];
    if (!b0 || !b1 || !t0 || !t1) continue;
    pushTri(acc, b0, b1, t1, neg);
    pushTri(acc, b0, t1, t0, neg);
  }
}

function resampleLoop(raw: readonly Vec2Mm[], count: number): Vec2Mm[] {
  const loop = ensureCCW(raw);
  if (loop.length === 0) return [];
  const out: Vec2Mm[] = [];
  for (let i = 0; i < count; i += 1) {
    const t = (i / count) * loop.length;
    const idx = Math.floor(t) % loop.length;
    const next = (idx + 1) % loop.length;
    const frac = t - Math.floor(t);
    const p0 = loop[idx];
    const p1 = loop[next];
    if (p0 && p1) {
      out.push({ x: p0.x + (p1.x - p0.x) * frac, y: p0.y + (p1.y - p0.y) * frac });
    }
  }
  return out;
}

function appendLoftFeature(
  acc: MeshAccumulator,
  feature: ParametricFeatureBuildSpec,
  sketches: ReadonlyMap<string, ParametricSketchBuildSpec>,
  frames: ReadonlyMap<string, Frame3D>,
): void {
  const ids = feature.profileSketchIds ?? [feature.sketchId];
  if (ids.length < 2) return;
  const rings: Vec3[][] = [];
  let first2D: Vec2Mm[] | null = null;
  let firstFrame: Frame3D | null = null;
  let last2D: Vec2Mm[] | null = null;
  let lastFrame: Frame3D | null = null;
  const SAMPLES = 20;
  for (const sid of ids) {
    const sk = sketches.get(sid);
    if (!sk) continue;
    const loops = sketchToLoops(sk);
    const primary = loops[0];
    if (!primary) continue;
    const fr = (sk.planeId ? frames.get(sk.planeId) : undefined) ?? BASE_FRAMES[sk.base ?? 'XY'];
    const sampled = resampleLoop(primary, SAMPLES);
    if (sampled.length < 3) continue;
    if (!first2D) {
      first2D = sampled;
      firstFrame = fr;
    }
    last2D = sampled;
    lastFrame = fr;
    rings.push(sampled.map((pt) => to3D(fr, pt, 0)));
  }
  for (let r = 0; r + 1 < rings.length; r += 1) {
    const a = rings[r];
    const b = rings[r + 1];
    if (!a || !b || a.length !== b.length) continue;
    const n = a.length;
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      const a0 = a[i];
      const a1 = a[j];
      const b0 = b[i];
      const b1 = b[j];
      if (!a0 || !a1 || !b0 || !b1) continue;
      pushTri(acc, a0, a1, b1, false);
      pushTri(acc, a0, b1, b0, false);
    }
  }
  if (first2D && firstFrame) {
    const tris = triangulateCCW(first2D);
    const pts3 = first2D.map((pt) => to3D(firstFrame, pt, 0));
    for (let i = 0; i + 2 < tris.length; i += 3) {
      const i0 = tris[i];
      const i1 = tris[i + 1];
      const i2 = tris[i + 2];
      if (i0 === undefined || i1 === undefined || i2 === undefined) continue;
      const p0 = pts3[i0];
      const p1 = pts3[i1];
      const p2 = pts3[i2];
      if (p0 && p1 && p2) pushTri(acc, p0, p1, p2, true);
    }
  }
  if (last2D && lastFrame) {
    const tris = triangulateCCW(last2D);
    const pts3 = last2D.map((pt) => to3D(lastFrame, pt, 0));
    for (let i = 0; i + 2 < tris.length; i += 3) {
      const i0 = tris[i];
      const i1 = tris[i + 1];
      const i2 = tris[i + 2];
      if (i0 === undefined || i1 === undefined || i2 === undefined) continue;
      const p0 = pts3[i0];
      const p1 = pts3[i1];
      const p2 = pts3[i2];
      if (p0 && p1 && p2) pushTri(acc, p0, p1, p2, false);
    }
  }
}

/**
 * Synthesizes fast low-detail preview meshes directly from a parametric build plan without
 * invoking OCCT, keeping interactive ghost updates smooth across every parametric generator.
 */
export function buildParametricGhostMeshes(
  plan: ApplyParametricObjectInput | null | undefined,
): readonly ParametricGhostMeshData[] {
  if (!plan || plan.features.length === 0) return [];
  const frames = new Map<string, Frame3D>();
  for (const p of plan.planes) frames.set(p.id, planeFrame(p));
  const sketches = new Map<string, ParametricSketchBuildSpec>();
  for (const s of plan.sketches) sketches.set(s.id, s);

  const acc: MeshAccumulator = { positions: [], normals: [], indices: [] };
  for (const feat of plan.features) {
    if (feat.op === 'cut') continue;
    if (feat.kind === 'sweep' && feat.pathSketchId) {
      appendSweepFeature(acc, feat, sketches, frames, BASE_FRAMES);
      continue;
    }
    if (feat.kind === 'loft' || (feat.profileSketchIds && feat.profileSketchIds.length >= 2)) {
      appendLoftFeature(acc, feat, sketches, frames);
      continue;
    }
    const sk = sketches.get(feat.sketchId);
    if (!sk) continue;
    const fr = (sk.planeId ? frames.get(sk.planeId) : undefined) ?? BASE_FRAMES[sk.base ?? 'XY'];
    const neg = feat.direction === 'negative' || (feat.direction === undefined && feat.negative);
    const signedDist = neg ? -feat.distanceMm : feat.distanceMm;
    for (const loop of sketchToLoops(sk)) {
      appendExtrudedLoop(acc, fr, loop, signedDist);
    }
  }
  if (acc.indices.length < 3) return [];
  return [
    {
      positionsMm: new Float32Array(acc.positions),
      normals: new Float32Array(acc.normals),
      indices: new Uint32Array(acc.indices),
      triangleCount: acc.indices.length / 3,
    },
  ];
}
