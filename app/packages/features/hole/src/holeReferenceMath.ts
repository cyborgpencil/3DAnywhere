import { formatLength, type DisplayUnit, type Vec2Mm, type Vec3, type Vec3Mm } from '@3da/core';
import { worldPointToFace2D } from './holePlaneMath';
import type { HoleDraft, HoleFacePlane, HoleReferenceSpec } from './types';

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
): {
  readonly foot: Vec2Mm;
  readonly tx: number;
  readonly ty: number;
  readonly nx: number;
  readonly ny: number;
} | null {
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
    tx,
    ty,
    nx: -ty,
    ny: tx,
  };
}

function isLinearReference(ref: HoleReferenceSpec): boolean {
  return (ref.kind === 'edge' || ref.kind === 'face') && Boolean(ref.end2dMm);
}

/** Toggles which side of a linear reference (or direction from a point reference) offset applies toward. */
export function flipHoleReferenceSide(ref: HoleReferenceSpec): HoleReferenceSpec {
  const current: 1 | -1 = ref.normalSign ?? 1;
  return { ...ref, normalSign: current === 1 ? -1 : 1 };
}

/**
 * Computes a hole center on the active face plane relative to `ref`:
 * - `edge` / `face`: perpendicular distance away from the reference line along `normalSign * perp`
 * - `hole-center`: radial distance away from `anchor2dMm` along the seed ray (flipped when `normalSign === -1`)
 * - `node` / `object` / `outliner`: Cartesian `(offsetMm, offsetYMm)` offset from `anchor2dMm`
 */
export function computePointFromHoleReference(
  ref: HoleReferenceSpec,
  offsetMm: number,
  offsetYMm = 0,
  seedPoint2d?: Vec2Mm,
): Vec2Mm {
  if (isLinearReference(ref) && ref.end2dMm) {
    const projected = projectOntoEdgeLine(ref.anchor2dMm, ref.end2dMm, seedPoint2d);
    if (projected) {
      const sign = ref.normalSign ?? inferEdgeNormalSign(ref.anchor2dMm, ref.end2dMm, seedPoint2d);
      return {
        x: roundMm(projected.foot.x + projected.nx * sign * offsetMm),
        y: roundMm(projected.foot.y + projected.ny * sign * offsetMm),
      };
    }
  }
  const sign = ref.normalSign ?? 1;
  if (ref.kind === 'hole-center' && Math.abs(offsetYMm) <= 1e-6) {
    const dx = (seedPoint2d?.x ?? ref.anchor2dMm.x + 1) - ref.anchor2dMm.x;
    const dy = (seedPoint2d?.y ?? ref.anchor2dMm.y) - ref.anchor2dMm.y;
    const len = Math.hypot(dx, dy);
    const ux = (len > 1e-6 ? dx / len : 1) * sign;
    const uy = (len > 1e-6 ? dy / len : 0) * sign;
    return {
      x: roundMm(ref.anchor2dMm.x + ux * offsetMm),
      y: roundMm(ref.anchor2dMm.y + uy * offsetMm),
    };
  }
  return {
    x: roundMm(ref.anchor2dMm.x + offsetMm * sign),
    y: roundMm(ref.anchor2dMm.y + offsetYMm * sign),
  };
}

function lineEquationFromRef(
  ref: HoleReferenceSpec,
  offsetMm: number,
  seedPoint2d?: Vec2Mm,
): { readonly origin: Vec2Mm; readonly nx: number; readonly ny: number } | null {
  if (!ref.end2dMm) return null;
  const proj = projectOntoEdgeLine(ref.anchor2dMm, ref.end2dMm, seedPoint2d);
  if (!proj) return null;
  const sign = ref.normalSign ?? inferEdgeNormalSign(ref.anchor2dMm, ref.end2dMm, seedPoint2d);
  return {
    origin: {
      x: proj.foot.x + proj.nx * sign * offsetMm,
      y: proj.foot.y + proj.ny * sign * offsetMm,
    },
    nx: proj.nx,
    ny: proj.ny,
  };
}

