import type { BasePlaneName, PlaneHingeRef, ProjectDocument, Vec3, Vec3Mm } from '@3da/core';

export type PlaneFrame3D = {
  readonly origin: Vec3Mm;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
};

export type ResolvedHinge = {
  readonly origin: Vec3Mm;
  readonly direction: Vec3;
};

export function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len < 1e-12 ? { x: 0, y: 0, z: 1 } : { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function add3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale3(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

/** Builds a right-handed orthonormal PlaneFrame3D from origin, normal, and local xAxis. */
export function frameFromOriginNormalX(origin: Vec3Mm, normal: Vec3, xAxis: Vec3): PlaneFrame3D {
  const n = normalize3(normal);
  const projX = sub3(xAxis, scale3(n, dot3(xAxis, n)));
  const x =
    Math.hypot(projX.x, projX.y, projX.z) > 1e-9
      ? normalize3(projX)
      : (() => {
          const fallback = cross3({ x: 0, y: 0, z: 1 }, n);
          return Math.hypot(fallback.x, fallback.y, fallback.z) > 1e-6
            ? normalize3(fallback)
            : { x: 1, y: 0, z: 0 };
        })();
  const y = normalize3(cross3(n, x));
  return { origin, normal: n, xAxis: x, yAxis: y };
}

/** Canonical base plane frame at (0, 0, 0). */
export function basePlaneFrame3D(plane: BasePlaneName): PlaneFrame3D {
  if (plane === 'XZ') {
    return frameFromOriginNormalX({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 });
  }
  if (plane === 'YZ') {
    return frameFromOriginNormalX({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  }
  return frameFromOriginNormalX({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 1, y: 0, z: 0 });
}

/** Offsets a frame along its normal by `offsetMm`. */
export function computeOffsetPlaneFrame(base: PlaneFrame3D, offsetMm: number): PlaneFrame3D {
  return {
    ...base,
    origin: add3(base.origin, scale3(base.normal, offsetMm)),
  };
}

/** Rodrigues vector rotation around a unit axis vector. */
export function rotateVectorAroundAxis(v: Vec3, axisUnit: Vec3, angleRad: number): Vec3 {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const kv = cross3(axisUnit, v);
  const kdot = dot3(axisUnit, v);
  return {
    x: v.x * c + kv.x * s + axisUnit.x * kdot * (1 - c),
    y: v.y * c + kv.y * s + axisUnit.y * kdot * (1 - c),
    z: v.z * c + kv.z * s + axisUnit.z * kdot * (1 - c),
  };
}

/** Tilts `base` around the ray (`hingeOrigin`, `hingeDir`) by `angleDeg` degrees. */
export function computeAngledPlaneFrame(
  base: PlaneFrame3D,
  hingeOrigin: Vec3Mm,
  hingeDir: Vec3,
  angleDeg: number,
): PlaneFrame3D {
  const len = Math.hypot(hingeDir.x, hingeDir.y, hingeDir.z);
  if (len < 1e-9) return base;
  const k = scale3(hingeDir, 1 / len);
  const rad = (angleDeg * Math.PI) / 180;
  const relOrigin = sub3(base.origin, hingeOrigin);
  const nextOrigin = add3(hingeOrigin, rotateVectorAroundAxis(relOrigin, k, rad));
  const nextNormal = rotateVectorAroundAxis(base.normal, k, rad);
  const nextX = rotateVectorAroundAxis(base.xAxis, k, rad);
  return frameFromOriginNormalX(nextOrigin, nextNormal, nextX);
}

/** Resolves a PlaneHingeRef into a 3D hinge line (origin + unit direction) in world coordinates. */
export function resolvePlaneHinge(
  doc: ProjectDocument,
  hinge: PlaneHingeRef,
  resolveSketchFrame: (planeId: string) => PlaneFrame3D,
): ResolvedHinge | null {
  if (hinge.kind === 'base-axis') {
    if (hinge.axis === 'x')
      return { origin: { x: 0, y: 0, z: 0 }, direction: { x: 1, y: 0, z: 0 } };
    if (hinge.axis === 'y')
      return { origin: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 1, z: 0 } };
    return { origin: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 1 } };
  }
  if (hinge.kind === 'axis-node') {
    const axisNode = doc.nodes[hinge.axisId];
    if (axisNode?.kind !== 'axis') return null;
    return { origin: axisNode.originMm, direction: normalize3(axisNode.direction) };
  }
  if (hinge.kind === 'line') {
    const sketch = doc.nodes[hinge.sketchId];
    if (sketch?.kind !== 'sketch') return null;
    const ent = sketch.entities[hinge.entityId];
    if (ent?.kind !== 'line') return null;
    const a = sketch.entities[ent.startPointId];
    const b = sketch.entities[ent.endPointId];
    if (a?.kind !== 'point' || b?.kind !== 'point') return null;
    const frame = resolveSketchFrame(sketch.planeId);
    const toWorld = (p: { readonly xMm: number; readonly yMm: number }): Vec3Mm =>
      add3(frame.origin, add3(scale3(frame.xAxis, p.xMm), scale3(frame.yAxis, p.yMm)));
    const wa = toWorld(a);
    const wb = toWorld(b);
    const delta = sub3(wb, wa);
    if (Math.hypot(delta.x, delta.y, delta.z) < 1e-9) return null;
    return { origin: wa, direction: normalize3(delta) };
  }
  return null;
}
