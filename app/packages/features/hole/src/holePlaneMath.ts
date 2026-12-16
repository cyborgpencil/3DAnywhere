import { formatLength, type DisplayUnit, type Vec2Mm, type Vec3, type Vec3Mm } from '@3da/core';
import type { HoleDraft, HoleFacePlane } from './types';

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len < 1e-12 ? { x: 0, y: 0, z: 1 } : { x: v.x / len, y: v.y / len, z: v.z / len };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function faceBasis(plane: HoleFacePlane): {
  readonly origin: Vec3Mm;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
} {
  const normal = normalize(plane.normal);
  const dotNX = plane.xAxis.x * normal.x + plane.xAxis.y * normal.y + plane.xAxis.z * normal.z;
  const rx = {
    x: plane.xAxis.x - normal.x * dotNX,
    y: plane.xAxis.y - normal.y * dotNX,
    z: plane.xAxis.z - normal.z * dotNX,
  };
  let xAxis: Vec3;
  if (Math.hypot(rx.x, rx.y, rx.z) > 1e-6) {
    xAxis = normalize(rx);
  } else {
    const up = Math.abs(normal.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
    xAxis = normalize(cross(up, normal));
  }
  const yAxis = normalize(cross(normal, xAxis));
  return { origin: plane.originMm, normal, xAxis, yAxis };
}

/** Returns a strictly orthonormal right-handed face plane matching `plane.normal`. */
export function orthonormalizeHolePlane(plane: HoleFacePlane): HoleFacePlane {
  const basis = faceBasis(plane);
  return { originMm: basis.origin, normal: basis.normal, xAxis: basis.xAxis };
}

/** Projects a 3D point on the face into the face plane's local 2D coordinates (mm). */
export function worldPointToFace2D(plane: HoleFacePlane, worldMm: Vec3Mm): Vec2Mm {
  const { origin, xAxis, yAxis } = faceBasis(plane);
  const dx = worldMm.x - origin.x;
  const dy = worldMm.y - origin.y;
  const dz = worldMm.z - origin.z;
  return {
    x: dx * xAxis.x + dy * xAxis.y + dz * xAxis.z,
    y: dx * yAxis.x + dy * yAxis.y + dz * yAxis.z,
  };
}

/** Converts a 2D face-plane coordinate (mm) back into 3D world space (mm). */
export function face2DToWorldPoint(plane: HoleFacePlane, pt: Vec2Mm): Vec3Mm {
  const { origin, xAxis, yAxis } = faceBasis(plane);
  return {
    x: origin.x + xAxis.x * pt.x + yAxis.x * pt.y,
    y: origin.y + xAxis.y * pt.x + yAxis.y * pt.y,
    z: origin.z + xAxis.z * pt.x + yAxis.z * pt.y,
  };
}

/** Samples world 3D points along a circle in the face plane for SVG overlay rendering. */
export function sampleFaceCircleWorld(
  plane: HoleFacePlane,
  center2d: Vec2Mm,
  radiusMm: number,
  segments = 28,
): Vec3Mm[] {
  const pts: Vec3Mm[] = [];
  for (let i = 0; i < segments; i += 1) {
    const theta = (i / segments) * Math.PI * 2;
    pts.push(
      face2DToWorldPoint(plane, {
        x: center2d.x + Math.cos(theta) * radiusMm,
        y: center2d.y + Math.sin(theta) * radiusMm,
      }),
    );
  }
  return pts;
}

/** Formats the concise Hole summary line shown inside the Hole card. */
export function formatHoleSummary(draft: HoleDraft, unit: DisplayUnit, precision: number): string {
  const dia = formatLength(draft.diameterMm, unit, { precision });
  const depthText =
    draft.depthMode === 'through'
      ? 'through'
      : formatLength(draft.distanceDepthMm, unit, { precision });
  if (draft.holeType === 'counterbore') {
    const cbDia = formatLength(draft.counterboreDiameterMm, unit, { precision });
    return `Ø ${dia} · C'bore Ø ${cbDia} · ${depthText}`;
  }
  if (draft.holeType === 'counterdrill') {
    const cbDia = formatLength(draft.counterboreDiameterMm, unit, { precision });
    return `Ø ${dia} · C'drill Ø ${cbDia} × ${String(Math.round(draft.countersinkAngleDeg))}° · ${depthText}`;
  }
  if (draft.holeType === 'countersink') {
    const csDia = formatLength(draft.countersinkDiameterMm, unit, { precision });
    return `Ø ${dia} · C'sink Ø ${csDia} × ${String(Math.round(draft.countersinkAngleDeg))}° · ${depthText}`;
  }
  if (draft.holeType === 'threaded' || draft.holeType === 'external-thread') {
    const label = draft.thread?.sizeLabel ?? 'M10';
    return draft.holeType === 'external-thread'
      ? `${label} Ext. Thread · ${depthText}`
      : `${label} Threaded · ${depthText}`;
  }
  return `Ø ${dia} · ${depthText}`;
}
