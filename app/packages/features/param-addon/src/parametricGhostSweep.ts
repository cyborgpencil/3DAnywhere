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

export type BuiltGhostMesh = {
  readonly positionsMm: Float32Array;
  readonly indices: Uint32Array;
  readonly normals: Float32Array;
  readonly triangleCount: number;
};

/** Converts accumulated vertex/index buffers into a typed-array solid preview mesh (or null if empty). */
export function finalizeGhostAcc(acc: GhostMeshAcc): BuiltGhostMesh | null {
  if (acc.indices.length < 3) return null;
  return {
    positionsMm: new Float32Array(acc.positions),
    normals: new Float32Array(acc.normals),
    indices: new Uint32Array(acc.indices),
    triangleCount: acc.indices.length / 3,
  };
}

function hashNumbersFnv1a(seed: number, values: readonly number[]): number {
  let h = seed >>> 0;
  for (let i = 0; i < values.length; i += 1) {
    const q = Math.round((values[i] ?? 0) * 100) | 0;
    h ^= q & 0xff;
    h = Math.imul(h, 0x01000193) >>> 0;
    h ^= (q >>> 8) & 0xff;
    h = Math.imul(h, 0x01000193) >>> 0;
    h ^= (q >>> 16) & 0xff;
    h = Math.imul(h, 0x01000193) >>> 0;
    h ^= (q >>> 24) & 0xff;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Computes a deterministic fingerprint over additive + subtractive vertex positions & triangle counts. */
export function fingerprintGhostAccumulators(addAcc: GhostMeshAcc, cutAcc: GhostMeshAcc): string {
  const addTris = Math.floor(addAcc.indices.length / 3);
  const cutTris = Math.floor(cutAcc.indices.length / 3);
  if (addTris === 0 && cutTris === 0) return '';
  let h = 0x811c9dc5;
  h = hashNumbersFnv1a(h, [addTris, cutTris]);
  h = hashNumbersFnv1a(h, addAcc.positions);
  h = hashNumbersFnv1a(h, [0x7fffffff]);
  h = hashNumbersFnv1a(h, cutAcc.positions);
  return `a${String(addTris)}:c${String(cutTris)}:${h.toString(16).padStart(8, '0')}`;
}

function norm3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len > 1e-8 ? { x: v.x / len, y: v.y / len, z: v.z / len } : { x: 0, y: 0, z: 1 };
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function lin3(o: Vec3, a: Vec3, sa: number, b: Vec3, sb: number): Vec3 {
  return {
    x: o.x + a.x * sa + b.x * sb,
    y: o.y + a.y * sa + b.y * sb,
    z: o.z + a.z * sa + b.z * sb,
  };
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

export function pushTri(acc: GhostMeshAcc, a: Vec3, b: Vec3, c: Vec3, flip: boolean): void {
  const p1 = flip ? c : b;
  const p2 = flip ? b : c;
  const n = norm3(cross3(sub3(p1, a), sub3(p2, a)));
  const baseIdx = acc.positions.length / 3;
  for (const pt of [a, p1, p2]) {
    acc.positions.push(pt.x, pt.y, pt.z);
    acc.normals.push(n.x, n.y, n.z);
  }
  acc.indices.push(baseIdx, baseIdx + 1, baseIdx + 2);
}

export function to3D(fr: GhostFrame3D, pt: Vec2Mm, offsetAlongNormal = 0): Vec3 {
  const p = lin3(fr.origin, fr.xAxis, pt.x, fr.yAxis, pt.y);
  return offsetAlongNormal ? lin3(p, fr.normal, offsetAlongNormal, fr.normal, 0) : p;
}

export function sampleArc3Pt(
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

function sampleArc3Pt3D(a: Vec3, mid: Vec3, b: Vec3, steps = 6): Vec3[] {
  const u = sub3(mid, a);
  const v = sub3(b, a);
  const n = norm3(cross3(u, v));
  if (Math.hypot(u.x, u.y, u.z) < 1e-5 || Math.hypot(v.x, v.y, v.z) < 1e-5) return [b];
  const e1 = norm3(u);
  const e2 = norm3(cross3(n, e1));
  const proj = (p: Vec3): Vec2Mm => {
    const r = sub3(p, a);
    return { x: dot3(r, e1), y: dot3(r, e2) };
  };
  return sampleArc3Pt({ x: 0, y: 0 }, proj(mid), proj(b), steps).map((p2) =>
    lin3(a, e1, p2.x, e2, p2.y),
  );
}

function buildSweepSpine3D(sk: ParametricSketchBuildSpec, fr: GhostFrame3D): Vec3[] {
  const contour = sk.contours?.[0];
  if (!contour) return [];
  const is3d = sk.space === '3d' || contour.start.z !== undefined;
  const resolvePt = (p: ParametricContourPoint): Vec3 =>
    is3d ? { x: p.x, y: p.y, z: p.z ?? 0 } : to3D(fr, p);
  const pts3: Vec3[] = [resolvePt(contour.start)];
  let cur = resolvePt(contour.start);
  for (const seg of contour.segments) {
    const next = resolvePt(seg.to);
    if (seg.kind === 'arc') pts3.push(...sampleArc3Pt3D(cur, resolvePt(seg.mid), next, 6));
    else pts3.push(next);
    cur = next;
  }
  const out: Vec3[] = [];
  for (const pt3 of pts3) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt3.x - prev.x, pt3.y - prev.y, pt3.z - prev.z) > 1e-4) {
      out.push(pt3);
    }
  }
  return out;
}

function buildSweepRings(spine: readonly Vec3[], upRef: Vec3, r: number, sides: number): Vec3[][] {
  const rings: Vec3[][] = [];
  let prevB: Vec3 | null = null;
  for (let i = 0; i < spine.length; i += 1) {
    const pPrev = spine[Math.max(0, i - 1)] ?? spine[0];
    const pNext = spine[Math.min(spine.length - 1, i + 1)] ?? spine[spine.length - 1];
    const pCur = spine[i];
    if (!pPrev || !pNext || !pCur) continue;
    const t = norm3(sub3(pNext, pPrev));
    let b: Vec3;
    if (prevB) {
      const cand = lin3(prevB, t, -dot3(prevB, t), t, 0);
      b = Math.hypot(cand.x, cand.y, cand.z) > 1e-5 ? norm3(cand) : prevB;
    } else {
      const ref = Math.abs(t.z) < 0.9 ? upRef : { x: 1, y: 0, z: 0 };
      const rawB = cross3(t, ref);
      b =
        Math.hypot(rawB.x, rawB.y, rawB.z) > 1e-5
          ? norm3(rawB)
          : norm3(cross3(t, { x: 1, y: 0, z: 0 }));
    }
    prevB = b;
    const n = norm3(cross3(b, t));
    const ring: Vec3[] = [];
    for (let s = 0; s < sides; s += 1) {
      const ang = (s * 2 * Math.PI) / sides;
      ring.push(lin3(pCur, b, Math.cos(ang) * r, n, Math.sin(ang) * r));
    }
    rings.push(ring);
  }
  return rings;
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
  const rings = buildSweepRings(spine, pathFr.normal, r, sides);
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

function extractToothPolygon(sk: ParametricSketchBuildSpec | undefined): Vec2Mm[] {
  const contour = sk?.contours?.[0];
  if (!contour) return [];
  const raw: Vec2Mm[] = [
    { x: contour.start.x, y: contour.start.y },
    ...contour.segments.map((s) => ({ x: s.to.x, y: s.to.y })),
  ];
  const last = raw[raw.length - 1];
  const first = raw[0];
  if (raw.length > 3 && first && last && Math.hypot(last.x - first.x, last.y - first.y) < 1e-6) {
    raw.pop();
  }
  return raw;
}

function appendHelixToothStart(
  acc: GhostMeshAcc,
  poly: readonly Vec2Mm[],
  origin: Vec3,
  axis: Vec3,
  radX: Vec3,
  radY: Vec3,
  leadMm: number,
  heightMm: number,
  startPhi: number,
  handSign: number,
  steps: number,
): void {
  const rings: Vec3[][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const axial = (heightMm * i) / steps;
    const theta = startPhi + handSign * ((2 * Math.PI * axial) / leadMm);
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const radial = {
      x: radX.x * cosT + radY.x * sinT,
      y: radX.y * cosT + radY.y * sinT,
      z: radX.z * cosT + radY.z * sinT,
    };
    const basePt = {
      x: origin.x + axis.x * axial,
      y: origin.y + axis.y * axial,
      z: origin.z + axis.z * axial,
    };
    rings.push(poly.map((pt) => lin3(basePt, radial, pt.x, axis, pt.y)));
  }
  const m = poly.length;
  for (let i = 0; i + 1 < rings.length; i += 1) {
    const a = rings[i];
    const b = rings[i + 1];
    if (!a || !b) continue;
    for (let k = 0; k < m; k += 1) {
      const kNext = (k + 1) % m;
      const a0 = a[k];
      const a1 = a[kNext];
      const b0 = b[k];
      const b1 = b[kNext];
      if (!a0 || !a1 || !b0 || !b1) continue;
      pushTri(acc, a0, a1, b1, false);
      pushTri(acc, a0, b1, b0, false);
    }
  }
  const r0 = rings[0];
  const rN = rings[rings.length - 1];
  if (r0 && r0.length >= 3) {
    const p0 = r0[0];
    for (let k = 1; k + 1 < r0.length; k += 1) {
      const pk = r0[k];
      const pk1 = r0[k + 1];
      if (p0 && pk && pk1) pushTri(acc, p0, pk, pk1, true);
    }
  }
  if (rN && rN.length >= 3) {
    const p0 = rN[0];
    for (let k = 1; k + 1 < rN.length; k += 1) {
      const pk = rN[k];
      const pk1 = rN[k + 1];
      if (p0 && pk && pk1) pushTri(acc, p0, pk, pk1, false);
    }
  }
}

/** Appends a fast helical tooth preview mesh for multi-start RH/LH thread sweeps. */
export function appendHelixSweepFeature(
  acc: GhostMeshAcc,
  feat: ParametricFeatureBuildSpec,
  sketches: ReadonlyMap<string, ParametricSketchBuildSpec>,
  frames: ReadonlyMap<string, GhostFrame3D>,
  baseFrames: Readonly<Record<ParametricBasePlane, GhostFrame3D>>,
): void {
  const helix = feat.helix;
  if (!helix || !(helix.pitchMm > 0) || !(helix.heightMm > 0)) return;
  const profSk = sketches.get(feat.sketchId);
  const poly = extractToothPolygon(profSk);
  if (poly.length < 3) return;
  const profFr =
    (profSk?.planeId ? frames.get(profSk.planeId) : undefined) ?? baseFrames[profSk?.base ?? 'XY'];
  const axis = norm3(helix.axis);
  const projDot = dot3(profFr.xAxis, axis);
  const perp = {
    x: profFr.xAxis.x - projDot * axis.x,
    y: profFr.xAxis.y - projDot * axis.y,
    z: profFr.xAxis.z - projDot * axis.z,
  };
  const radX =
    Math.hypot(perp.x, perp.y, perp.z) > 1e-5
      ? norm3(perp)
      : Math.abs(axis.x) < 0.9
        ? norm3(cross3({ x: 1, y: 0, z: 0 }, axis))
        : norm3(cross3({ x: 0, y: 1, z: 0 }, axis));
  const radY = norm3(cross3(axis, radX));
  const starts = Math.max(1, Math.min(8, Math.round(helix.starts ?? 1)));
  const handSign = helix.leftHand ? -1 : 1;
  const startTrim = Math.max(0, helix.startChamferMm ?? 0) * 0.5;
  const endTrim = Math.max(0, helix.endChamferMm ?? 0) * 0.5;
  const effHeight = Math.max(0.2, helix.heightMm - startTrim - endTrim);
  const effCenter =
    startTrim > 0
      ? {
          x: helix.centerMm.x + axis.x * startTrim,
          y: helix.centerMm.y + axis.y * startTrim,
          z: helix.centerMm.z + axis.z * startTrim,
        }
      : helix.centerMm;
  const turns = effHeight / helix.pitchMm;
  const steps = Math.max(8, Math.min(48, Math.ceil(turns * 10)));
  for (let s = 0; s < starts; s += 1) {
    const startPhi = (2 * Math.PI * s) / starts;
    appendHelixToothStart(
      acc,
      poly,
      effCenter,
      axis,
      radX,
      radY,
      helix.pitchMm,
      effHeight,
      startPhi,
      handSign,
      steps,
    );
  }
}

/** Returns the arithmetic centroid if `pts2D` is strictly star-shaped CCW around it, else null. */
export function findStarCenter2D(pts2D: readonly Vec2Mm[]): Vec2Mm | null {
  const n = pts2D.length;
  if (n < 3) return null;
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
    if (!a || !b) return null;
    if ((a.x - cx) * (b.y - cy) - (a.y - cy) * (b.x - cx) <= 1e-6) return null;
  }
  return { x: cx, y: cy };
}

/** Emits a triangle fan in O(N) around `center3` for a star-shaped ring perimeter. */
export function emitStarFan3D(
  acc: GhostMeshAcc,
  center3: Vec3,
  ring3: readonly Vec3[],
  flip: boolean,
): void {
  const n = ring3.length;
  for (let i = 0; i < n; i += 1) {
    const a = ring3[i];
    const b = ring3[(i + 1) % n];
    if (a && b) pushTri(acc, center3, a, b, flip);
  }
}
