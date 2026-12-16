import type {
  NodeId,
  ParametricBasePlane,
  ParametricFeatureBuildSpec,
  ParametricSketchBuildSpec,
  Vec2Mm,
  Vec3,
} from '@3da/core';
import { pushTri, to3D, type GhostFrame3D, type GhostMeshAcc } from './parametricGhostSweep';

export type GhostTri = readonly [Vec3, Vec3, Vec3];

function baseAxisVec(axis: 'x' | 'y' | 'z'): Vec3 {
  if (axis === 'x') return { x: 1, y: 0, z: 0 };
  if (axis === 'y') return { x: 0, y: 1, z: 0 };
  return { x: 0, y: 0, z: 1 };
}

function norm3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len > 1e-8 ? { x: v.x / len, y: v.y / len, z: v.z / len } : { x: 0, y: 0, z: 1 };
}

function rotatePoint(pt: Vec3, origin: Vec3, unitAxis: Vec3, rad: number): Vec3 {
  const px = pt.x - origin.x;
  const py = pt.y - origin.y;
  const pz = pt.z - origin.z;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const kDot = unitAxis.x * px + unitAxis.y * py + unitAxis.z * pz;
  const kx = unitAxis.y * pz - unitAxis.z * py;
  const ky = unitAxis.z * px - unitAxis.x * pz;
  const kz = unitAxis.x * py - unitAxis.y * px;
  return {
    x: origin.x + px * c + kx * s + unitAxis.x * kDot * (1 - c),
    y: origin.y + py * c + ky * s + unitAxis.y * kDot * (1 - c),
    z: origin.z + pz * c + kz * s + unitAxis.z * kDot * (1 - c),
  };
}

function resolveRevolveAxis(
  feature: ParametricFeatureBuildSpec,
  sketch: ParametricSketchBuildSpec,
  frame: GhostFrame3D,
): { readonly origin: Vec3; readonly dir: Vec3 } {
  const ax = feature.revolveAxis;
  if (ax?.kind === 'line') {
    if (sketch.axisLine) {
      const a = to3D(frame, sketch.axisLine.start, 0);
      const b = to3D(frame, sketch.axisLine.end, 0);
      return {
        origin: a,
        dir: norm3({ x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }),
      };
    }
    const ct = sketch.contours?.[0];
    const seg0 = ct?.segments[0];
    if (ct && seg0) {
      const a = to3D(frame, { x: ct.start.x, y: ct.start.y }, 0);
      const b = to3D(frame, { x: seg0.to.x, y: seg0.to.y }, 0);
      return {
        origin: a,
        dir: norm3({ x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }),
      };
    }
  }
  const baseAxis = ax?.kind === 'base' ? ax.axis : 'z';
  return { origin: { x: 0, y: 0, z: 0 }, dir: baseAxisVec(baseAxis) };
}

/**
 * Revolves every closed 2D loop in `sketch` 360 degrees around the resolved axis and records
 * the resulting triangles by `feature.id` for downstream `circular-pattern` steps.
 */
export function appendRevolveFeature(
  acc: GhostMeshAcc,
  feature: ParametricFeatureBuildSpec,
  sketch: ParametricSketchBuildSpec,
  frame: GhostFrame3D,
  loops: readonly (readonly Vec2Mm[])[],
  bodyTris: Map<NodeId, GhostTri[]>,
  segments = 24,
): void {
  if (loops.length === 0) return;
  const { origin, dir } = resolveRevolveAxis(feature, sketch, frame);
  const recorded: GhostTri[] = [];
  for (const loop of loops) {
    if (loop.length < 3) continue;
    const basePts = loop.map((p) => to3D(frame, p, 0));
    const rings: Vec3[][] = [];
    for (let s = 0; s < segments; s += 1) {
      const rad = (2 * Math.PI * s) / segments;
      rings.push(basePts.map((pt) => rotatePoint(pt, origin, dir, rad)));
    }
    for (let s = 0; s < segments; s += 1) {
      const r0 = rings[s];
      const r1 = rings[(s + 1) % segments];
      if (!r0 || !r1) continue;
      for (let i = 0; i < loop.length; i += 1) {
        const j = (i + 1) % loop.length;
        const a0 = r0[i];
        const a1 = r0[j];
        const b0 = r1[i];
        const b1 = r1[j];
        if (!a0 || !a1 || !b0 || !b1) continue;
        pushTri(acc, a0, a1, b1, false);
        pushTri(acc, a0, b1, b0, false);
        recorded.push([a0, a1, b1], [a0, b1, b0]);
      }
    }
  }
  bodyTris.set(feature.id, recorded);
}

/** Rotates previously generated triangles for a `circular-pattern` feature. */
export function appendCircularPatternFeature(
  acc: GhostMeshAcc,
  feature: ParametricFeatureBuildSpec,
  bodyTris: ReadonlyMap<NodeId, readonly GhostTri[]>,
): void {
  const sourceId = feature.patternBodyId ?? feature.targetFeatureId;
  const count = Math.max(2, Math.round(feature.patternCount ?? 2));
  if (!sourceId) return;
  const tris = bodyTris.get(sourceId);
  if (!tris || tris.length === 0) return;
  const dir = baseAxisVec(feature.patternAxis ?? 'z');
  const origin: Vec3 = { x: 0, y: 0, z: 0 };
  for (let i = 1; i < count; i += 1) {
    const rad = (2 * Math.PI * i) / count;
    for (const [a, b, c] of tris) {
      const ra = rotatePoint(a, origin, dir, rad);
      const rb = rotatePoint(b, origin, dir, rad);
      const rc = rotatePoint(c, origin, dir, rad);
      pushTri(acc, ra, rb, rc, false);
    }
  }
}

export type GhostBaseFramesMap = Readonly<Record<ParametricBasePlane, GhostFrame3D>>;
