import {
  FillRule,
  differenceD,
  intersectD,
  trimCollinearD,
  unionD,
  type PathD,
  type PathsD,
} from 'clipper2-ts';
import type { SketchNode, Vec2Mm } from '@3da/core';
import { isPointInProfileRegion, roundCoordMm, type ProfileRegion } from '@3da/sketch';
import { cleanClipperLoop, CLIPPER_PRECISION_DIGITS } from './clipperHelpers';
import {
  COMBINE_FLATTEN_TOLERANCE_MM,
  COMBINE_MAX_SEGMENTS,
  type CombineOperation,
  type CombineRegionsResult,
} from './combineRegionsTypes';
import { flattenProfileRingMm, resolveRegionOutlineLayer } from './hatchMath';

function toPathD(ring: readonly Vec2Mm[]): PathD {
  return ring.map((pt) => ({ x: pt.x, y: pt.y }));
}

/** Converts a profile region (outer loop plus any even-odd holes) into Clipper `PathsD`. */
export function regionToPathsD(sketch: SketchNode, region: ProfileRegion): PathsD {
  const paths: PathsD = [];
  const outer = flattenProfileRingMm(sketch, region.outer, COMBINE_FLATTEN_TOLERANCE_MM);
  if (outer.length >= 3) paths.push(toPathD(outer));
  for (const hole of region.holes) {
    const holePts = flattenProfileRingMm(sketch, hole, COMBINE_FLATTEN_TOLERANCE_MM);
    if (holePts.length >= 3) paths.push(toPathD(holePts));
  }
  return paths;
}

function applyPairwiseOp(subject: PathsD, clip: PathsD, operation: CombineOperation): PathsD {
  if (operation === 'subtract') {
    return differenceD(subject, clip, FillRule.EvenOdd, CLIPPER_PRECISION_DIGITS);
  }
  if (operation === 'intersect') {
    return intersectD(subject, clip, FillRule.EvenOdd, CLIPPER_PRECISION_DIGITS);
  }
  return unionD(subject, clip, FillRule.EvenOdd, CLIPPER_PRECISION_DIGITS);
}

/**
 * Combines 2+ picked profile regions sequentially in pick order using Clipper2 even-odd booleans.
 * Subtract removes every later region from the first picked; Intersect keeps their common area.
 */
export function combineProfileRegions(
  sketch: SketchNode,
  pickedRegions: readonly ProfileRegion[],
  operation: CombineOperation,
  maxSegments = COMBINE_MAX_SEGMENTS,
): CombineRegionsResult {
  if (pickedRegions.length < 2) {
    return { loops: [], segmentCount: 0, exceededCap: false, isEmpty: false };
  }
  const first = pickedRegions[0];
  if (!first) {
    return { loops: [], segmentCount: 0, exceededCap: false, isEmpty: false };
  }

  let acc = regionToPathsD(sketch, first);
  for (let i = 1; i < pickedRegions.length; i += 1) {
    const nextRegion = pickedRegions[i];
    if (!nextRegion) continue;
    acc = applyPairwiseOp(acc, regionToPathsD(sketch, nextRegion), operation);
    if (acc.length === 0 && operation !== 'union') break;
  }

  const loops: (readonly Vec2Mm[])[] = [];
  let segmentCount = 0;
  for (const rawLoop of acc) {
    const trimmed = trimCollinearD(rawLoop, CLIPPER_PRECISION_DIGITS, false);
    const cleaned = cleanClipperLoop(trimmed);
    if (cleaned.length < 3) continue;
    segmentCount += cleaned.length;
    if (segmentCount > maxSegments) {
      return { loops: [], segmentCount, exceededCap: true, isEmpty: false };
    }
    loops.push(cleaned);
  }

  return {
    loops,
    segmentCount,
    exceededCap: false,
    isEmpty: loops.length === 0,
  };
}

/** Formats the Combine regions panel subtitle (`0 regions`, `1 region`, or `N regions · <first layer>`). */
export function formatCombineRegionsSubtitle(
  sketch: SketchNode,
  pickedRegions: readonly ProfileRegion[],
): string {
  if (pickedRegions.length === 0) return '0 regions';
  if (pickedRegions.length === 1) return '1 region';
  const first = pickedRegions[0];
  const layerName = first ? resolveRegionOutlineLayer(sketch, first).name : 'Cut';
  return `${String(pickedRegions.length)} regions · ${layerName}`;
}

/** Finds an interior anchor point for the numbered pick badge (avoiding holes on ring regions). */
export function computeRegionBadgeAnchorMm(sketch: SketchNode, region: ProfileRegion): Vec2Mm {
  const centroid = region.outer.centroidMm;
  if (isPointInProfileRegion(centroid, region)) {
    return centroid;
  }
  const rings = [
    flattenProfileRingMm(sketch, region.outer, COMBINE_FLATTEN_TOLERANCE_MM),
    ...region.holes.map((hole) => flattenProfileRingMm(sketch, hole, COMBINE_FLATTEN_TOLERANCE_MM)),
  ];
  const crossings: number[] = [];
  const y = centroid.y;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const a = ring[j];
      const b = ring[i];
      if (!a || !b) continue;
      if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
        crossings.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
      }
    }
  }
  crossings.sort((a, b) => a - b);
  let bestSpan = -1;
  let bestX = centroid.x;
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    const x1 = crossings[i];
    const x2 = crossings[i + 1];
    if (x1 === undefined || x2 === undefined) continue;
    const span = x2 - x1;
    if (span > bestSpan) {
      bestSpan = span;
      bestX = (x1 + x2) / 2;
    }
  }
  return bestSpan > 0 ? { x: roundCoordMm(bestX), y } : centroid;
}
