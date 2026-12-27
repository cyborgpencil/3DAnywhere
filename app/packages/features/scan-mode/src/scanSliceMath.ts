import type { Vec2Mm, Vec3 } from '@3da/core';
import { Vector3 } from 'three';
import type { ScanSliceFrame, ScanSliceOptions } from './scanTypes';

export type SliceSeg2 = { readonly a: Vec2Mm; readonly b: Vec2Mm };

/** Builds an orthonormal slice plane frame from world plane name or custom normal/origin. */
export function resolveSliceFrame(options: ScanSliceOptions): ScanSliceFrame {
  const mode = options.sourceMode ?? 'world';
  if ((mode === 'datum-plane' || mode === 'picked-normal') && options.customNormal) {
    const n = new Vector3(options.customNormal.x, options.customNormal.y, options.customNormal.z);
    if (n.lengthSq() > 1e-10) {
      n.normalize();
      if (options.flip) n.negate();
      let x = options.customXAxis
        ? new Vector3(options.customXAxis.x, options.customXAxis.y, options.customXAxis.z)
        : Math.abs(n.x) < 0.85
          ? new Vector3(1, 0, 0)
          : new Vector3(0, 1, 0);
      x = x.sub(n.clone().multiplyScalar(x.dot(n)));
      if (x.lengthSq() < 1e-8) {
        x = Math.abs(n.y) < 0.85 ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1);
        x.sub(n.clone().multiplyScalar(x.dot(n)));
      }
      x.normalize();
      const y = new Vector3().crossVectors(n, x).normalize();
      const baseOrigin = options.customOriginMm ?? { x: 0, y: 0, z: 0 };
      const origin = new Vector3(baseOrigin.x, baseOrigin.y, baseOrigin.z).addScaledVector(
        n,
        options.offsetMm,
      );
      return {
        originMm: { x: origin.x, y: origin.y, z: origin.z },
        normal: { x: n.x, y: n.y, z: n.z },
        xAxis: { x: x.x, y: x.y, z: x.z },
        yAxis: { x: y.x, y: y.y, z: y.z },
      };
    }
  }
  const { plane, offsetMm } = options;
  if (plane === 'XY') {
    return {
      originMm: { x: 0, y: 0, z: offsetMm },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
      yAxis: { x: 0, y: 1, z: 0 },
    };
  }
  if (plane === 'XZ') {
    return {
      originMm: { x: 0, y: offsetMm, z: 0 },
      normal: { x: 0, y: 1, z: 0 },
      xAxis: { x: 1, y: 0, z: 0 },
      yAxis: { x: 0, y: 0, z: 1 },
    };
  }
  return {
    originMm: { x: offsetMm, y: 0, z: 0 },
    normal: { x: 1, y: 0, z: 0 },
    xAxis: { x: 0, y: 1, z: 0 },
    yAxis: { x: 0, y: 0, z: 1 },
  };
}

export function projectToFrame(x: number, y: number, z: number, f: ScanSliceFrame): Vec2Mm {
  const dx = x - f.originMm.x;
  const dy = y - f.originMm.y;
  const dz = z - f.originMm.z;
  return {
    x: dx * f.xAxis.x + dy * f.xAxis.y + dz * f.xAxis.z,
    y: dx * f.yAxis.x + dy * f.yAxis.y + dz * f.yAxis.z,
  };
}

export function unprojectFromFrame(p: Vec2Mm, f: ScanSliceFrame): Vec3 {
  return {
    x: f.originMm.x + p.x * f.xAxis.x + p.y * f.yAxis.x,
    y: f.originMm.y + p.x * f.xAxis.y + p.y * f.yAxis.y,
    z: f.originMm.z + p.x * f.xAxis.z + p.y * f.yAxis.z,
  };
}

function signedDistToFrame(x: number, y: number, z: number, f: ScanSliceFrame): number {
  return (
    (x - f.originMm.x) * f.normal.x +
    (y - f.originMm.y) * f.normal.y +
    (z - f.originMm.z) * f.normal.z
  );
}

/** Intersects a single 3D triangle with a section plane frame, returning a 2D segment if crossed. */
export function intersectTriFrame(
  p0: readonly [number, number, number],
  p1: readonly [number, number, number],
  p2: readonly [number, number, number],
  f: ScanSliceFrame,
): SliceSeg2 | null {
  const d0 = signedDistToFrame(p0[0], p0[1], p0[2], f);
  const d1 = signedDistToFrame(p1[0], p1[1], p1[2], f);
  const d2 = signedDistToFrame(p2[0], p2[1], p2[2], f);
  if ((d0 > 0 && d1 > 0 && d2 > 0) || (d0 < 0 && d1 < 0 && d2 < 0)) return null;
  const pts: Vec2Mm[] = [];
  const checkEdge = (
    a: readonly [number, number, number],
    da: number,
    b: readonly [number, number, number],
    db: number,
  ) => {
    if ((da >= 0 && db < 0) || (da < 0 && db >= 0)) {
      const t = da / (da - db || 1);
      pts.push(
        projectToFrame(
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t,
          a[2] + (b[2] - a[2]) * t,
          f,
        ),
      );
    }
  };
  checkEdge(p0, d0, p1, d1);
  checkEdge(p1, d1, p2, d2);
  checkEdge(p2, d2, p0, d0);
  if (pts.length !== 2) return null;
  const a = pts[0];
  const b = pts[1];
  if (!a || !b || Math.hypot(b.x - a.x, b.y - a.y) < 1e-4) return null;
  return { a, b };
}

