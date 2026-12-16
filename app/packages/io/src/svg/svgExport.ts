import {
  defaultExportFileName,
  getSketchNode,
  isContainerNode,
  type NodeId,
  type ProjectDocument,
  type SketchNode,
} from '@3da/core';
import type { ParsedSvgShape } from './svgImport';
import {
  escapeXmlAttr,
  fmtSvgNum,
  primitivePieces,
  sketchEntityPieces,
  toSafeSvgId,
  type ExportPiece,
  type SvgConstructionMode,
  type SvgExportCurves,
} from './svgExportGeometry';
import { MM_PER_SVG_UNIT } from './svgUnits';

export type { SvgConstructionMode, SvgExportCurves } from './svgExportGeometry';

export type SvgExportScope = 'active' | 'visible' | 'selection';
export type SvgExportUnit = 'mm' | 'in' | 'px';
export type SvgExportLayers = 'per-sketch' | 'flat';

export const DEFAULT_SVG_STROKE_WIDTH_MM = 0.25;

export type SvgArtboardBackgroundOptions = {
  readonly kind: 'white' | 'grid' | 'transparent' | 'color';
  readonly colorHex?: string | undefined;
};

export type SvgArtboardExportOptions = {
  readonly widthMm: number;
  readonly heightMm: number;
  readonly viewBox: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly dpi?: number | undefined;
  readonly background?: SvgArtboardBackgroundOptions | undefined;
};

export type SvgExportOptions = {
  readonly unit?: SvgExportUnit | undefined;
  readonly curves?: SvgExportCurves | undefined;
  readonly construction?: SvgConstructionMode | undefined;
  readonly layers?: SvgExportLayers | undefined;
  readonly strokeWidthMm?: number | undefined;
  readonly paddingMm?: number | undefined;
  readonly entityIds?: ReadonlySet<NodeId> | undefined;
  readonly artboard?: SvgArtboardExportOptions | undefined;
};

export type SvgExportTargets = {
  readonly sketches: readonly SketchNode[];
  readonly entityIds?: ReadonlySet<NodeId> | undefined;
  readonly sketchCount: number;
  readonly entityCount: number;
};

const EXPORT_PAD_MM = 2;

function computeBounds(pieces: readonly ExportPiece[]): {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
} {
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
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 10, maxY: 10 };
  return { minX, minY, maxX, maxY };
}

function artboardBackgroundMarkup(
  vx: number,
  vy: number,
  vw: number,
  vh: number,
  bg: SvgArtboardBackgroundOptions | undefined,
): string {
  if (!bg || bg.kind === 'transparent' || bg.kind === 'grid') return '';
  const fill = bg.kind === 'color' ? (bg.colorHex ?? '#ffffff') : '#ffffff';
  return `<rect data-artboard-bg="true" x="${fmtSvgNum(vx)}" y="${fmtSvgNum(vy)}" width="${fmtSvgNum(vw)}" height="${fmtSvgNum(vh)}" fill="${escapeXmlAttr(fill)}" stroke="none" />`;
}

function formatSvgRoot(
  body: string,
  allPieces: readonly ExportPiece[],
  unitName: SvgExportUnit,
  unit: number,
  padMm: number,
  strokeWidthMm: number,
  artboard?: SvgArtboardExportOptions,
): string {
  if (artboard) {
    const w = Math.max(artboard.widthMm / unit, 1e-6);
    const h = Math.max(artboard.heightMm / unit, 1e-6);
    const vx = artboard.viewBox.x / unit;
    const vy = artboard.viewBox.y / unit;
    const vw = Math.max(artboard.viewBox.width / unit, 1e-6);
    const vh = Math.max(artboard.viewBox.height / unit, 1e-6);
    const bgRect = artboardBackgroundMarkup(vx, vy, vw, vh, artboard.background);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${fmtSvgNum(w)}${unitName}" height="${fmtSvgNum(h)}${unitName}" viewBox="${fmtSvgNum(vx)} ${fmtSvgNum(vy)} ${fmtSvgNum(vw)} ${fmtSvgNum(vh)}" fill="none" stroke="#14181f" stroke-width="${fmtSvgNum(strokeWidthMm / unit)}">${bgRect}${body}</svg>`;
  }
  const { minX, minY, maxX, maxY } = computeBounds(allPieces);
  const x = (minX - padMm) / unit;
  const y = (minY - padMm) / unit;
  const w = Math.max((maxX - minX + padMm * 2) / unit, 1e-6);
  const h = Math.max((maxY - minY + padMm * 2) / unit, 1e-6);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${fmtSvgNum(w)}${unitName}" height="${fmtSvgNum(h)}${unitName}" viewBox="${fmtSvgNum(x)} ${fmtSvgNum(y)} ${fmtSvgNum(w)} ${fmtSvgNum(h)}" fill="none" stroke="#14181f" stroke-width="${fmtSvgNum(strokeWidthMm / unit)}">${body}</svg>`;
}

