import {
  EndType,
  FillRule,
  JoinType,
  inflatePathsD,
  trimCollinearD,
  unionD,
  type PathD,
  type PathsD,
} from 'clipper2-ts';
import type { Vec2Mm } from '@3da/core';
import { polygonAreaMm2, roundCoordMm } from '@3da/sketch';
import { lookupGlyph } from './glyphFont';

export type TextAlign = 'left' | 'center' | 'right';
export type TextEmbossMode = 'sketch' | 'emboss' | 'deboss' | 'new-body';

export type TextOutlineOptions = {
  readonly text: string;
  readonly heightMm: number;
  readonly strokeWidthMm: number;
  readonly spacingMm: number;
  readonly align: TextAlign;
  readonly xMm: number;
  readonly yMm: number;
  readonly angleDeg: number;
};

export type TextBoundsMm = {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
};

export type TextOutlineResult = {
  readonly loops: readonly (readonly Vec2Mm[])[];
  readonly glyphCount: number;
  readonly loopCount: number;
  readonly segmentCount: number;
  readonly boundsMm: TextBoundsMm;
  readonly exceededCap: boolean;
};

export const TEXT_DEFAULT_HEIGHT_MM = 8;
export const TEXT_DEFAULT_STROKE_MM = 1.2;
export const TEXT_DEFAULT_SPACING_MM = 1.2;
export const TEXT_DEFAULT_DEPTH_MM = 1.2;
export const TEXT_MAX_CHARS = 48;
export const TEXT_MAX_SEGMENTS = 12_000;

const CLIPPER_DIGITS = 4;
const MIN_RING_AREA_MM2 = 1e-4;
const DUPLICATE_EPS_MM = 1e-5;

