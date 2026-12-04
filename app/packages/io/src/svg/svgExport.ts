import { getSketchNode, type NodeId, type ProjectDocument, type SketchNode } from '@3da/core';
import type { ParsedSvgShape } from './svgImport';
import type { SketchPrimitive } from './svgCurves';
import { circleThrough, type SvgPt } from './svgMath';
import { MM_PER_SVG_UNIT } from './svgUnits';

export type SvgExportUnit = 'mm' | 'in' | 'px';
export type SvgConstructionMode = 'omit' | 'dashed';

export type SvgExportOptions = {
  readonly unit?: SvgExportUnit | undefined;
  readonly construction?: SvgConstructionMode | undefined;
  readonly paddingMm?: number | undefined;
};

const EXPORT_PAD_MM = 2;

function fmt(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 1e6) / 1e6;
  return String(rounded);
}

function flip(point: { readonly xMm: number; readonly yMm: number } | SvgPt): SvgPt {
  if ('xMm' in point) return { x: point.xMm, y: -point.yMm };
  return { x: point.x, y: -point.y };
}

function arcSamples(start: SvgPt, mid: SvgPt, end: SvgPt): SvgPt[] {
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
  const points = [start];
  for (let i = 1; i <= 8; i += 1) {
    const t = startAng + (delta * i) / 8;
    points.push({
      x: circle.c.x + circle.r * Math.cos(t),
      y: circle.c.y + circle.r * Math.sin(t),
    });
  }
  return points;
}

function arcPath(start: SvgPt, mid: SvgPt, end: SvgPt, unit: number): string {
  const circle = circleThrough(start, mid, end);
  if (!circle || !(circle.r > 1e-6)) {
    return `<line x1="${fmt(start.x / unit)}" y1="${fmt(start.y / unit)}" x2="${fmt(end.x / unit)}" y2="${fmt(end.y / unit)}"/>`;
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
  const r = fmt(circle.r / unit);
  return `<path d="M ${fmt(start.x / unit)} ${fmt(start.y / unit)} A ${r} ${r} 0 ${String(large)} ${String(sweep)} ${fmt(end.x / unit)} ${fmt(end.y / unit)}"/>`;
}

type ExportPiece = {
  readonly markup: string;
  readonly points: readonly SvgPt[];
  readonly dashed: boolean;
};

function linePiece(a: SvgPt, b: SvgPt, dashed: boolean, unit: number): ExportPiece {
  return {
    dashed,
    points: [a, b],
    markup: `<line x1="${fmt(a.x / unit)}" y1="${fmt(a.y / unit)}" x2="${fmt(b.x / unit)}" y2="${fmt(b.y / unit)}"/>`,
  };
}

function pointOf(sketch: SketchNode, id: NodeId): { xMm: number; yMm: number } | null {
  const entity = sketch.entities[id];
  return entity?.kind === 'point' ? { xMm: entity.xMm, yMm: entity.yMm } : null;
}

function entityPieces(sketch: SketchNode, dashed: boolean, unit: number): ExportPiece[] {
  const pieces: ExportPiece[] = [];
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind === 'line') {
      const a = pointOf(sketch, entity.startPointId);
      const b = pointOf(sketch, entity.endPointId);
      if (a && b) pieces.push(linePiece(flip(a), flip(b), dashed, unit));
    } else if (entity.kind === 'circle') {
      const c = pointOf(sketch, entity.centerPointId);
      if (!c) continue;
      const svgC = flip(c);
      const r = entity.diameterMm / 2;
      pieces.push({
        dashed,
        points: [
          { x: svgC.x - r, y: svgC.y - r },
          { x: svgC.x + r, y: svgC.y + r },
        ],
        markup: `<circle cx="${fmt(svgC.x / unit)}" cy="${fmt(svgC.y / unit)}" r="${fmt(r / unit)}"/>`,
      });
    } else if (entity.kind === 'arc') {
      const start = pointOf(sketch, entity.startPointId);
      const mid = pointOf(sketch, entity.midPointId);
      const end = pointOf(sketch, entity.endPointId);
      if (!start || !mid || !end) continue;
      const s = flip(start);
      const m = flip(mid);
      const e = flip(end);
      pieces.push({ dashed, points: arcSamples(s, m, e), markup: arcPath(s, m, e, unit) });
    } else if (entity.kind === 'spline') {
      const pts = entity.controlPointIds.flatMap((id) => {
        const point = pointOf(sketch, id);
        return point ? [flip(point)] : [];
      });
      for (let i = 1; i < pts.length; i += 1) {
        const a = pts[i - 1];
        const b = pts[i];
        if (a && b) pieces.push(linePiece(a, b, dashed, unit));
      }
    }
  }
  return pieces;
}