function dashAttr(unit: number): string {
  return `${fmtSvgNum(1 / unit)} ${fmtSvgNum(0.6 / unit)}`;
}

function buildBody(
  groups: readonly { readonly sketch: SketchNode; readonly pieces: readonly ExportPiece[] }[],
  construction: SvgConstructionMode,
  layers: SvgExportLayers,
  unit: number,
): string {
  const dash = dashAttr(unit);
  const usedIds = new Set<string>(construction === 'layer' ? ['construction'] : []);
  const layerDashed: string[] = [];
  const out: string[] = [];
  const flatSolid: string[] = [];
  const flatDashed: string[] = [];

  for (const group of groups) {
    const solid = group.pieces.filter((piece) => !piece.dashed).map((piece) => piece.markup);
    const dashed = group.pieces.filter((piece) => piece.dashed).map((piece) => piece.markup);
    if (construction === 'layer') layerDashed.push(...dashed);
    if (layers === 'per-sketch') {
      const inner = [
        ...solid,
        construction === 'dashed' && dashed.length > 0
          ? `<g stroke-dasharray="${dash}">${dashed.join('')}</g>`
          : '',
      ].join('');
      if (inner.length > 0) {
        const safeId = toSafeSvgId(group.sketch.name, usedIds);
        out.push(`<g id="${safeId}" data-name="${escapeXmlAttr(group.sketch.name)}">${inner}</g>`);
      }
    } else {
      flatSolid.push(...solid);
      if (construction === 'dashed') flatDashed.push(...dashed);
    }
  }
  if (layers === 'flat') {
    out.push(...flatSolid);
    if (flatDashed.length > 0) out.push(`<g stroke-dasharray="${dash}">${flatDashed.join('')}</g>`);
  }
  if (construction === 'layer' && layerDashed.length > 0) {
    out.push(
      `<g id="construction" display="none" stroke-dasharray="${dash}">${layerDashed.join('')}</g>`,
    );
  }
  return out.join('');
}

/** True when a sketch and every ancestor container up to root are visible. */
export function isSketchVisible(doc: ProjectDocument, sketchId: NodeId): boolean {
  let current = doc.nodes[sketchId];
  const seen = new Set<NodeId>();
  while (current) {
    if (!current.visible) return false;
    if (current.parentId === null || seen.has(current.id)) return true;
    seen.add(current.id);
    current = doc.nodes[current.parentId];
  }
  return false;
}

/** Visible sketches in document tree order (pre-order from rootAssemblyId). */
export function getVisibleSketches(doc: ProjectDocument): readonly SketchNode[] {
  const result: SketchNode[] = [];
  const visited = new Set<NodeId>();
  const walk = (nodeId: NodeId): void => {
    if (visited.has(nodeId)) return;
    visited.add(nodeId);
    const node = doc.nodes[nodeId];
    if (!node || !node.visible) return;
    if (node.kind === 'sketch') {
      result.push(node);
      return;
    }
    if (isContainerNode(node)) {
      for (const childId of node.childIds) walk(childId);
    }
  };
  walk(doc.rootAssemblyId);
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'sketch' && !visited.has(node.id) && isSketchVisible(doc, node.id)) {
      result.push(node);
    }
  }
  return result;
}

/** Visible sketches nested directly inside an SvgDocumentNode or its child DrawLayerNodes. */
export function getDocumentSketches(doc: ProjectDocument, svgDocId: NodeId): readonly SketchNode[] {
  const root = doc.nodes[svgDocId];
  if (root?.kind !== 'svg-document' || !root.visible) return [];
  const result: SketchNode[] = [];
  const visited = new Set<NodeId>();
  const walk = (nodeId: NodeId): void => {
    if (visited.has(nodeId)) return;
    visited.add(nodeId);
    const node = doc.nodes[nodeId];
    if (!node || !node.visible) return;
    if (node.kind === 'sketch') {
      result.push(node);
      return;
    }
    if (isContainerNode(node)) {
      for (const childId of node.childIds) walk(childId);
    }
  };
  walk(svgDocId);
  return result;
}

