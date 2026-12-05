import {
  getSketchLayers,
  resolveEntityLayer,
  type SketchLayer,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import {
  computeThreePointArc,
  roundCoordMm,
  type ClosedProfile,
  type ProfileRegion,
  type ProfileSegmentMm,
} from '@3da/sketch';
import {
  HATCH_DEFAULT_SPACING_MM,
  HATCH_FLATTEN_TOLERANCE_MM,
  HATCH_MAX_SEGMENTS,
  HATCH_MIN_SPACING_MM,
  type HatchGenerationResult,
  type HatchOptions,
  type HatchSegmentMm,
} from './hatchTypes';
import { flattenArcMm, flattenCircleMm, flattenSplineControlPoints } from './splineFlatten';

type RotPt = { readonly u: number; readonly v: number };

const SCAN_EPS = 1e-6;
const MIN_SEG_LEN_MM = 1e-4;

function dropClosingDuplicate(pts: readonly Vec2Mm[]): readonly Vec2Mm[] {
  if (pts.length < 2) return pts;
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (first && last && Math.hypot(last.x - first.x, last.y - first.y) <= SCAN_EPS) {
    return pts.slice(0, -1);
  }
  return pts;
}

function readSplineControlPointsMm(sketch: SketchNode, entityId: string): Vec2Mm[] | null {
  const ent = sketch.entities[entityId];
  if (ent?.kind !== 'spline') return null;
  const controls: Vec2Mm[] = [];
  for (const ptId of ent.controlPointIds) {
    const pt = sketch.entities[ptId];
    if (pt?.kind === 'point') controls.push({ x: pt.xMm, y: pt.yMm });
  }
  return controls.length >= 2 ? controls : null;
}

function appendWalkSegment(
  sketch: SketchNode,
  segments: readonly ProfileSegmentMm[],
  index: number,
  cursor: Vec2Mm,
  toleranceMm: number,
  out: Vec2Mm[],
): { readonly nextIndex: number; readonly nextCursor: Vec2Mm } {
  const seg = segments[index];
  if (!seg || seg.kind === 'circle') {
    return { nextIndex: index + 1, nextCursor: cursor };
  }
  if (seg.kind === 'arc') {
    const geom = computeThreePointArc(cursor, seg.endMm, seg.midMm);
    if (!geom.isCollinear && geom.radiusMm > SCAN_EPS) {
      const arcPts = flattenArcMm(
        cursor,
        geom.centerMm,
        geom.radiusMm,
        seg.endMm,
        geom.ccw,
        toleranceMm,
      );
      out.push(...arcPts.slice(1));
    } else {
      out.push(seg.endMm);
    }
    return { nextIndex: index + 1, nextCursor: seg.endMm };
  }
  const splineControls = seg.entityId ? readSplineControlPointsMm(sketch, seg.entityId) : null;
  if (splineControls) {
    let endIdx = index;
    let lastEnd = seg.endMm;
    while (endIdx + 1 < segments.length) {
      const nextSeg = segments[endIdx + 1];
      if (nextSeg?.kind !== 'line' || nextSeg.entityId !== seg.entityId) break;
      endIdx += 1;
      lastEnd = nextSeg.endMm;
    }
    const firstCtrl = splineControls[0];
    const lastCtrl = splineControls[splineControls.length - 1];
    const reversed =
      firstCtrl &&
      lastCtrl &&
      Math.hypot(cursor.x - lastCtrl.x, cursor.y - lastCtrl.y) <
        Math.hypot(cursor.x - firstCtrl.x, cursor.y - firstCtrl.y);
    const ordered = reversed ? [...splineControls].reverse() : splineControls;
    const flattened = flattenSplineControlPoints(ordered, toleranceMm);
    if (flattened.length >= 2) {
      out.push(...flattened.slice(1));
      return { nextIndex: endIdx + 1, nextCursor: lastEnd };
    }
  }
  out.push(seg.endMm);
  return { nextIndex: index + 1, nextCursor: seg.endMm };
}

/** Flattens a closed profile (line, arc, circle, or spline) to a closed polygon ring at `toleranceMm`. */
export function flattenProfileRingMm(
  sketch: SketchNode,
  profile: ClosedProfile,
  toleranceMm = HATCH_FLATTEN_TOLERANCE_MM,
): readonly Vec2Mm[] {
  const firstSeg = profile.segmentsMm?.[0];
  if (profile.kind === 'circle' && firstSeg?.kind === 'circle') {
    return dropClosingDuplicate(flattenCircleMm(firstSeg.centerMm, firstSeg.radiusMm, toleranceMm));
  }
  if (profile.entityIds.length === 1) {
    const onlyId = profile.entityIds[0];
    const controls = onlyId ? readSplineControlPointsMm(sketch, onlyId) : null;
    if (controls) {
      const flattened = dropClosingDuplicate(flattenSplineControlPoints(controls, toleranceMm));
      if (flattened.length >= 3) return flattened;
    }
  }
  if (profile.startMm && profile.segmentsMm && profile.segmentsMm.length > 0) {
    const out: Vec2Mm[] = [profile.startMm];
    let cursor = profile.startMm;
    let idx = 0;
    while (idx < profile.segmentsMm.length) {
      const step = appendWalkSegment(sketch, profile.segmentsMm, idx, cursor, toleranceMm, out);
      idx = step.nextIndex;
      cursor = step.nextCursor;
    }
    const cleaned = dropClosingDuplicate(out);
    if (cleaned.length >= 3) return cleaned;
  }
  return profile.polygonMm;
}

function rotateRings(
  rings: readonly (readonly Vec2Mm[])[],
  cos: number,
  sin: number,
): { readonly rotated: RotPt[][]; readonly minV: number; readonly maxV: number } {
  let minV = Infinity;
  let maxV = -Infinity;
  const rotated: RotPt[][] = [];
  for (const ring of rings) {
    if (ring.length < 3) continue;
    const rRing: RotPt[] = [];
    for (const pt of ring) {
      const u = pt.x * cos + pt.y * sin;
      const v = -pt.x * sin + pt.y * cos;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
      rRing.push({ u, v });
    }
    rotated.push(rRing);
  }
  return { rotated, minV, maxV };
}

/** Clips parallel scanlines at `angleDeg` against even-odd polygon rings (`outer` + `holes`). */
export function clipScanlinesForAngle(
  rings: readonly (readonly Vec2Mm[])[],
  spacingMm: number,
  angleDeg: number,
  maxSegments: number,
  existingCount = 0,
): { readonly segments: HatchSegmentMm[]; readonly exceededCap: boolean } {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const { rotated, minV, maxV } = rotateRings(rings, cos, sin);
  if (rotated.length === 0 || !Number.isFinite(minV) || maxV - minV <= SCAN_EPS) {
    return { segments: [], exceededCap: false };
  }
  const kMin = Math.floor((minV + SCAN_EPS) / spacingMm) + 1;
  const kMax = Math.ceil((maxV - SCAN_EPS) / spacingMm) - 1;
  if (kMax < kMin) return { segments: [], exceededCap: false };

  const segments: HatchSegmentMm[] = [];
  const crossings: number[] = [];
  for (let k = kMin; k <= kMax; k += 1) {
    const v = k * spacingMm;
    crossings.length = 0;
    for (const ring of rotated) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
        const a = ring[j];
        const b = ring[i];
        if (!a || !b) continue;
        if ((a.v <= v && b.v > v) || (b.v <= v && a.v > v)) {
          crossings.push(a.u + ((v - a.v) * (b.u - a.u)) / (b.v - a.v));
        }
      }
    }
    crossings.sort((x, y) => x - y);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const u1 = crossings[i];
      const u2 = crossings[i + 1];
      if (u1 === undefined || u2 === undefined || u2 - u1 <= MIN_SEG_LEN_MM) continue;
      if (existingCount + segments.length + 1 > maxSegments) {
        return { segments: [], exceededCap: true };
      }
      segments.push({
        startMm: {
          x: roundCoordMm(u1 * cos - v * sin),
          y: roundCoordMm(u1 * sin + v * cos),
        },
        endMm: {
          x: roundCoordMm(u2 * cos - v * sin),
          y: roundCoordMm(u2 * sin + v * cos),
        },
      });
    }
  }
  return { segments, exceededCap: false };
}

