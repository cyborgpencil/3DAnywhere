import type { NodeId, SketchEntity, SketchNode } from '@3da/core';
import type { SketchPrimitive } from './svgCurves';
import { circleThrough, type SvgPt } from './svgMath';

export type SvgExportCurves = 'native' | 'polylines';
export type SvgConstructionMode = 'omit' | 'dashed' | 'layer';

export type ExportPiece = {
  readonly markup: string;
  readonly points: readonly SvgPt[];
  readonly dashed: boolean;
};

const CIRCLE_POLYLINE_STEPS = 64;

export function fmtSvgNum(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 1e6) / 1e6;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

export function flipSvgPt(point: { readonly xMm: number; readonly yMm: number } | SvgPt): SvgPt {
  if ('xMm' in point) return { x: point.xMm, y: -point.yMm };
  return { x: point.x, y: -point.y };
}

export function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function toSafeSvgId(name: string, used: Set<string>): string {
  const cleaned = name.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  const base = /^[A-Za-z_]/.test(cleaned) ? cleaned : `sketch-${cleaned || 'layer'}`;
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) {
    candidate = `${base}-${String(suffix)}`;
    suffix += 1;
  }
  used.add(candidate);
  return candidate;
}

export function linePiece(a: SvgPt, b: SvgPt, dashed: boolean, unit: number): ExportPiece {
  return {
    dashed,
    points: [a, b],
    markup: `<line x1="${fmtSvgNum(a.x / unit)}" y1="${fmtSvgNum(a.y / unit)}" x2="${fmtSvgNum(b.x / unit)}" y2="${fmtSvgNum(b.y / unit)}"/>`,
  };
}

function polylineMarkup(points: readonly SvgPt[], unit: number): string {
  const coords = points
    .map((pt) => `${fmtSvgNum(pt.x / unit)},${fmtSvgNum(pt.y / unit)}`)
    .join(' ');
  return `<polyline points="${coords}"/>`;
}

export function circlePolylinePiece(
  center: SvgPt,
  radius: number,
  dashed: boolean,
  unit: number,
): ExportPiece {
  const pts: SvgPt[] = [];
  for (let i = 0; i <= CIRCLE_POLYLINE_STEPS; i += 1) {
    const t = (i / CIRCLE_POLYLINE_STEPS) * Math.PI * 2;
    pts.push({ x: center.x + radius * Math.cos(t), y: center.y + radius * Math.sin(t) });
  }
  return {
    dashed,
    points: [
      { x: center.x - radius, y: center.y - radius },
      { x: center.x + radius, y: center.y + radius },
    ],
    markup: polylineMarkup(pts, unit),
  };
}

export function arcSamples(start: SvgPt, mid: SvgPt, end: SvgPt): SvgPt[] {
  const circle = circleThrough(start, mid, end);
  if (!circle) return [start, end];
  const ang = (p: SvgPt): number => Math.atan2(p.y - circle.c.y, p.x - circle.c.x);
  const startAng = ang(start);
  const turn = Math.PI * 2;
  const rel = (p: SvgPt): number => {
    const mod = (ang(p) - startAng) % turn;
    return mod < 0 ? mod + turn : mod;
  };
  const endRel = rel(end);
  const delta = rel(mid) <= endRel + 1e-9 ? endRel : endRel - turn;
  const steps = Math.max(16, Math.ceil(Math.abs(delta) / (Math.PI / 16)));
  const points = [start];
  for (let i = 1; i <= steps; i += 1) {
    const t = startAng + (delta * i) / steps;
    points.push({
      x: circle.c.x + circle.r * Math.cos(t),
      y: circle.c.y + circle.r * Math.sin(t),
    });
  }
  return points;
}

export function arcPathMarkup(start: SvgPt, mid: SvgPt, end: SvgPt, unit: number): string {
  const circle = circleThrough(start, mid, end);
  if (!circle || !(circle.r > 1e-6)) {
    return `<line x1="${fmtSvgNum(start.x / unit)}" y1="${fmtSvgNum(start.y / unit)}" x2="${fmtSvgNum(end.x / unit)}" y2="${fmtSvgNum(end.y / unit)}"/>`;
  }
  const ang = (p: SvgPt): number => Math.atan2(p.y - circle.c.y, p.x - circle.c.x);
  const turn = Math.PI * 2;
  const rel = (from: number, to: number): number => {
    const mod = (to - from) % turn;
    return mod < 0 ? mod + turn : mod;
  };
  const startAng = ang(start);
  const endRel = rel(startAng, ang(end));
  const sweep = rel(startAng, ang(mid)) <= endRel + 1e-9 ? 1 : 0;
  const chosen = sweep === 1 ? endRel : turn - endRel;
  const large = chosen > Math.PI ? 1 : 0;
  const r = fmtSvgNum(circle.r / unit);
  return `<path d="M ${fmtSvgNum(start.x / unit)} ${fmtSvgNum(start.y / unit)} A ${r} ${r} 0 ${String(large)} ${String(sweep)} ${fmtSvgNum(end.x / unit)} ${fmtSvgNum(end.y / unit)}"/>`;
}

