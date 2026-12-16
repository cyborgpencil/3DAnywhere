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
import { appendParametricHoleFeature } from './parametricGhostHole';
import {
  appendCircularPatternFeature,
  appendRevolveFeature,
  type GhostTri,
} from './parametricGhostRevolve';
import {
  appendHelixSweepFeature,
  appendSweepFeature,
  finalizeGhostAcc,
  fingerprintGhostAccumulators,
  pushTri,
  resolveCustomPlaneFrame,
  sampleArc3Pt,
  to3D,
  type GhostMeshAcc,
} from './parametricGhostSweep';

export type ParametricGhostMeshData = {
  readonly positionsMm: Float32Array;
  readonly indices: Uint32Array;
  readonly normals: Float32Array;
  readonly triangleCount: number;
};

export type ParametricGhostPreviewData = {
  readonly meshes: readonly ParametricGhostMeshData[];
  readonly cutMeshes: readonly ParametricGhostMeshData[];
  readonly addTriangles: number;
  readonly cutTriangles: number;
  readonly fingerprint: string;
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

function appendExtrudedLoop(
  acc: GhostMeshAcc,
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

function tryStarFanCap(
  acc: GhostMeshAcc,
  pts2D: readonly Vec2Mm[],
  frame: Frame3D,
  flip: boolean,
): boolean {
  const n = pts2D.length;
  if (n < 3) return false;
  let cx = 0;
  let cy = 0;
  for (const p of pts2D) {
    cx += p.x;
    cy += p.y;
  }
  cx /= n;
  cy /= n;
  for (let i = 0; i < n; i += 1) {
    const a = pts2D[i];
    const b = pts2D[(i + 1) % n];
    if (!a || !b) return false;
    if ((a.x - cx) * (b.y - cy) - (a.y - cy) * (b.x - cx) <= 1e-6) return false;
  }
  const center3 = to3D(frame, { x: cx, y: cy }, 0);
  const ring3 = pts2D.map((pt) => to3D(frame, pt, 0));
  for (let i = 0; i < n; i += 1) {
    const a = ring3[i];
    const b = ring3[(i + 1) % n];
    if (a && b) pushTri(acc, center3, a, b, flip);
  }
  return true;
}

function appendLoftCap(
  acc: GhostMeshAcc,
  pts2D: Vec2Mm[] | null,
  frame: Frame3D | null,
  flip: boolean,
): void {
  if (!pts2D || !frame) return;
  if (pts2D.length > 24 && tryStarFanCap(acc, pts2D, frame, flip)) return;
  const tris = triangulateCCW(pts2D);
  const pts3 = pts2D.map((pt) => to3D(frame, pt, 0));
  for (let i = 0; i + 2 < tris.length; i += 3) {
    const i0 = tris[i];
    const i1 = tris[i + 1];
    const i2 = tris[i + 2];
    if (i0 === undefined || i1 === undefined || i2 === undefined) continue;
    const p0 = pts3[i0];
    const p1 = pts3[i1];
    const p2 = pts3[i2];
    if (p0 && p1 && p2) pushTri(acc, p0, p1, p2, flip);
  }
}

function appendLoftSectionChain(
  acc: GhostMeshAcc,
  sections: readonly { readonly frame: Frame3D; readonly loop: readonly Vec2Mm[] }[],
): void {
  const SAMPLES = 20;
  const normalizedLoops = sections.map((sec) => ensureCCW(sec.loop));
  const firstLen = normalizedLoops[0]?.length ?? 0;
  const uniformVertexCount =
    firstLen >= 3 && firstLen <= 256 && normalizedLoops.every((l) => l.length === firstLen);
  const rings: Vec3[][] = [];
  let first2D: Vec2Mm[] | null = null;
  let firstFrame: Frame3D | null = null;
  let last2D: Vec2Mm[] | null = null;
  let lastFrame: Frame3D | null = null;
  for (let i = 0; i < sections.length; i += 1) {
    const sec = sections[i];
    const raw = normalizedLoops[i];
    if (!sec || !raw) continue;
    const sampled = uniformVertexCount ? raw : resampleLoop(raw, SAMPLES);
    if (sampled.length < 3) continue;
    if (!first2D) {
      first2D = sampled;
      firstFrame = sec.frame;
    }
    last2D = sampled;
    lastFrame = sec.frame;
    rings.push(sampled.map((pt) => to3D(sec.frame, pt, 0)));
  }
  for (let r = 0; r + 1 < rings.length; r += 1) {
    const a = rings[r];
    const b = rings[r + 1];
    if (!a || !b || a.length !== b.length) continue;
    for (let i = 0; i < a.length; i += 1) {
      const j = (i + 1) % a.length;
      const a0 = a[i];
      const a1 = a[j];
      const b0 = b[i];
      const b1 = b[j];
      if (a0 && a1 && b0 && b1) {
        pushTri(acc, a0, a1, b1, false);
        pushTri(acc, a0, b1, b0, false);
      }
    }
  }
  appendLoftCap(acc, first2D, firstFrame, true);
  appendLoftCap(acc, last2D, lastFrame, false);
}

function appendLoftFeature(
  acc: GhostMeshAcc,
  feature: ParametricFeatureBuildSpec,
  sketches: ReadonlyMap<string, ParametricSketchBuildSpec>,
  frames: ReadonlyMap<string, Frame3D>,
): void {
  const ids = feature.profileSketchIds ?? [feature.sketchId];
  if (ids.length < 2) return;
  const resolved: { readonly frame: Frame3D; readonly loops: readonly Vec2Mm[][] }[] = [];
  for (const sid of ids) {
    const sk = sketches.get(sid);
    if (!sk) continue;
    const loops = sketchToLoops(sk);
    if (loops.length === 0) continue;
    const fr = (sk.planeId ? frames.get(sk.planeId) : undefined) ?? BASE_FRAMES[sk.base ?? 'XY'];
    resolved.push({ frame: fr, loops });
  }
  if (resolved.length < 2) return;
  const loopCount = Math.min(...resolved.map((item) => item.loops.length));
  for (let loopIdx = 0; loopIdx < loopCount; loopIdx += 1) {
    const sections = resolved.map((item) => ({
      frame: item.frame,
      loop: item.loops[loopIdx] as readonly Vec2Mm[],
    }));
    appendLoftSectionChain(acc, sections);
  }
}

/**
 * Synthesizes fast low-detail preview meshes directly from a parametric build plan without
 * invoking OCCT, capturing both additive geometry and subtractive cut features plus a change fingerprint.
 */
export function buildParametricGhostPreview(
  plan: ApplyParametricObjectInput | null | undefined,
): ParametricGhostPreviewData {
  if (!plan || plan.features.length === 0) {
    return { meshes: [], cutMeshes: [], addTriangles: 0, cutTriangles: 0, fingerprint: '' };
  }
  const frames = new Map<string, Frame3D>();
  for (const p of plan.planes) frames.set(p.id, planeFrame(p));
  const sketches = new Map<string, ParametricSketchBuildSpec>();
  for (const s of plan.sketches) sketches.set(s.id, s);

  const addAcc: GhostMeshAcc = { positions: [], normals: [], indices: [] };
  const cutAcc: GhostMeshAcc = { positions: [], normals: [], indices: [] };
  const bodyTris = new Map<string, GhostTri[]>();
  for (const feat of plan.features) {
    const acc = feat.op === 'cut' ? cutAcc : addAcc;
    if (feat.kind === 'hole') {
      appendParametricHoleFeature(cutAcc, feat);
      continue;
    }
    if (feat.kind === 'circular-pattern') {
      appendCircularPatternFeature(acc, feat, bodyTris);
      continue;
    }
    if (feat.kind === 'sweep' && feat.helix) {
      appendHelixSweepFeature(acc, feat, sketches, frames, BASE_FRAMES);
      continue;
    }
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
    if (feat.kind === 'revolve') {
      appendRevolveFeature(acc, feat, sk, fr, sketchToLoops(sk), bodyTris);
      continue;
    }
    const neg = feat.direction === 'negative' || (feat.direction === undefined && feat.negative);
    const signedDist = neg ? -feat.distanceMm : feat.distanceMm;
    for (const loop of sketchToLoops(sk)) {
      appendExtrudedLoop(acc, fr, loop, signedDist);
    }
  }
  const addMesh = finalizeGhostAcc(addAcc);
  const cutMesh = finalizeGhostAcc(cutAcc);
  return {
    meshes: addMesh ? [addMesh] : [],
    cutMeshes: cutMesh ? [cutMesh] : [],
    addTriangles: addMesh?.triangleCount ?? 0,
    cutTriangles: cutMesh?.triangleCount ?? 0,
    fingerprint: fingerprintGhostAccumulators(addAcc, cutAcc),
  };
}

/** Synthesizes fast low-detail additive preview meshes for callers that only need solid bodies. */
export function buildParametricGhostMeshes(
  plan: ApplyParametricObjectInput | null | undefined,
): readonly ParametricGhostMeshData[] {
  return buildParametricGhostPreview(plan).meshes;
}
