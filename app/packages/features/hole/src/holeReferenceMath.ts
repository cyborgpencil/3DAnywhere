import type { Vec2Mm } from '@3da/core';
import type { HoleReferenceSpec } from './types';

function roundMm(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Chooses a stable perpendicular normal sign (+1 or -1) facing `seedPoint2d` (or face origin). */
export function inferEdgeNormalSign(start2d: Vec2Mm, end2d: Vec2Mm, seedPoint2d?: Vec2Mm): 1 | -1 {
  const dx = end2d.x - start2d.x;
  const dy = end2d.y - start2d.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return 1;
  const tx = dx / len;
  const ty = dy / len;
  const nx = -ty;
  const ny = tx;
  const probe = seedPoint2d ?? { x: 0, y: 0 };
  const midX = (start2d.x + end2d.x) * 0.5;
  const midY = (start2d.y + end2d.y) * 0.5;
  const dot = (probe.x - midX) * nx + (probe.y - midY) * ny;
  if (Math.abs(dot) > 1e-6) return dot >= 0 ? 1 : -1;
  const originDot = -midX * nx - midY * ny;
  return originDot >= 0 ? 1 : -1;
}

function projectOntoEdgeLine(
  start2d: Vec2Mm,
  end2d: Vec2Mm,
  seedPoint2d?: Vec2Mm,
): { readonly foot: Vec2Mm; readonly nx: number; readonly ny: number } | null {
  const dx = end2d.x - start2d.x;
  const dy = end2d.y - start2d.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  const tx = dx / len;
  const ty = dy / len;
  const projLen = seedPoint2d
    ? (seedPoint2d.x - start2d.x) * tx + (seedPoint2d.y - start2d.y) * ty
    : len * 0.5;
  return {
    foot: {
      x: start2d.x + tx * projLen,
      y: start2d.y + ty * projLen,
    },
    nx: -ty,
    ny: tx,
  };
}

/**
 * Computes a hole center on the active face plane relative to `ref`:
 * - `edge`: perpendicular to the edge line from the projected seed point (or edge midpoint)
 * - `node` / `object` / `outliner`: direct `(offsetMm, offsetYMm)` offset from `anchor2dMm`
 */
export function computePointFromHoleReference(
  ref: HoleReferenceSpec,
  offsetMm: number,
  offsetYMm = 0,
  seedPoint2d?: Vec2Mm,
): Vec2Mm {
  if (ref.kind === 'edge' && ref.end2dMm) {
    const projected = projectOntoEdgeLine(ref.anchor2dMm, ref.end2dMm, seedPoint2d);
    if (projected) {
      const sign = ref.normalSign ?? inferEdgeNormalSign(ref.anchor2dMm, ref.end2dMm, seedPoint2d);
      return {
        x: roundMm(projected.foot.x + projected.nx * sign * offsetMm),
        y: roundMm(projected.foot.y + projected.ny * sign * offsetMm),
      };
    }
  }
  return {
    x: roundMm(ref.anchor2dMm.x + offsetMm),
    y: roundMm(ref.anchor2dMm.y + offsetYMm),
  };
}

/** Computes the 2D measurement segment from a reference to `holePt2d` for overlay callout rendering. */
export function computeReferenceMeasureSegment(
  ref: HoleReferenceSpec,
  holePt2d: Vec2Mm,
): {
  readonly from2d: Vec2Mm;
  readonly to2d: Vec2Mm;
  readonly distanceMm: number;
} {
  if (ref.kind === 'edge' && ref.end2dMm) {
    const projected = projectOntoEdgeLine(ref.anchor2dMm, ref.end2dMm, holePt2d);
    if (projected) {
      return {
        from2d: projected.foot,
        to2d: holePt2d,
        distanceMm: roundMm(
          Math.hypot(holePt2d.x - projected.foot.x, holePt2d.y - projected.foot.y),
        ),
      };
    }
  }
  return {
    from2d: ref.anchor2dMm,
    to2d: holePt2d,
    distanceMm: roundMm(Math.hypot(holePt2d.x - ref.anchor2dMm.x, holePt2d.y - ref.anchor2dMm.y)),
  };
}