export function arcPiece(
  start: SvgPt,
  mid: SvgPt,
  end: SvgPt,
  dashed: boolean,
  unit: number,
  curves: SvgExportCurves,
): ExportPiece {
  const samples = arcSamples(start, mid, end);
  return {
    dashed,
    points: samples,
    markup:
      curves === 'native' ? arcPathMarkup(start, mid, end, unit) : polylineMarkup(samples, unit),
  };
}

function cubicSample(p1: SvgPt, c1: SvgPt, c2: SvgPt, p2: SvgPt, t: number): SvgPt {
  const u = 1 - t;
  return {
    x: u * u * u * p1.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p2.x,
    y: u * u * u * p1.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p2.y,
  };
}

/** Clamped Catmull-Rom cubic Bezier chain through control points when `curves === 'native'`. */
export function splinePiece(
  pts: readonly SvgPt[],
  dashed: boolean,
  unit: number,
  curves: SvgExportCurves,
): ExportPiece | null {
  const first = pts[0];
  const second = pts[1];
  if (!first || !second) return null;
  if (pts.length === 2) return linePiece(first, second, dashed, unit);
  if (curves === 'polylines') {
    return { dashed, points: [...pts], markup: polylineMarkup(pts, unit) };
  }
  const segs: string[] = [`M ${fmtSvgNum(first.x / unit)} ${fmtSvgNum(first.y / unit)}`];
  const boundsPts: SvgPt[] = [first];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[Math.max(0, i - 1)] ?? first;
    const p1 = pts[i] ?? first;
    const p2 = pts[i + 1] ?? second;
    const p3 = pts[Math.min(pts.length - 1, i + 2)] ?? p2;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    segs.push(
      `C ${fmtSvgNum(c1.x / unit)} ${fmtSvgNum(c1.y / unit)} ${fmtSvgNum(c2.x / unit)} ${fmtSvgNum(c2.y / unit)} ${fmtSvgNum(p2.x / unit)} ${fmtSvgNum(p2.y / unit)}`,
    );
    for (const t of [0.25, 0.5, 0.75, 1]) boundsPts.push(cubicSample(p1, c1, c2, p2, t));
  }
  return { dashed, points: boundsPts, markup: `<path d="${segs.join(' ')}"/>` };
}

function ellipsePiece(
  svgC: SvgPt,
  majorRadiusMm: number,
  minorRadiusMm: number,
  sketchAngleDeg: number,
  dashed: boolean,
  unit: number,
  curves: SvgExportCurves,
): ExportPiece {
  let a = Math.abs(majorRadiusMm);
  let b = Math.abs(minorRadiusMm);
  let deg = sketchAngleDeg;
  if (b > a) {
    [a, b] = [b, a];
    deg += 90;
  }
  const mod = ((deg % 180) + 180) % 180;
  const canonicalDeg = mod > 90 ? mod - 180 : mod;
  const svgRad = (-canonicalDeg * Math.PI) / 180;
  const cosR = Math.cos(svgRad);
  const sinR = Math.sin(svgRad);
  const pts: SvgPt[] = [];
  for (let i = 0; i <= CIRCLE_POLYLINE_STEPS; i += 1) {
    const t = (i / CIRCLE_POLYLINE_STEPS) * Math.PI * 2;
    const lx = a * Math.cos(t);
    const ly = b * Math.sin(t);
    pts.push({
      x: svgC.x + lx * cosR - ly * sinR,
      y: svgC.y + lx * sinR + ly * cosR,
    });
  }
  if (curves === 'polylines') {
    return { dashed, points: pts, markup: polylineMarkup(pts, unit) };
  }
  const cx = fmtSvgNum(svgC.x / unit);
  const cy = fmtSvgNum(svgC.y / unit);
  const rx = fmtSvgNum(a / unit);
  const ry = fmtSvgNum(b / unit);
  const rot =
    Math.abs(canonicalDeg) > 1e-4
      ? ` transform="rotate(${fmtSvgNum(-canonicalDeg)} ${cx} ${cy})"`
      : '';
  return {
    dashed,
    points: pts,
    markup: `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"${rot}/>`,
  };
}

function pointOf(sketch: SketchNode, id: NodeId): { xMm: number; yMm: number } | null {
  const entity = sketch.entities[id];
  return entity?.kind === 'point' ? { xMm: entity.xMm, yMm: entity.yMm } : null;
}

