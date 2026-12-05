import {
  EndType,
  FillRule,
  JoinType,
  inflatePathsD,
  trimCollinearD,
  unionD,
  type PathsD,
} from 'clipper2-ts';
import type { SketchNode, Vec2Mm } from '@3da/core';
import type { ProfileRegion } from '@3da/sketch';
import { cleanClipperLoop, CLIPPER_PRECISION_DIGITS } from './clipperHelpers';
import { regionToPathsD } from './combineRegionsMath';
import { resolveRegionOutlineLayer } from './hatchMath';
import {
  OFFSET_DEFAULT_DISTANCE_MM,
  OFFSET_FLATTEN_TOLERANCE_MM,
  OFFSET_MAX_DISTANCE_MM,
  OFFSET_MAX_SEGMENTS,
  OFFSET_MIN_DISTANCE_MM,
  OFFSET_MITER_LIMIT,
  type OffsetGenerationResult,
  type OffsetOptions,
} from './offsetTypes';

/** Clamps offset distance (mm) to `[0.01, 100]`, defaulting invalid values to `1.00`. */
export function clampOffsetDistanceMm(distanceMm: number): number {
  if (!Number.isFinite(distanceMm)) return OFFSET_DEFAULT_DISTANCE_MM;
  return Math.max(OFFSET_MIN_DISTANCE_MM, Math.min(OFFSET_MAX_DISTANCE_MM, distanceMm));
}

function normalizePickedRegionsToPathsD(
  sketch: SketchNode,
  pickedRegions: readonly ProfileRegion[],
): PathsD {
  const first = pickedRegions[0];
  if (!first) return [];
  // Even-odd union ensures consistent outer (CCW) vs hole (CW) orientation for Clipper2 offsetting.
  let acc = unionD(regionToPathsD(sketch, first), FillRule.EvenOdd, CLIPPER_PRECISION_DIGITS);
  for (let i = 1; i < pickedRegions.length; i += 1) {
    const nextRegion = pickedRegions[i];
    if (!nextRegion) continue;
    acc = unionD(
      acc,
      regionToPathsD(sketch, nextRegion),
      FillRule.EvenOdd,
      CLIPPER_PRECISION_DIGITS,
    );
  }
  return acc;
}

/** Offsets 1+ picked profile regions outward or inward using Clipper2 even-odd offsetting. */
export function offsetProfileRegions(
  sketch: SketchNode,
  pickedRegions: readonly ProfileRegion[],
  options: Pick<OffsetOptions, 'distanceMm' | 'side' | 'corners'>,
  maxSegments = OFFSET_MAX_SEGMENTS,
): OffsetGenerationResult {
  const effectiveDistanceMm = clampOffsetDistanceMm(options.distanceMm);
  if (pickedRegions.length === 0) {
    return {
      loops: [],
      segmentCount: 0,
      exceededCap: false,
      isEmpty: false,
      effectiveDistanceMm,
    };
  }

  const normalized = normalizePickedRegionsToPathsD(sketch, pickedRegions);
  if (normalized.length === 0) {
    return {
      loops: [],
      segmentCount: 0,
      exceededCap: false,
      isEmpty: true,
      effectiveDistanceMm,
    };
  }

  const delta = options.side === 'outside' ? effectiveDistanceMm : -effectiveDistanceMm;
  const joinType = options.corners === 'sharp' ? JoinType.Miter : JoinType.Round;
  const rawLoops = inflatePathsD(
    normalized,
    delta,
    joinType,
    EndType.Polygon,
    OFFSET_MITER_LIMIT,
    CLIPPER_PRECISION_DIGITS,
    OFFSET_FLATTEN_TOLERANCE_MM,
  );

  const loops: (readonly Vec2Mm[])[] = [];
  let segmentCount = 0;
  for (const rawLoop of rawLoops) {
    const trimmed = trimCollinearD(rawLoop, CLIPPER_PRECISION_DIGITS, false);
    const cleaned = cleanClipperLoop(trimmed);
    if (cleaned.length < 3) continue;
    segmentCount += cleaned.length;
    if (segmentCount > maxSegments) {
      return {
        loops: [],
        segmentCount,
        exceededCap: true,
        isEmpty: false,
        effectiveDistanceMm,
      };
    }
    loops.push(cleaned);
  }

  return {
    loops,
    segmentCount,
    exceededCap: false,
    isEmpty: loops.length === 0,
    effectiveDistanceMm,
  };
}

/** Formats the Offset panel subtitle (`0 regions`, `1 region · <layer>`, or `N regions · <first layer>`). */
export function formatOffsetSubtitle(
  sketch: SketchNode,
  pickedRegions: readonly ProfileRegion[],
): string {
  if (pickedRegions.length === 0) return '0 regions';
  const first = pickedRegions[0];
  const layerName = first ? resolveRegionOutlineLayer(sketch, first).name : 'Cut';
  const unit = pickedRegions.length === 1 ? 'region' : 'regions';
  return `${String(pickedRegions.length)} ${unit} · ${layerName}`;
}