function pickNearestRoot(
  roots: readonly Vec2Mm[],
  seed?: Vec2Mm,
): { readonly ok: true; readonly point: Vec2Mm } | { readonly ok: false; readonly reason: string } {
  const first = roots[0];
  if (!first) {
    return {
      ok: false,
      reason: 'Selected 1st and 2nd reference offsets do not intersect on this face.',
    };
  }
  const target = seed ?? first;
  let best = first;
  let bestD = Infinity;
  for (const r of roots) {
    const d = Math.hypot(r.x - target.x, r.y - target.y);
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  return { ok: true, point: { x: roundMm(best.x), y: roundMm(best.y) } };
}

function intersectLineCircle(
  lineOrigin: Vec2Mm,
  lineNx: number,
  lineNy: number,
  center: Vec2Mm,
  radius: number,
): Vec2Mm[] {
  const tx = -lineNy;
  const ty = lineNx;
  const relX = lineOrigin.x - center.x;
  const relY = lineOrigin.y - center.y;
  const b = 2 * (relX * tx + relY * ty);
  const c = relX * relX + relY * relY - radius * radius;
  const disc = b * b - 4 * c;
  if (disc < -1e-6) return [];
  const sqrtD = Math.sqrt(Math.max(0, disc));
  const t1 = (-b - sqrtD) * 0.5;
  const t2 = (-b + sqrtD) * 0.5;
  const pts: Vec2Mm[] = [{ x: lineOrigin.x + tx * t1, y: lineOrigin.y + ty * t1 }];
  if (sqrtD > 1e-4) {
    pts.push({ x: lineOrigin.x + tx * t2, y: lineOrigin.y + ty * t2 });
  }
  return pts;
}

/**
 * Solves exact 2D hole center constrained by both `ref1` (at `offset1Mm`) and `ref2` (at `offset2Mm`).
 */
export function solveTwoHoleReferences2D(
  ref1: HoleReferenceSpec,
  offset1Mm: number,
  ref2: HoleReferenceSpec,
  offset2Mm: number,
  seedPoint2d?: Vec2Mm,
): { readonly ok: true; readonly point: Vec2Mm } | { readonly ok: false; readonly reason: string } {
  const lin1 = isLinearReference(ref1);
  const lin2 = isLinearReference(ref2);
  if (lin1 && lin2) {
    const l1 = lineEquationFromRef(ref1, offset1Mm, seedPoint2d);
    const l2 = lineEquationFromRef(ref2, offset2Mm, seedPoint2d);
    if (!l1 || !l2) {
      return { ok: false, reason: 'Pick a non-parallel 2nd reference.' };
    }
    const det = l1.nx * l2.ny - l1.ny * l2.nx;
    if (Math.abs(det) < 1e-4) {
      return { ok: false, reason: 'Pick a non-parallel 2nd reference.' };
    }
    const c1 = l1.nx * l1.origin.x + l1.ny * l1.origin.y;
    const c2 = l2.nx * l2.origin.x + l2.ny * l2.origin.y;
    return {
      ok: true,
      point: {
        x: roundMm((c1 * l2.ny - l1.ny * c2) / det),
        y: roundMm((l1.nx * c2 - c1 * l2.nx) / det),
      },
    };
  }
  if (lin1 !== lin2) {
    const lineRef = lin1 ? ref1 : ref2;
    const lineOff = lin1 ? offset1Mm : offset2Mm;
    const ptRef = lin1 ? ref2 : ref1;
    const ptOff = Math.abs(lin1 ? offset2Mm : offset1Mm);
    const line = lineEquationFromRef(lineRef, lineOff, seedPoint2d);
    if (!line) return { ok: false, reason: 'Could not project reference onto face.' };
    const roots = intersectLineCircle(line.origin, line.nx, line.ny, ptRef.anchor2dMm, ptOff);
    return pickNearestRoot(roots, seedPoint2d);
  }
  // Two point references: intersect circles centered at anchor1 & anchor2
  const r1 = Math.max(0, Math.abs(offset1Mm));
  const r2 = Math.max(0, Math.abs(offset2Mm));
  const dx = ref2.anchor2dMm.x - ref1.anchor2dMm.x;
  const dy = ref2.anchor2dMm.y - ref1.anchor2dMm.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6 || d > r1 + r2 + 1e-4 || d < Math.abs(r1 - r2) - 1e-4) {
    return {
      ok: false,
      reason: 'Distance between points does not intersect at these offsets.',
    };
  }
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
  const xm = ref1.anchor2dMm.x + (a * dx) / d;
  const ym = ref1.anchor2dMm.y + (a * dy) / d;
  const rx = (-dy * h) / d;
  const ry = (dx * h) / d;
  const roots: Vec2Mm[] =
    h > 1e-4
      ? [
          { x: xm + rx, y: ym + ry },
          { x: xm - rx, y: ym - ry },
        ]
      : [{ x: xm, y: ym }];
  return pickNearestRoot(roots, seedPoint2d);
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
  if (isLinearReference(ref) && ref.end2dMm) {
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

function directionWord(v: Vec3): 'Right' | 'Left' | 'Back' | 'Front' | 'Top' | 'Bottom' | 'Angled' {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  const nx = v.x / len;
  const ny = v.y / len;
  const nz = v.z / len;
  if (nz > 0.94) return 'Top';
  if (nz < -0.94) return 'Bottom';
  if (ny < -0.94) return 'Front';
  if (ny > 0.94) return 'Back';
  if (nx > 0.94) return 'Right';
  if (nx < -0.94) return 'Left';
  return 'Angled';
}

/** Returns a friendly edge label such as `"Front edge"` or `"Left edge (Extrude 1)"` (never raw IDs). */
export function formatFriendlyEdgeName(
  startWorldMm: Vec3Mm,
  endWorldMm: Vec3Mm,
  facePlane: HoleFacePlane | null,
  ownerName?: string,
): string {
  let word: string;
  if (facePlane) {
    const a2 = worldPointToFace2D(facePlane, startWorldMm);
    const b2 = worldPointToFace2D(facePlane, endWorldMm);
    const mid2 = { x: (a2.x + b2.x) * 0.5, y: (a2.y + b2.y) * 0.5 };
    const absX = Math.abs(b2.x - a2.x);
    const absY = Math.abs(b2.y - a2.y);
    if (absX >= absY * 1.8) {
      word = mid2.y <= 0 ? 'Front' : 'Back';
    } else if (absY >= absX * 1.8) {
      word = mid2.x <= 0 ? 'Left' : 'Right';
    } else {
      const worldMid = {
        x: (startWorldMm.x + endWorldMm.x) * 0.5 - facePlane.originMm.x,
        y: (startWorldMm.y + endWorldMm.y) * 0.5 - facePlane.originMm.y,
        z: (startWorldMm.z + endWorldMm.z) * 0.5 - facePlane.originMm.z,
      };
      word = directionWord(worldMid);
    }
  } else {
    const tan = {
      x: endWorldMm.x - startWorldMm.x,
      y: endWorldMm.y - startWorldMm.y,
      z: endWorldMm.z - startWorldMm.z,
    };
    const w = directionWord(tan);
    word = w === 'Top' || w === 'Bottom' ? 'Vertical' : w === 'Angled' ? 'Angled' : w;
  }
  const base = `${word} edge`;
  return ownerName ? `${base} (${ownerName})` : base;
}

/** Returns a friendly face label such as `"Top face"` or `"Angled face"` (never raw numeric IDs). */
export function formatFriendlyFaceName(normal: Vec3, ownerName?: string): string {
  const dir = directionWord(normal);
  const base = `${dir} face`;
  return ownerName ? `${ownerName} · ${base.toLowerCase()}` : base;
}

/** Returns a friendly vertex label such as `"Corner vertex"` or `"Front-left vertex"` (never raw numeric IDs). */
export function formatFriendlyVertexName(
  worldMm: Vec3Mm,
  facePlane: HoleFacePlane | null,
  ownerName?: string,
): string {
  let base = 'Corner vertex';
  if (facePlane) {
    const p2 = worldPointToFace2D(facePlane, worldMm);
    const lr = p2.x < -0.5 ? 'Left' : p2.x > 0.5 ? 'Right' : '';
    const fb = p2.y < -0.5 ? 'Front' : p2.y > 0.5 ? 'Back' : '';
    if (fb && lr) base = `${fb}-${lr.toLowerCase()} vertex`;
    else if (fb || lr) base = `${fb || lr} vertex`;
  }
  return ownerName ? `${base} (${ownerName})` : base;
}
