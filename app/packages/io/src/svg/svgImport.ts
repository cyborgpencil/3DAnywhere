import { ImportSafetyError, assertSafeXml } from '../safety/caps';
import {
  circlePrimitive,
  curvesToPrimitives,
  ellipsePrimitive,
  type SketchPrimitive,
  type SvgCurveMode,
  type SvgEllipseMode,
} from './svgCurves';
import {
  elementToShapes,
  isSilentContainer,
  isSkippedGraphic,
  isSvgGraphic,
  skippedTagName,
  type UserShape,
} from './svgElements';
import { multiplySvgMat, parseSvgTransform, SVG_IDENTITY, type SvgMat } from './svgMath';
import type { SvgFoundCounts, SvgNotReadCounts, SvgUseMode } from './svgReport';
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
  readonly skippedItems: Readonly<Record<string, number>>;
  readonly notRead: SvgNotReadCounts;
  readonly found: SvgFoundCounts;
  readonly sourceName: string;
  readonly detectedUnit: SvgUnitName;
};

export type SvgImportOptions = {
  readonly unitOverride?: SvgUnitName | null | undefined;
  readonly scalePercent?: number | undefined;
  readonly sourceName?: string | undefined;
  readonly curves?: SvgCurveMode | undefined;
  readonly ellipses?: SvgEllipseMode | undefined;
  readonly useCopies?: SvgUseMode | undefined;
};

const CONTAINERS = new Set(['svg', 'g', 'a', 'switch']);
const XLINK_NS = 'http://www.w3.org/1999/xlink';

type MutableFound = {
  paths: number;
  rects: number;
  circles: number;
  ellipses: number;
  lines: number;
  polygons: number;
  polylines: number;
  useCopies: number;
  useExpanded: boolean;
};

type MutableNotRead = {
  stylesheetTransforms: number;
  cssTransforms: number;
  stylesheets: number;
};

type WalkStats = {
  nodes: number;
  skipped: number;
  skippedItems: Record<string, number>;
  notRead: MutableNotRead;
  found: MutableFound;
};

type WalkContext = {
  readonly scale: UserScale;
  readonly factor: number;
  readonly curveMode: SvgCurveMode;
  readonly ellipseMode: SvgEllipseMode;
  readonly useMode: SvgUseMode;
  readonly idMap: ReadonlyMap<string, Element>;
  readonly shapes: ParsedSvgShape[];
  readonly stats: WalkStats;
};

function isHidden(el: Element): boolean {
  if (el.getAttribute('display') === 'none') return true;
  return /(?:^|;)\s*display\s*:\s*none\b/.test(el.getAttribute('style') ?? '');
}

function recordSkipped(stats: WalkStats, key: string): void {
  stats.skipped += 1;
  stats.skippedItems[key] = (stats.skippedItems[key] ?? 0) + 1;
}

function bumpNodeAndCheckDepth(stats: WalkStats, depth: number): void {
  stats.nodes += 1;
  if (stats.nodes > SVG_MAX_NODES) {
    throw new ImportSafetyError('too-large', 'The SVG has more elements than the import limit.');
  }
  if (depth > SVG_MAX_DEPTH) {
    throw new ImportSafetyError('nesting', 'The SVG grouping is nested too deeply to import.');
  }
}

function indexElementIds(root: Element): Map<string, Element> {
  const map = new Map<string, Element>();
  let count = 0;
  const visit = (el: Element, depth: number): void => {
    count += 1;
    if (count > SVG_MAX_NODES) {
      throw new ImportSafetyError('too-large', 'The SVG has more elements than the import limit.');
    }
    if (depth > SVG_MAX_DEPTH) {
      throw new ImportSafetyError('nesting', 'The SVG grouping is nested too deeply to import.');
    }
    const id = el.getAttribute('id');
    if (id && !map.has(id)) map.set(id, el);
    for (const child of el.children) visit(child, depth + 1);
  };
  visit(root, 0);
  return map;
}

function inspectStyleElement(el: Element, notRead: MutableNotRead): void {
  const text = el.textContent;
  const matches = text.match(/\btransform\s*:/gi);
  if (matches && matches.length > 0) {
    notRead.stylesheetTransforms += matches.length;
  } else if (text.trim() !== '') {
    notRead.stylesheets += 1;
  }
}