function primitivePieces(primitive: SketchPrimitive, unit: number): ExportPiece[] {
  if (primitive.kind === 'line')
    return [linePiece(flip(primitive.a), flip(primitive.b), false, unit)];
  if (primitive.kind === 'circle') {
    const c = flip(primitive.c);
    return [
      {
        dashed: false,
        points: [
          { x: c.x - primitive.r, y: c.y - primitive.r },
          { x: c.x + primitive.r, y: c.y + primitive.r },
        ],
        markup: `<circle cx="${fmt(c.x / unit)}" cy="${fmt(c.y / unit)}" r="${fmt(primitive.r / unit)}"/>`,
      },
    ];
  }
  if (primitive.kind === 'arc') {
    const s = flip(primitive.start);
    const m = flip(primitive.mid);
    const e = flip(primitive.end);
    return [{ dashed: false, points: arcSamples(s, m, e), markup: arcPath(s, m, e, unit) }];
  }
  const pieces: ExportPiece[] = [];
  const pts = primitive.points.map((point) => flip(point));
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1];
    const b = pts[i];
    if (a && b) pieces.push(linePiece(a, b, false, unit));
  }
  return pieces;
}

function wrapSvg(
  pieces: readonly ExportPiece[],
  unitName: SvgExportUnit,
  unit: number,
  padMm: number,
): string {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const piece of pieces) {
    for (const point of piece.points) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 10;
    maxY = 10;
  }
  const pad = padMm;
  const x = (minX - pad) / unit;
  const y = (minY - pad) / unit;
  const w = Math.max((maxX - minX + pad * 2) / unit, 1e-6);
  const h = Math.max((maxY - minY + pad * 2) / unit, 1e-6);
  const solid = pieces.filter((piece) => !piece.dashed).map((piece) => piece.markup);
  const dashed = pieces.filter((piece) => piece.dashed).map((piece) => piece.markup);
  const body = [
    ...solid,
    dashed.length > 0 ? `<g stroke-dasharray="1 0.6">${dashed.join('')}</g>` : '',
  ].join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(w)}${unitName}" height="${fmt(h)}${unitName}" viewBox="${fmt(x)} ${fmt(y)} ${fmt(w)} ${fmt(h)}" fill="none" stroke="#14181f" stroke-width="${fmt(0.2 / unit)}">${body}</svg>`;
}

function piecesForEntity(
  sketch: SketchNode,
  entityId: string,
  dashed: boolean,
  unit: number,
): ExportPiece[] {
  const only: SketchNode = { ...sketch, entities: {} };
  const entity = sketch.entities[entityId];
  if (!entity) return [];
  const withPoints: SketchNode = {
    ...only,
    entities: { ...pointEntities(sketch, entity), [entity.id]: entity },
  };
  return entityPieces(withPoints, dashed, unit);
}

function pointEntities(
  sketch: SketchNode,
  entity: SketchNode['entities'][string],
): SketchNode['entities'] {
  const ids =
    entity.kind === 'line'
      ? [entity.startPointId, entity.endPointId]
      : entity.kind === 'circle'
        ? [entity.centerPointId]
        : entity.kind === 'arc'
          ? [entity.startPointId, entity.endPointId, entity.midPointId]
          : entity.kind === 'spline'
            ? [...entity.controlPointIds]
            : [];
  const entities: Record<string, SketchNode['entities'][string]> = {};
  for (const id of ids) {
    const point = sketch.entities[id];
    if (point) entities[id] = point;
  }
  return entities;
}

/** Exports a sketch to SVG. Construction is omitted or dashed. Y is flipped back to SVG down. */
export function sketchToSvg(sketch: SketchNode, options: SvgExportOptions = {}): string {
  const unitName = options.unit ?? 'mm';
  const unit = MM_PER_SVG_UNIT[unitName];
  const omit = (options.construction ?? 'omit') === 'omit';
  const pieces: ExportPiece[] = [];
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind === 'point' || entity.reference || (entity.construction && omit)) continue;
    pieces.push(...piecesForEntity(sketch, entity.id, entity.construction, unit));
  }
  return wrapSvg(pieces, unitName, unit, options.paddingMm ?? EXPORT_PAD_MM);
}

/** Small safe preview of imported primitives (no user-supplied markup). */
export function shapesToPreviewSvg(shapes: readonly ParsedSvgShape[]): string {
  const pieces = shapes.flatMap((shape) =>
    shape.primitives.flatMap((primitive) => primitivePieces(primitive, 1)),
  );
  return wrapSvg(pieces, 'mm', 1, EXPORT_PAD_MM);
}

/** Outliner selection when it is a sketch, otherwise the active sketch. */
export function resolveExportSketch(
  doc: ProjectDocument,
  selectedNodeId: NodeId | null,
): SketchNode | null {
  if (selectedNodeId) {
    const selected = getSketchNode(doc, selectedNodeId);
    if (selected) return selected;
  }
  if (doc.activeSketchId === null) return null;
  return getSketchNode(doc, doc.activeSketchId) ?? null;
}

/** File name for an SVG download. Falls back when the sketch name has no usable characters. */
export function svgFileName(sketchName: string): string {
  const cleaned = sketchName.replace(/[^\w .-]+/g, '').trim() || 'sketch';
  return cleaned.toLowerCase().endsWith('.svg') ? cleaned : `${cleaned}.svg`;
}