function clampNumber(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export function normalizeTextOptions(options: TextOutlineOptions): TextOutlineOptions {
  return {
    text: options.text.slice(0, TEXT_MAX_CHARS),
    heightMm: clampNumber(options.heightMm, 1, 200, TEXT_DEFAULT_HEIGHT_MM),
    strokeWidthMm: clampNumber(options.strokeWidthMm, 0.4, 20, TEXT_DEFAULT_STROKE_MM),
    spacingMm: clampNumber(options.spacingMm, 0, 40, TEXT_DEFAULT_SPACING_MM),
    align: options.align,
    xMm: Number.isFinite(options.xMm) ? options.xMm : 0,
    yMm: Number.isFinite(options.yMm) ? options.yMm : 0,
    angleDeg: clampNumber(options.angleDeg, -180, 180, 0),
  };
}

function cleanRing(raw: PathD): readonly Vec2Mm[] {
  const out: Vec2Mm[] = [];
  for (const pt of raw) {
    const next = { x: roundCoordMm(pt.x), y: roundCoordMm(pt.y) };
    const prev = out[out.length - 1];
    if (prev && Math.hypot(next.x - prev.x, next.y - prev.y) <= DUPLICATE_EPS_MM) continue;
    out.push(next);
  }
  while (out.length >= 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (!first || !last || Math.hypot(last.x - first.x, last.y - first.y) > DUPLICATE_EPS_MM) break;
    out.pop();
  }
  return out;
}

function transformStrokePoints(
  pts: readonly (readonly [number, number])[],
  cursorX: number,
  alignOffsetX: number,
  opts: TextOutlineOptions,
  cosA: number,
  sinA: number,
): PathD {
  const h = opts.heightMm;
  return pts.map(([gx, gy]) => {
    const lx = cursorX + gx * h + alignOffsetX;
    const ly = gy * h;
    return {
      x: opts.xMm + lx * cosA - ly * sinA,
      y: opts.yMm + lx * sinA + ly * cosA,
    };
  });
}

function inflateGlyph(
  openPaths: PathsD,
  closedPaths: PathsD,
  halfWidth: number,
  arcTolerance: number,
): PathsD {
  const inflated: PathsD = [];
  if (openPaths.length > 0) {
    inflated.push(
      ...inflatePathsD(
        openPaths,
        halfWidth,
        JoinType.Round,
        EndType.Round,
        2,
        CLIPPER_DIGITS,
        arcTolerance,
      ),
    );
  }
  if (closedPaths.length > 0) {
    inflated.push(
      ...inflatePathsD(
        closedPaths,
        halfWidth,
        JoinType.Round,
        EndType.Joined,
        2,
        CLIPPER_DIGITS,
        arcTolerance,
      ),
    );
  }
  if (inflated.length <= 1) return inflated;
  return unionD(inflated, [], FillRule.NonZero, CLIPPER_DIGITS);
}

function computeTotalAdvance(
  chars: readonly string[],
  heightMm: number,
  spacingMm: number,
): number {
  let width = 0;
  for (let i = 0; i < chars.length; i += 1) {
    const glyph = lookupGlyph(chars[i] ?? ' ');
    width += glyph.advance * heightMm;
    if (i < chars.length - 1) width += spacingMm;
  }
  return width;
}

function computeBounds(loops: readonly (readonly Vec2Mm[])[]): TextBoundsMm {
  const firstPt = loops[0]?.[0];
  if (!firstPt) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  let minX = firstPt.x;
  let maxX = firstPt.x;
  let minY = firstPt.y;
  let maxY = firstPt.y;
  for (const loop of loops) {
    for (const pt of loop) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
  }
  return { minX, minY, maxX, maxY };
}

/** Generates closed watertight 2D vector outline loops (with inner counter holes) for text. */
export function generateTextOutlines(
  rawOptions: TextOutlineOptions,
  maxSegments = TEXT_MAX_SEGMENTS,
): TextOutlineResult {
  const opts = normalizeTextOptions(rawOptions);
  const chars: string[] = [];
  for (const ch of opts.text) chars.push(ch);
  if (chars.length === 0) {
    return {
      loops: [],
      glyphCount: 0,
      loopCount: 0,
      segmentCount: 0,
      boundsMm: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
      exceededCap: false,
    };
  }
  const totalWidth = computeTotalAdvance(chars, opts.heightMm, opts.spacingMm);
  const alignOffsetX =
    opts.align === 'center' ? -totalWidth / 2 : opts.align === 'right' ? -totalWidth : 0;
  const rad = (opts.angleDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const halfWidth = Math.min(opts.strokeWidthMm / 2, opts.heightMm * 0.28);
  const arcTol = Math.max(0.04, opts.strokeWidthMm * 0.06);

  let cursorX = 0;
  let glyphCount = 0;
  const allUnioned: PathsD = [];
  for (const ch of chars) {
    const def = lookupGlyph(ch);
    if (def.strokes.length > 0) {
      glyphCount += 1;
      const openPaths: PathsD = [];
      const closedPaths: PathsD = [];
      for (const stroke of def.strokes) {
        const path = transformStrokePoints(stroke.pts, cursorX, alignOffsetX, opts, cosA, sinA);
        if (stroke.closed) closedPaths.push(path);
        else openPaths.push(path);
      }
      allUnioned.push(...inflateGlyph(openPaths, closedPaths, halfWidth, arcTol));
    }
    cursorX += def.advance * opts.heightMm + opts.spacingMm;
  }

  const combined =
    allUnioned.length > 1 ? unionD(allUnioned, [], FillRule.NonZero, CLIPPER_DIGITS) : allUnioned;

  const loops: (readonly Vec2Mm[])[] = [];
  let segmentCount = 0;
  for (const rawLoop of combined) {
    const trimmed = trimCollinearD(rawLoop, CLIPPER_DIGITS, false);
    const cleaned = cleanRing(trimmed);
    if (cleaned.length < 3 || Math.abs(polygonAreaMm2(cleaned)) < MIN_RING_AREA_MM2) continue;
    segmentCount += cleaned.length;
    if (segmentCount > maxSegments) {
      return {
        loops: [],
        glyphCount,
        loopCount: 0,
        segmentCount,
        boundsMm: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
        exceededCap: true,
      };
    }
    loops.push(cleaned);
  }

  return {
    loops,
    glyphCount,
    loopCount: loops.length,
    segmentCount,
    boundsMm: computeBounds(loops),
    exceededCap: false,
  };
}
