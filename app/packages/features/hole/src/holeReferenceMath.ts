import { formatLength, type DisplayUnit, type Vec2Mm } from '@3da/core';
import type { HoleDraft, HoleReferenceSpec } from './types';

function roundMm(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Sensible edge offset default: 2x hole diameter, or centered when face span < 4x diameter. */
export function computeSensibleHoleOffsetMm(
  diameterMm: number,
  faceSpanMm?: number | null,
): number {
  const d = Number.isFinite(diameterMm) && diameterMm > 0 ? diameterMm : 6;
  if (
    faceSpanMm !== null &&
    faceSpanMm !== undefined &&
    Number.isFinite(faceSpanMm) &&
    faceSpanMm > 0 &&
    faceSpanMm < 4 * d
  ) {
    return roundMm(faceSpanMm * 0.5);
  }
  return roundMm(2 * d);
}

/** Returns unit tangent vector along a 2D edge or face intersection segment. */
export function computeEdgeTangent2d(start2d: Vec2Mm, end2d: Vec2Mm): Vec2Mm {
  const dx = end2d.x - start2d.x;
  const dy = end2d.y - start2d.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return { x: 1, y: 0 };
  return { x: dx / len, y: dy / len };
}

/** Generates `count` center points spaced `spacingMm` center-to-center from `anchor2d` along `dir2d`. */
export function applyHoleSpacingPattern(
  anchor2d: Vec2Mm,
  count: number,
  spacingMm: number,
  dir2d: Vec2Mm = { x: 1, y: 0 },
): Vec2Mm[] {
  const n = Math.max(1, Math.min(20, Math.round(count)));
  const len = Math.hypot(dir2d.x, dir2d.y);
  const ux = len > 1e-6 ? dir2d.x / len : 1;
  const uy = len > 1e-6 ? dir2d.y / len : 0;
  const step = Number.isFinite(spacingMm) && spacingMm > 0 ? spacingMm : 0;
  const out: Vec2Mm[] = [];
  for (let i = 0; i < n; i += 1) {
    out.push({
      x: roundMm(anchor2d.x + ux * step * i),
      y: roundMm(anchor2d.y + uy * step * i),
    });
  }
  return out;
}

/** Warns when hole center-to-center spacing is smaller than hole diameter. */
export function holeSpacingWarning(
  draft: HoleDraft | null,
  displayUnit: DisplayUnit,
  precision = 0.01,
): string | null {
  if (!draft) return null;
  const dia = draft.diameterMm;
  if (!Number.isFinite(dia) || dia <= 0) return null;
  const count = draft.holeCount ?? draft.pointsMm.length;
  let minSpacing = Infinity;
  if (count >= 2 && draft.holeSpacingMm !== undefined && Number.isFinite(draft.holeSpacingMm)) {
    minSpacing = Math.min(minSpacing, draft.holeSpacingMm);
  }
  for (let i = 0; i < draft.pointsMm.length; i += 1) {
    for (let j = i + 1; j < draft.pointsMm.length; j += 1) {
      const a = draft.pointsMm[i];
      const b = draft.pointsMm[j];
      if (!a || !b) continue;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      if (dist < minSpacing) minSpacing = dist;
    }
  }
  if (!Number.isFinite(minSpacing) || minSpacing >= dia - 1e-4) return null;
  const spLabel = formatLength(minSpacing, displayUnit, { precision });
  const diaLabel = formatLength(dia, displayUnit, { precision });
  return `Hole spacing (${spLabel}) is smaller than hole diameter (${diaLabel}); holes will overlap.`;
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
  if ((ref.kind === 'edge' || ref.kind === 'face') && ref.end2dMm) {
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
  if ((ref.kind === 'edge' || ref.kind === 'face') && ref.end2dMm) {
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