function oneEntityPiece(
  sketch: SketchNode,
  entity: SketchEntity,
  curves: SvgExportCurves,
  unit: number,
): ExportPiece | null {
  const dashed = entity.construction;
  if (entity.kind === 'line') {
    const a = pointOf(sketch, entity.startPointId);
    const b = pointOf(sketch, entity.endPointId);
    return a && b ? linePiece(flipSvgPt(a), flipSvgPt(b), dashed, unit) : null;
  }
  if (entity.kind === 'circle') {
    const c = pointOf(sketch, entity.centerPointId);
    if (!c) return null;
    const svgC = flipSvgPt(c);
    const r = entity.diameterMm / 2;
    if (curves === 'polylines') return circlePolylinePiece(svgC, r, dashed, unit);
    return {
      dashed,
      points: [
        { x: svgC.x - r, y: svgC.y - r },
        { x: svgC.x + r, y: svgC.y + r },
      ],
      markup: `<circle cx="${fmtSvgNum(svgC.x / unit)}" cy="${fmtSvgNum(svgC.y / unit)}" r="${fmtSvgNum(r / unit)}"/>`,
    };
  }
  if (entity.kind === 'arc') {
    const start = pointOf(sketch, entity.startPointId);
    const mid = pointOf(sketch, entity.midPointId);
    const end = pointOf(sketch, entity.endPointId);
    if (!start || !mid || !end) return null;
    return arcPiece(flipSvgPt(start), flipSvgPt(mid), flipSvgPt(end), dashed, unit, curves);
  }
  if (entity.kind === 'spline') {
    const pts = entity.controlPointIds.flatMap((id) => {
      const point = pointOf(sketch, id);
      return point ? [flipSvgPt(point)] : [];
    });
    return splinePiece(pts, dashed, unit, curves);
  }
  if (entity.kind === 'ellipse') {
    const c = pointOf(sketch, entity.centerPointId);
    if (!c) return null;
    return ellipsePiece(
      flipSvgPt(c),
      entity.majorRadiusMm,
      entity.minorRadiusMm,
      entity.angleDeg,
      dashed,
      unit,
      curves,
    );
  }
  return null;
}

export function sketchEntityPieces(
  sketch: SketchNode,
  options: {
    readonly curves: SvgExportCurves;
    readonly construction: SvgConstructionMode;
    readonly unit: number;
    readonly entityIds?: ReadonlySet<NodeId> | undefined;
  },
): ExportPiece[] {
  const omit = options.construction === 'omit';
  const pieces: ExportPiece[] = [];
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind === 'point' || entity.reference === true) continue;
    if (options.entityIds && !options.entityIds.has(entity.id)) continue;
    if (entity.construction && omit) continue;
    const piece = oneEntityPiece(sketch, entity, options.curves, options.unit);
    if (piece) pieces.push(piece);
  }
  return pieces;
}

export function primitivePieces(primitive: SketchPrimitive, unit: number): ExportPiece[] {
  if (primitive.kind === 'line') {
    return [linePiece(flipSvgPt(primitive.a), flipSvgPt(primitive.b), false, unit)];
  }
  if (primitive.kind === 'circle') {
    const c = flipSvgPt(primitive.c);
    return [
      {
        dashed: false,
        points: [
          { x: c.x - primitive.r, y: c.y - primitive.r },
          { x: c.x + primitive.r, y: c.y + primitive.r },
        ],
        markup: `<circle cx="${fmtSvgNum(c.x / unit)}" cy="${fmtSvgNum(c.y / unit)}" r="${fmtSvgNum(primitive.r / unit)}"/>`,
      },
    ];
  }
  if (primitive.kind === 'arc') {
    const s = flipSvgPt(primitive.start);
    const m = flipSvgPt(primitive.mid);
    const e = flipSvgPt(primitive.end);
    return [{ dashed: false, points: arcSamples(s, m, e), markup: arcPathMarkup(s, m, e, unit) }];
  }
  if (primitive.kind === 'ellipse') {
    return [
      ellipsePiece(
        flipSvgPt(primitive.c),
        primitive.majorRadiusMm,
        primitive.minorRadiusMm,
        primitive.angleDeg,
        false,
        unit,
        'native',
      ),
    ];
  }
  const pieces: ExportPiece[] = [];
  const pts = primitive.points.map((point) => flipSvgPt(point));
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1];
    const b = pts[i];
    if (a && b) pieces.push(linePiece(a, b, false, unit));
  }
  if (primitive.closed && pts.length >= 2) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (first && last) pieces.push(linePiece(last, first, false, unit));
  }
  return pieces;
}