/** Selected sketch entity IDs eligible for export (excludes points and reference outlines). */
export function exportableSelectedEntityIds(
  sketch: SketchNode | null,
  selectedEntityIds: readonly NodeId[],
): readonly NodeId[] {
  if (!sketch) return [];
  return selectedEntityIds.filter((id) => {
    const entity = sketch.entities[id];
    return entity !== undefined && entity.kind !== 'point' && entity.reference !== true;
  });
}

/** Active sketch default when 1 sketch is visible, otherwise All visible sketches. */
export function defaultExportScope(
  doc: ProjectDocument,
  selectedNodeId: NodeId | null,
): SvgExportScope {
  const visible = getVisibleSketches(doc);
  const active = resolveExportSketch(doc, selectedNodeId);
  if (visible.length > 1) return 'visible';
  if (active !== null) return 'active';
  if (visible.length > 0) return 'visible';
  return 'active';
}

/** Resolves sketches, selection filter, and exportable counts for the Export SVG dialog. */
export function resolveExportTargets(
  doc: ProjectDocument,
  params: {
    readonly scope: SvgExportScope;
    readonly selectedNodeId: NodeId | null;
    readonly selectedEntityIds: readonly NodeId[];
    readonly construction: SvgConstructionMode;
  },
): SvgExportTargets {
  const active = resolveExportSketch(doc, params.selectedNodeId);
  const selectionIds = exportableSelectedEntityIds(active, params.selectedEntityIds);
  let sketches: readonly SketchNode[] = [];
  let entityIds: ReadonlySet<NodeId> | undefined;
  if (params.scope === 'visible') {
    sketches = getVisibleSketches(doc);
  } else if (params.scope === 'selection') {
    if (active && selectionIds.length > 0) {
      sketches = [active];
      entityIds = new Set(selectionIds);
    }
  } else if (active) {
    sketches = [active];
  }

  let entityCount = 0;
  for (const sketch of sketches) {
    for (const entity of Object.values(sketch.entities)) {
      if (entity.kind === 'point' || entity.reference === true) continue;
      if (entityIds && !entityIds.has(entity.id)) continue;
      if (entity.construction && params.construction === 'omit') continue;
      entityCount += 1;
    }
  }
  return { sketches, entityIds, sketchCount: sketches.length, entityCount };
}

/** Exports one or more sketches in their own 2D coordinates to SVG. */
export function sketchesToSvg(
  sketches: readonly SketchNode[],
  options: SvgExportOptions = {},
): string {
  const unitName = options.unit ?? 'mm';
  const dpi = options.artboard?.dpi;
  const unit =
    unitName === 'px' && dpi !== undefined && Number.isFinite(dpi) && dpi > 0
      ? 25.4 / dpi
      : MM_PER_SVG_UNIT[unitName];
  const curves = options.curves ?? 'native';
  const construction = options.construction ?? 'omit';
  const layers = options.layers ?? 'per-sketch';
  const strokeWidthMm =
    options.strokeWidthMm !== undefined && options.strokeWidthMm > 0
      ? options.strokeWidthMm
      : DEFAULT_SVG_STROKE_WIDTH_MM;
  const padMm = options.paddingMm ?? EXPORT_PAD_MM;

  const groups = sketches.map((sketch) => ({
    sketch,
    pieces: sketchEntityPieces(sketch, {
      curves,
      construction,
      unit,
      entityIds: options.entityIds,
    }),
  }));
  const allPieces = groups.flatMap((group) => group.pieces);
  const body = buildBody(groups, construction, layers, unit);
  return formatSvgRoot(body, allPieces, unitName, unit, padMm, strokeWidthMm, options.artboard);
}

/** Exports a single sketch to flat SVG by default (legacy signature). */
export function sketchToSvg(sketch: SketchNode, options: SvgExportOptions = {}): string {
  return sketchesToSvg([sketch], { layers: 'flat', ...options });
}

/** Small safe preview of imported primitives (no user-supplied markup). */
export function shapesToPreviewSvg(shapes: readonly ParsedSvgShape[]): string {
  const pieces = shapes.flatMap((shape) =>
    shape.primitives.flatMap((primitive) => primitivePieces(primitive, 1)),
  );
  const body = pieces.map((piece) => piece.markup).join('');
  // Turquoise strokes so the preview reads on the dark dialog (the export default is near-black).
  return formatSvgRoot(body, pieces, 'mm', 1, EXPORT_PAD_MM, 0.6).replace(
    'stroke="#14181f"',
    'stroke="#2ec4c6"',
  );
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

/** File name for an SVG download. Falls back when the project or sketch name has no usable characters. */
export function svgFileName(sketchName: string): string {
  return defaultExportFileName(sketchName, '.svg');
}
