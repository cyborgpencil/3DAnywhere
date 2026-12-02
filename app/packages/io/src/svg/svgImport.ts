import { ImportSafetyError, assertSafeXml } from '../safety/caps';
import { circlePrimitive, curvesToPrimitives, type SketchPrimitive } from './svgCurves';
import {
  elementToShapes,
  isSilentContainer,
  isSkippedGraphic,
  isSvgGraphic,
  type UserShape,
} from './svgElements';
import { multiplySvgMat, parseSvgTransform, SVG_IDENTITY, type SvgMat } from './svgMath';
import {
  coordToUser,
  detectedSvgUnit,
  parseViewBoxSize,
  readSvgViewport,
  userUnitScale,
  type SvgUnitName,
  type UserScale,
} from './svgUnits';

export const SVG_MAX_CHARS = 2_000_000;
export const SVG_MAX_NODES = 5_000;
export const SVG_MAX_DEPTH = 24;

export type ParsedSvgShape = {
  readonly primitives: readonly SketchPrimitive[];
  readonly closed: boolean;
};

export type ParsedSvg = {
  readonly shapes: readonly ParsedSvgShape[];
  readonly skipped: number;
  readonly sourceName: string;
  readonly detectedUnit: SvgUnitName;
};

export type SvgImportOptions = {
  readonly unitOverride?: SvgUnitName | null | undefined;
  readonly scalePercent?: number | undefined;
  readonly sourceName?: string | undefined;
};

const CONTAINERS = new Set(['svg', 'g', 'a', 'switch']);

type WalkStats = { nodes: number; skipped: number };

function isHidden(el: Element): boolean {
  if (el.getAttribute('display') === 'none') return true;
  return /(?:^|;)\s*display\s*:\s*none\b/.test(el.getAttribute('style') ?? '');
}

function nestedViewport(parent: SvgMat, el: Element, sx: number, sy: number): SvgMat {
  const moved = multiplySvgMat(parent, {
    a: 1,
    b: 0,
    c: 0,
    d: 1,
    e: coordToUser(el.getAttribute('x'), 0, sx),
    f: coordToUser(el.getAttribute('y'), 0, sy),
  });
  const box = parseViewBoxSize(el.getAttribute('viewBox'));
  if (!box) return moved;
  const w = coordToUser(el.getAttribute('width'), box.w, sx);
  const h = coordToUser(el.getAttribute('height'), box.h, sy);
  if (!(w > 0) || !(h > 0)) return moved;
  const scaled = multiplySvgMat(moved, { a: w / box.w, b: 0, c: 0, d: h / box.h, e: 0, f: 0 });
  return multiplySvgMat(scaled, { a: 1, b: 0, c: 0, d: 1, e: -box.x, f: -box.y });
}

function childMatrix(parent: SvgMat, el: Element, depth: number, sx: number, sy: number): SvgMat {
  const transformed = multiplySvgMat(parent, parseSvgTransform(el.getAttribute('transform')));
  if (el.localName === 'svg' && depth > 0) return nestedViewport(transformed, el, sx, sy);
  return transformed;
}

function pushShape(
  shapes: ParsedSvgShape[],
  shape: UserShape,
  matrix: SvgMat,
  scale: UserScale,
  factor: number,
): void {
  const primitives =
    shape.kind === 'circle'
      ? circlePrimitive(shape.c, shape.r, matrix, scale, factor)
      : curvesToPrimitives(shape.curves, matrix, scale, factor);
  if (primitives.length === 0) return;
  shapes.push({ primitives, closed: shape.kind === 'circle' || shape.closed });
}

function visitGraphic(
  el: Element,
  matrix: SvgMat,
  scale: UserScale,
  factor: number,
  shapes: ParsedSvgShape[],
  stats: WalkStats,
): void {
  const before = shapes.length;
  for (const shape of elementToShapes(el, scale.sx, scale.sy)) {
    pushShape(shapes, shape, matrix, scale, factor);
  }
  if (shapes.length === before) stats.skipped += 1;
}

function walk(
  el: Element,
  parent: SvgMat,
  depth: number,
  scale: UserScale,
  factor: number,
  shapes: ParsedSvgShape[],
  stats: WalkStats,
): void {
  if (isHidden(el)) return;
  stats.nodes += 1;
  if (stats.nodes > SVG_MAX_NODES) {
    throw new ImportSafetyError('too-large', 'The SVG has more elements than the import limit.');
  }
  if (depth > SVG_MAX_DEPTH) {
    throw new ImportSafetyError('nesting', 'The SVG grouping is nested too deeply to import.');
  }
  if (isSilentContainer(el)) return;
  if (isSkippedGraphic(el)) {
    stats.skipped += 1;
    return;
  }
  const matrix = childMatrix(parent, el, depth, scale.sx, scale.sy);
  if (CONTAINERS.has(el.localName)) {
    for (const child of el.children) walk(child, matrix, depth + 1, scale, factor, shapes, stats);
    return;
  }
  if (isSvgGraphic(el)) visitGraphic(el, matrix, scale, factor, shapes, stats);
}

function scaleFactor(percent: number | undefined): number {
  if (percent === undefined || !Number.isFinite(percent) || percent === 0) return 1;
  return percent / 100;
}

/** Parses SVG markup into sketch-millimetre primitives. Y is flipped (SVG down → sketch −Y). */
export function parseSvgMarkup(text: string, options: SvgImportOptions = {}): ParsedSvg {
  if (text.length > SVG_MAX_CHARS) {
    throw new ImportSafetyError('too-large', 'The SVG is larger than the import limit.');
  }
  assertSafeXml(text);
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.localName !== 'svg') {
    throw new ImportSafetyError('corrupt', 'The SVG file could not be parsed.');
  }
  const viewport = readSvgViewport(root);
  const scale = userUnitScale(viewport, options.unitOverride ?? null);
  const shapes: ParsedSvgShape[] = [];
  const stats: WalkStats = { nodes: 0, skipped: 0 };
  walk(root, SVG_IDENTITY, 0, scale, scaleFactor(options.scalePercent), shapes, stats);
  return {
    shapes,
    skipped: stats.skipped,
    sourceName: options.sourceName ?? 'svg',
    detectedUnit: options.unitOverride ?? detectedSvgUnit(viewport),
  };
}

/** Axis-aligned size of imported geometry, in sketch millimetres. */
export function parsedSvgSize(
  parsed: ParsedSvg,
): { readonly width: number; readonly height: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const take = (x: number, y: number): void => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const shape of parsed.shapes) {
    for (const primitive of shape.primitives) {
      if (primitive.kind === 'line') {
        take(primitive.a.x, primitive.a.y);
        take(primitive.b.x, primitive.b.y);
      } else if (primitive.kind === 'circle') {
        take(primitive.c.x - primitive.r, primitive.c.y - primitive.r);
        take(primitive.c.x + primitive.r, primitive.c.y + primitive.r);
      } else if (primitive.kind === 'arc') {
        take(primitive.start.x, primitive.start.y);
        take(primitive.mid.x, primitive.mid.y);
        take(primitive.end.x, primitive.end.y);
      } else {
        for (const point of primitive.points) take(point.x, point.y);
      }
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { width: maxX - minX, height: maxY - minY };
}