/** Clamps hatch spacing to the 0.10 mm floor. */
export function clampHatchSpacingMm(spacingMm: number): number {
  if (!Number.isFinite(spacingMm)) return HATCH_DEFAULT_SPACING_MM;
  return Math.max(HATCH_MIN_SPACING_MM, spacingMm);
}

/** Generates clipped hatch segments for all picked even-odd profile regions, enforcing the segment cap. */
export function generateHatchForRegions(
  sketch: SketchNode,
  regions: readonly ProfileRegion[],
  options: Pick<HatchOptions, 'spacingMm' | 'angleDeg' | 'crossHatch'>,
  maxSegments = HATCH_MAX_SEGMENTS,
): HatchGenerationResult {
  const effectiveSpacingMm = clampHatchSpacingMm(options.spacingMm);
  if (regions.length === 0) {
    return { segments: [], totalCount: 0, exceededCap: false, effectiveSpacingMm };
  }
  const angleDeg = Number.isFinite(options.angleDeg) ? options.angleDeg : 0;
  const allSegments: HatchSegmentMm[] = [];
  const flattenedRegions = regions.map((region) => [
    flattenProfileRingMm(sketch, region.outer, HATCH_FLATTEN_TOLERANCE_MM),
    ...region.holes.map((hole) => flattenProfileRingMm(sketch, hole, HATCH_FLATTEN_TOLERANCE_MM)),
  ]);

  const angles = options.crossHatch ? [angleDeg, angleDeg + 90] : [angleDeg];
  for (const ang of angles) {
    for (const rings of flattenedRegions) {
      const pass = clipScanlinesForAngle(
        rings,
        effectiveSpacingMm,
        ang,
        maxSegments,
        allSegments.length,
      );
      if (pass.exceededCap) {
        return {
          segments: [],
          totalCount: maxSegments + 1,
          exceededCap: true,
          effectiveSpacingMm,
        };
      }
      allSegments.push(...pass.segments);
    }
  }
  return {
    segments: allSegments,
    totalCount: allSegments.length,
    exceededCap: false,
    effectiveSpacingMm,
  };
}

/** Resolves the sketch layer owning a region's outer outline. */
export function resolveRegionOutlineLayer(sketch: SketchNode, region: ProfileRegion): SketchLayer {
  for (const id of region.outer.entityIds) {
    const ent = sketch.entities[id];
    if (ent) return resolveEntityLayer(sketch, ent);
  }
  const first = getSketchLayers(sketch)[0];
  if (!first) throw new Error('Sketch has no layers.');
  return first;
}

/** Formats the Hatch fill panel subtitle (`N region(s) · <layer>` or `0 regions`). */
export function formatHatchSubtitle(
  sketch: SketchNode,
  pickedRegions: readonly ProfileRegion[],
): string {
  if (pickedRegions.length === 0) return '0 regions';
  const countLabel =
    pickedRegions.length === 1 ? '1 region' : `${String(pickedRegions.length)} regions`;
  const layerNames = new Set(
    pickedRegions.map((region) => resolveRegionOutlineLayer(sketch, region).name),
  );
  const layerLabel = layerNames.size === 1 ? ([...layerNames][0] ?? 'Cut') : 'Mixed';
  return `${countLabel} · ${layerLabel}`;
}