function extendChain(chain: Vec2Mm[], unused: SliceSeg2[], tol: number): boolean {
  const close = (p: Vec2Mm, q: Vec2Mm) => Math.hypot(p.x - q.x, p.y - q.y) <= tol;
  const tail = chain[chain.length - 1];
  const head = chain[0];
  if (!tail || !head) return false;
  if (chain.length >= 3 && close(tail, head)) return false;
  for (let i = 0; i < unused.length; i += 1) {
    const seg = unused[i];
    if (!seg) continue;
    if (close(tail, seg.a)) {
      chain.push(seg.b);
      unused.splice(i, 1);
      return true;
    }
    if (close(tail, seg.b)) {
      chain.push(seg.a);
      unused.splice(i, 1);
      return true;
    }
    if (close(head, seg.b)) {
      chain.unshift(seg.a);
      unused.splice(i, 1);
      return true;
    }
    if (close(head, seg.a)) {
      chain.unshift(seg.b);
      unused.splice(i, 1);
      return true;
    }
  }
  return false;
}

/** Chains unordered 2D section segments into closed loops and open polyline chains. */
export function chainSegments(segments: readonly SliceSeg2[]): {
  readonly closedLoops: readonly (readonly Vec2Mm[])[];
  readonly openChains: readonly (readonly Vec2Mm[])[];
} {
  const unused = [...segments];
  const closedLoops: Vec2Mm[][] = [];
  const openChains: Vec2Mm[][] = [];
  const tol = 0.08;
  const close = (p: Vec2Mm, q: Vec2Mm) => Math.hypot(p.x - q.x, p.y - q.y) <= tol;
  while (unused.length > 0) {
    const first = unused.shift();
    if (!first) break;
    const chain: Vec2Mm[] = [first.a, first.b];
    while (extendChain(chain, unused, tol)) {
      // Keep extending both ends until no adjacent segment remains.
    }
    const firstPt = chain[0];
    const lastPt = chain[chain.length - 1];
    if (chain.length >= 3 && firstPt && lastPt && close(lastPt, firstPt)) {
      chain.pop();
      if (chain.length >= 3) closedLoops.push(chain);
    } else if (chain.length >= 2) {
      openChains.push(chain);
    }
  }
  return { closedLoops, openChains };
}

/** Douglas-Peucker polyline simplification keeping endpoints and curvature corners. */
export function douglasPeucker(pts: readonly Vec2Mm[], tol: number): readonly Vec2Mm[] {
  if (pts.length <= 4 || tol <= 0) return pts;
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (!first || !last) return pts;
  let maxDist = 0;
  let idx = 0;
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const len = Math.hypot(dx, dy) || 1;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const p = pts[i];
    if (!p) continue;
    const d = Math.abs(dy * p.x - dx * p.y + last.x * first.y - last.y * first.x) / len;
    if (d > maxDist) {
      maxDist = d;
      idx = i;
    }
  }
  if (maxDist > tol) {
    const left = douglasPeucker(pts.slice(0, idx + 1), tol);
    const right = douglasPeucker(pts.slice(idx), tol);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

/** Slices a raw point cloud slab within `slabHalfMm` of `frame` into a coarse ordered loop. */
export function slicePointSlabFrame(
  positions: Float32Array,
  frame: ScanSliceFrame,
  slabHalfMm: number,
): readonly (readonly Vec2Mm[])[] {
  const pts: Vec2Mm[] = [];
  const n = Math.floor(positions.length / 3);
  for (let i = 0; i < n; i += 1) {
    const s = i * 3;
    const x = positions[s] ?? 0;
    const y = positions[s + 1] ?? 0;
    const z = positions[s + 2] ?? 0;
    if (Math.abs(signedDistToFrame(x, y, z, frame)) <= slabHalfMm) {
      pts.push(projectToFrame(x, y, z, frame));
    }
  }
  if (pts.length < 3) return [];
  let cx = 0;
  let cy = 0;
  for (const p of pts) {
    cx += p.x;
    cy += p.y;
  }
  cx /= pts.length;
  cy /= pts.length;
  const sorted = [...pts].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx),
  );
  const sectors = 32;
  const bucketed: Vec2Mm[] = [];
  for (let s = 0; s < sectors; s += 1) {
    const lo = -Math.PI + (s / sectors) * Math.PI * 2;
    const hi = -Math.PI + ((s + 1) / sectors) * Math.PI * 2;
    let sx = 0;
    let sy = 0;
    let cnt = 0;
    for (const p of sorted) {
      const ang = Math.atan2(p.y - cy, p.x - cx);
      if (ang >= lo && ang < hi) {
        sx += p.x;
        sy += p.y;
        cnt += 1;
      }
    }
    if (cnt > 0) bucketed.push({ x: sx / cnt, y: sy / cnt });
  }
  return bucketed.length >= 3 ? [bucketed] : [];
}