function checkInlineCssTransform(el: Element, notRead: MutableNotRead): void {
  const style = el.getAttribute('style');
  if (style && /(?:^|;)\s*transform\s*:/i.test(style)) {
    notRead.cssTransforms += 1;
  }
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
  ctx: WalkContext,
): void {
  const primitives =
    shape.kind === 'circle'
      ? circlePrimitive(shape.c, shape.r, matrix, ctx.scale, ctx.factor, ctx.curveMode)
      : shape.kind === 'ellipse'
        ? ellipsePrimitive(
            shape.c,
            shape.rx,
            shape.ry,
            matrix,
            ctx.scale,
            ctx.factor,
            ctx.curveMode,
            ctx.ellipseMode,
          )
        : curvesToPrimitives(shape.curves, matrix, ctx.scale, ctx.factor, ctx.curveMode);
  if (primitives.length === 0) return;
  shapes.push({
    primitives,
    closed: shape.kind === 'circle' || shape.kind === 'ellipse' || shape.closed,
  });
}

function recordFoundGraphic(found: MutableFound, tag: string): void {
  if (tag === 'path') found.paths += 1;
  else if (tag === 'rect') found.rects += 1;
  else if (tag === 'circle') found.circles += 1;
  else if (tag === 'ellipse') found.ellipses += 1;
  else if (tag === 'line') found.lines += 1;
  else if (tag === 'polygon') found.polygons += 1;
  else if (tag === 'polyline') found.polylines += 1;
}

function visitGraphic(el: Element, matrix: SvgMat, ctx: WalkContext, inUse: boolean): void {
  if (!inUse) recordFoundGraphic(ctx.stats.found, el.localName);
  const before = ctx.shapes.length;
  for (const shape of elementToShapes(el, ctx.scale.sx, ctx.scale.sy)) {
    pushShape(ctx.shapes, shape, matrix, ctx);
  }
  if (ctx.shapes.length === before) recordSkipped(ctx.stats, el.localName);
}

function scanDefs(el: Element, depth: number, stats: WalkStats): void {
  if (isHidden(el)) return;
  bumpNodeAndCheckDepth(stats, depth);
  if (el.localName === 'style') {
    inspectStyleElement(el, stats.notRead);
    return;
  }
  if (el.localName === 'clipPath' || el.localName === 'mask') {
    recordSkipped(stats, el.localName);
    return;
  }
  for (const child of el.children) scanDefs(child, depth + 1, stats);
}

function resolveUseHref(el: Element): string | null {
  const raw =
    el.getAttribute('href') ?? el.getAttribute('xlink:href') ?? el.getAttributeNS(XLINK_NS, 'href');
  if (!raw) return null;
  const trimmed = raw.trim();
  return trimmed.startsWith('#') && trimmed.length > 1 ? trimmed.slice(1) : null;
}

function symbolViewportMatrix(
  useMat: SvgMat,
  useEl: Element,
  symbolEl: Element,
  sx: number,
  sy: number,
): SvgMat {
  const withTransform = multiplySvgMat(
    useMat,
    parseSvgTransform(symbolEl.getAttribute('transform')),
  );
  const box = parseViewBoxSize(symbolEl.getAttribute('viewBox'));
  if (!box) return withTransform;
  const rawW = useEl.getAttribute('width') ?? symbolEl.getAttribute('width');
  const rawH = useEl.getAttribute('height') ?? symbolEl.getAttribute('height');
  const w = coordToUser(rawW, box.w, sx);
  const h = coordToUser(rawH, box.h, sy);
  if (!(w > 0) || !(h > 0)) return withTransform;
  const scaled = multiplySvgMat(withTransform, {
    a: w / box.w,
    b: 0,
    c: 0,
    d: h / box.h,
    e: 0,
    f: 0,
  });
  return multiplySvgMat(scaled, { a: 1, b: 0, c: 0, d: 1, e: -box.x, f: -box.y });
}

