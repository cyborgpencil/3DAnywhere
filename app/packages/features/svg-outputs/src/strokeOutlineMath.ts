import { EndType, JoinType, inflatePathsD, type PathD } from 'clipper2-ts';
import type { Vec2Mm } from '@3da/core';
import { roundCoordMm } from '@3da/sketch';
import {
  STROKE_DEFAULT_WIDTH_MM,
  STROKE_FLATTEN_TOLERANCE_MM,
  STROKE_MAX_SEGMENTS,
  STROKE_MIN_WIDTH_MM,
  STROKE_MITER_LIMIT,
  type SketchPathChain,
  type StrokeCapStyle,
  type StrokeJoinStyle,
  type StrokeOutlineChainResult,
  type StrokeOutlineGenerationResult,
  type StrokeOutlineOptions,
} from './strokeOutlineTypes';

const CLIPPER_PRECISION_DIGITS = 4;
const DUPLICATE_EPS_MM = 1e-6;

/** Clamps stroke width to the 0.05 mm minimum. */
export function clampStrokeWidthMm(widthMm: number): number {
  if (!Number.isFinite(widthMm)) return STROKE_DEFAULT_WIDTH_MM;
  return Math.max(STROKE_MIN_WIDTH_MM, widthMm);
}

function mapJoinType(join: StrokeJoinStyle): JoinType {
  if (join === 'miter') return JoinType.Miter;
  if (join === 'bevel') return JoinType.Bevel;
  return JoinType.Round;
}

function mapCapEndType(caps: StrokeCapStyle): EndType {
  if (caps === 'round') return EndType.Round;
  if (caps === 'square') return EndType.Square;
  return EndType.Butt;
}

function cleanOutputLoop(raw: PathD): readonly Vec2Mm[] {
  const cleaned: Vec2Mm[] = [];
  for (const pt of raw) {
    const next = { x: roundCoordMm(pt.x), y: roundCoordMm(pt.y) };
    const prev = cleaned[cleaned.length - 1];
    if (prev && Math.hypot(next.x - prev.x, next.y - prev.y) <= DUPLICATE_EPS_MM) continue;
    cleaned.push(next);
  }
  while (cleaned.length >= 2) {
    const first = cleaned[0];
    const last = cleaned[cleaned.length - 1];
    if (!first || !last || Math.hypot(last.x - first.x, last.y - first.y) > DUPLICATE_EPS_MM) break;
    cleaned.pop();
  }
  return cleaned;
}

/** Offsets picked open and closed chains by half `widthMm` using Clipper2 `inflatePathsD`. */
export function generateStrokeOutlines(
  pickedChains: readonly SketchPathChain[],
  options: Pick<StrokeOutlineOptions, 'widthMm' | 'join' | 'caps'>,
  maxSegments = STROKE_MAX_SEGMENTS,
): StrokeOutlineGenerationResult {
  const effectiveWidthMm = clampStrokeWidthMm(options.widthMm);
  if (pickedChains.length === 0) {
    return { chainResults: [], loops: [], segmentCount: 0, exceededCap: false, effectiveWidthMm };
  }
  const halfWidth = effectiveWidthMm / 2;
  const joinType = mapJoinType(options.join);
  const openEndType = mapCapEndType(options.caps);

  const chainResults: StrokeOutlineChainResult[] = [];
  const allLoops: (readonly Vec2Mm[])[] = [];
  let segmentCount = 0;

  for (const chain of pickedChains) {
    const inputPath: PathD = chain.pointsMm.map((pt) => ({ x: pt.x, y: pt.y }));
    const endType = chain.closed ? EndType.Joined : openEndType;
    const rawLoops = inflatePathsD(
      [inputPath],
      halfWidth,
      joinType,
      endType,
      STROKE_MITER_LIMIT,
      CLIPPER_PRECISION_DIGITS,
      STROKE_FLATTEN_TOLERANCE_MM,
    );
    const cleanedLoops: (readonly Vec2Mm[])[] = [];
    for (const rawLoop of rawLoops) {
      const cleaned = cleanOutputLoop(rawLoop);
      if (cleaned.length < 3) continue;
      segmentCount += cleaned.length;
      if (segmentCount > maxSegments) {
        return {
          chainResults: [],
          loops: [],
          segmentCount,
          exceededCap: true,
          effectiveWidthMm,
        };
      }
      cleanedLoops.push(cleaned);
      allLoops.push(cleaned);
    }
    if (cleanedLoops.length > 0) {
      chainResults.push({
        chainId: chain.id,
        layerId: chain.layerId,
        loops: cleanedLoops,
      });
    }
  }

  return {
    chainResults,
    loops: allLoops,
    segmentCount,
    exceededCap: false,
    effectiveWidthMm,
  };
}