function expandUse(
  el: Element,
  parent: SvgMat,
  depth: number,
  ctx: WalkContext,
  useStack: ReadonlySet<string>,
  inUse: boolean,
): void {
  if (!inUse) ctx.stats.found.useCopies += 1;
  if (ctx.useMode === 'skip') {
    recordSkipped(ctx.stats, 'use');
    return;
  }
  const targetId = resolveUseHref(el);
  const target = targetId ? ctx.idMap.get(targetId) : undefined;
  if (!targetId || !target || useStack.has(targetId)) {
    recordSkipped(ctx.stats, 'use');
    return;
  }
  const baseMat = childMatrix(parent, el, depth, ctx.scale.sx, ctx.scale.sy);
  const dx = coordToUser(el.getAttribute('x'), 0, ctx.scale.sx);
  const dy = coordToUser(el.getAttribute('y'), 0, ctx.scale.sy);
  const useMat =
    dx !== 0 || dy !== 0
      ? multiplySvgMat(baseMat, { a: 1, b: 0, c: 0, d: 1, e: dx, f: dy })
      : baseMat;
  const nextStack = new Set(useStack);
  nextStack.add(targetId);
  if (target.localName === 'symbol') {
    const symMat = symbolViewportMatrix(useMat, el, target, ctx.scale.sx, ctx.scale.sy);
    for (const child of target.children) walk(child, symMat, depth + 1, ctx, nextStack, true);
    return;
  }
  walk(target, useMat, depth + 1, ctx, nextStack, true);
}

function walk(
  el: Element,
  parent: SvgMat,
  depth: number,
  ctx: WalkContext,
  useStack: ReadonlySet<string>,
  inUse: boolean,
): void {
  if (isHidden(el)) return;
  bumpNodeAndCheckDepth(ctx.stats, depth);
  if (el.localName === 'style') {
    inspectStyleElement(el, ctx.stats.notRead);
    return;
  }
  if (el.localName === 'defs') {
    for (const child of el.children) scanDefs(child, depth + 1, ctx.stats);
    return;
  }
  if (isSilentContainer(el) && !(inUse && el.localName === 'symbol')) return;
  if (isSkippedGraphic(el)) {
    recordSkipped(ctx.stats, skippedTagName(el));
    return;
  }
  checkInlineCssTransform(el, ctx.stats.notRead);
  if (el.localName === 'use') {
    expandUse(el, parent, depth, ctx, useStack, inUse);
    return;
  }
  const matrix = childMatrix(parent, el, depth, ctx.scale.sx, ctx.scale.sy);
  if (CONTAINERS.has(el.localName)) {
    for (const child of el.children) walk(child, matrix, depth + 1, ctx, useStack, inUse);
    return;
  }
  if (isSvgGraphic(el)) visitGraphic(el, matrix, ctx, inUse);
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
  const useMode = options.useCopies ?? 'expand';
  const shapes: ParsedSvgShape[] = [];
  const stats: WalkStats = {
    nodes: 0,
    skipped: 0,
    skippedItems: {},
    notRead: { stylesheetTransforms: 0, cssTransforms: 0, stylesheets: 0 },
    found: {
      paths: 0,
      rects: 0,
      circles: 0,
      ellipses: 0,
      lines: 0,
      polygons: 0,
      polylines: 0,
      useCopies: 0,
      useExpanded: useMode === 'expand',
    },
  };
  const ctx: WalkContext = {
    scale,
    factor: scaleFactor(options.scalePercent),
    curveMode: options.curves ?? 'auto',
    ellipseMode: options.ellipses ?? 'spline',
    useMode,
    idMap: indexElementIds(root),
    shapes,
    stats,
  };
  walk(root, SVG_IDENTITY, 0, ctx, new Set(), false);
  return {
    shapes,
    skipped: stats.skipped,
    skippedItems: stats.skippedItems,
    notRead: stats.notRead,
    found: stats.found,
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
      } else if (primitive.kind === 'ellipse') {
        const rad = (primitive.angleDeg * Math.PI) / 180;
        const hx = Math.hypot(
          primitive.majorRadiusMm * Math.cos(rad),
          primitive.minorRadiusMm * Math.sin(rad),
        );
        const hy = Math.hypot(
          primitive.majorRadiusMm * Math.sin(rad),
          primitive.minorRadiusMm * Math.cos(rad),
        );
        take(primitive.c.x - hx, primitive.c.y - hy);
        take(primitive.c.x + hx, primitive.c.y + hy);
      } else {
        for (const point of primitive.points) take(point.x, point.y);
      }
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { width: maxX - minX, height: maxY - minY };
}
