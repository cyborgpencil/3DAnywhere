import {
  resolveEntityLayer,
  type CameraState,
  type NodeId,
  type Point2D,
  type ProjectDocument,
  type SketchNode,
  type SnapResult,
  type ToolManagerSnapshot,
  type Vec2Mm,
} from '@3da/core';
import {
  applySolveResultToSketch,
  computeThreePointArc,
  sampleSplinePoints,
  type SketchTopologyAnalysis,
} from '@3da/sketch';
import {
  DEFAULT_BASE_PX_PER_MM,
  formatNumericValue,
  type LiveCanvasFieldOverlay,
  type OpenEndBadgeOverlay,
  type ProfileTagOverlay,
  type RenderArc,
  type RenderCircle,
  type RenderLine,
  type RenderPoint,
  type RenderSpline,
  type ViewportRect,
} from '@3da/ui';
import { DIMENSION_TOOL_ID } from '../../features/dimensions/src/index';
import type { IdleNodeSnapshot } from '../../features/close-gap/src/index';
import type { PlaneFrame } from '../../features/view-cube/src/index';
import { createOverlayProjector, type OverlayProjector } from './overlayProjector';
import { mapPreviewStyleToUi } from './sketchDimOverlayBuilders';
export { resolveBlockedVisuals } from './sketchBlockedVisuals';

export type MoveEntityPreview = {
  readonly sketchId: NodeId;
  readonly positions?: Readonly<Record<NodeId, Vec2Mm>> | undefined;
  readonly blockerIds?: readonly NodeId[] | undefined;
};

/** Builds a transient preview SketchNode using solved idle-drag or Move-card entity positions. */
export function buildIdleDragPreviewSketch(
  sketch: SketchNode | null,
  idleDrag: IdleNodeSnapshot['dragState'],
  movePositions?: MoveEntityPreview | null,
): SketchNode | null {
  if (!sketch) return null;
  const trial =
    movePositions?.positions && movePositions.sketchId === sketch.id
      ? applySolveResultToSketch(sketch, { ok: true, positions: movePositions.positions })
      : sketch;
  if (!idleDrag) return trial;
  const positions =
    idleDrag.solvedPositions[idleDrag.pointId] !== undefined
      ? idleDrag.solvedPositions
      : { ...idleDrag.solvedPositions, [idleDrag.pointId]: idleDrag.currentMm };
  return applySolveResultToSketch(trial, {
    ok: true,
    positions,
    circleDiameters: idleDrag.solvedCircleDiameters,
  });
}

function getEffectivePointPosition(
  pointId: string,
  xMm: number,
  yMm: number,
  idleDrag: IdleNodeSnapshot['dragState'],
): Vec2Mm {
  if (idleDrag) {
    const solved = idleDrag.solvedPositions[pointId];
    if (solved) return solved;
    if (idleDrag.pointId === pointId) return idleDrag.currentMm;
  }
  return { x: xMm, y: yMm };
}

/** A projected line or point whose body edge is gone: drawn as a fixed copy (amber). */
function isStaleProjection(ent: SketchNode['entities'][string]): boolean {
  return (ent.kind === 'line' || ent.kind === 'point') && ent.projectedFrom?.stale === true;
}

type EntityStyle = {
  readonly reference?: true;
  readonly referenceBroken?: boolean;
  readonly highlighted: boolean;
  readonly blocked: boolean;
  readonly layerColor: string | undefined;
};

function appendArcOrSpline(
  ent: SketchNode['entities'][string],
  posMap: ReadonlyMap<string, Vec2Mm>,
  style: EntityStyle,
  pxPerMm: number,
  toScreen: (pt: Vec2Mm) => Point2D,
  out: { appliedArcs: RenderArc[]; appliedSplines: RenderSpline[] },
): void {
  if (ent.kind === 'arc') {
    const s = posMap.get(ent.startPointId);
    const e = posMap.get(ent.endPointId);
    const m = posMap.get(ent.midPointId);
    if (!s || !e || !m) return;
    const geom = computeThreePointArc(s, e, m);
    if (geom.isCollinear) return;
    out.appliedArcs.push({
      id: ent.id,
      startPx: toScreen(s),
      endPx: toScreen(e),
      radiusPx: geom.radiusMm * pxPerMm,
      sweepDeg: geom.sweepDeg,
      ccw: geom.ccw,
      construction: ent.construction,
      ...style,
    });
  } else if (ent.kind === 'spline') {
    const rawPts = ent.controlPointIds
      .map((id) => posMap.get(id))
      .filter((pt): pt is Vec2Mm => pt !== undefined);
    const pointsPx = sampleSplinePoints(rawPts, {
      mode: ent.curveMode ?? 'through',
      segmentsPerSpan: 12,
    }).map(toScreen);
    if (pointsPx.length < 2) return;
    out.appliedSplines.push({ id: ent.id, pointsPx, construction: ent.construction, ...style });
  }
}

function appendEntityRenderable(
  sketch: SketchNode,
  ent: SketchNode['entities'][string],
  posMap: ReadonlyMap<string, Vec2Mm>,
  idleDrag: IdleNodeSnapshot['dragState'],
  highlightedIds: ReadonlySet<NodeId>,
  blockedEntityIds: ReadonlySet<NodeId>,
  referenceBroken: boolean,
  tintByLayer: boolean,
  pxPerMm: number,
  toScreen: (pt: Vec2Mm) => Point2D,
  out: {
    appliedLines: RenderLine[];
    appliedCircles: RenderCircle[];
    appliedArcs: RenderArc[];
    appliedSplines: RenderSpline[];
  },
): void {
  const highlighted = highlightedIds.has(ent.id);
  const blocked = blockedEntityIds.has(ent.id);
  const refProps = ent.reference
    ? { reference: true as const, referenceBroken: referenceBroken || isStaleProjection(ent) }
    : undefined;
  const layerColor =
    tintByLayer && !ent.reference && !ent.construction
      ? resolveEntityLayer(sketch, ent).color
      : undefined;
  const style: EntityStyle = { ...refProps, highlighted, blocked, layerColor };
  if (ent.kind === 'line') {
    const a = posMap.get(ent.startPointId);
    const b = posMap.get(ent.endPointId);
    if (!a || !b) return;
    const isDragged =
      idleDrag !== null &&
      (ent.startPointId === idleDrag.pointId || ent.endPointId === idleDrag.pointId);
    out.appliedLines.push({
      id: ent.id,
      startPx: toScreen(a),
      endPx: toScreen(b),
      construction: ent.construction,
      ...style,
      dashed: isDragged,
    });
  } else if (ent.kind === 'circle') {
    const c = posMap.get(ent.centerPointId);
    if (!c) return;
    const diameterMm = idleDrag?.solvedCircleDiameters?.[ent.id] ?? ent.diameterMm;
    out.appliedCircles.push({
      id: ent.id,
      centerPx: toScreen(c),
      radiusPx: (diameterMm / 2) * pxPerMm,
      construction: ent.construction,
      ...style,
    });
  } else {
    appendArcOrSpline(ent, posMap, style, pxPerMm, toScreen, out);
  }
}

function collectAppliedPoints(
  sketch: SketchNode,
  idleNode: IdleNodeSnapshot,
  openEnds: ReadonlySet<NodeId>,
  highlightedIds: ReadonlySet<NodeId>,
  blockedEntityIds: ReadonlySet<NodeId>,
  blockedPointId: NodeId | null,
  referenceBroken: boolean,
  projector: OverlayProjector,
) {
  const posMap = new Map<string, Vec2Mm>();
  const appliedPoints: RenderPoint[] = [];
  const openEndBadges: OpenEndBadgeOverlay[] = [];
  for (const ent of Object.values(sketch.entities)) {
    if (ent.kind !== 'point') continue;
    const posMm = getEffectivePointPosition(ent.id, ent.xMm, ent.yMm, idleNode.dragState);
    posMap.set(ent.id, posMm);
    const posPx = projector.toScreen(posMm);
    const isOpen = !ent.reference && openEnds.has(ent.id) && idleNode.dragState?.pointId !== ent.id;
    appliedPoints.push({
      id: ent.id,
      posPx,
      selected: idleNode.selectedPointId === ent.id || highlightedIds.has(ent.id),
      hovered: idleNode.hoveredPointId === ent.id,
      openEnd: isOpen,
      construction: ent.construction,
      ...(ent.reference
        ? { reference: true as const, referenceBroken: referenceBroken || isStaleProjection(ent) }
        : undefined),
      highlighted: highlightedIds.has(ent.id),
      blocked: blockedPointId === ent.id || blockedEntityIds.has(ent.id),
    });
    if (isOpen) {
      const badgePosPx = projector.projectAnchor(posMm);
      if (badgePosPx) openEndBadges.push({ id: ent.id, posPx: badgePosPx });
    }
  }
  return { posMap, appliedPoints, openEndBadges };
}

export function buildAppliedGeometry(
  sketch: SketchNode | null,
  analysis: SketchTopologyAnalysis | null,
  idleNode: IdleNodeSnapshot,
  camera: CameraState,
  viewport: ViewportRect,
  highlightedIds: ReadonlySet<NodeId> = new Set(),
  planeFrame?: PlaneFrame,
  blockedEntityIds: ReadonlySet<NodeId> = new Set(),
  blockedPointId: NodeId | null = null,
  referenceBroken = false,
  tintByLayer = false,
) {
  const projector = createOverlayProjector({ camera, viewport, planeFrame });
  const pxPerMm = DEFAULT_BASE_PX_PER_MM * camera.zoom;
  const openEnds = new Set(analysis?.openEndPointIds ?? []);
  const appliedLines: RenderLine[] = [];
  const appliedCircles: RenderCircle[] = [];
  const appliedArcs: RenderArc[] = [];
  const appliedSplines: RenderSpline[] = [];
  if (!sketch) {
    return {
      appliedLines,
      appliedCircles,
      appliedArcs,
      appliedSplines,
      appliedPoints: [] as RenderPoint[],
      openEndBadges: [] as OpenEndBadgeOverlay[],
    };
  }
  const { posMap, appliedPoints, openEndBadges } = collectAppliedPoints(
    sketch,
    idleNode,
    openEnds,
    highlightedIds,
    blockedEntityIds,
    blockedPointId,
    referenceBroken,
    projector,
  );
  for (const ent of Object.values(sketch.entities)) {
    appendEntityRenderable(
      sketch,
      ent,
      posMap,
      idleNode.dragState,
      highlightedIds,
      blockedEntityIds,
      referenceBroken,
      tintByLayer,
      pxPerMm,
      projector.toScreen,
      { appliedLines, appliedCircles, appliedArcs, appliedSplines },
    );
  }
  return {
    appliedLines,
    appliedCircles,
    appliedArcs,
    appliedSplines,
    appliedPoints,
    openEndBadges,
  };
}

function buildProfileAndPathTags(
  sketch: SketchNode | null,
  analysis: SketchTopologyAnalysis | null,
  projector: OverlayProjector,
): ProfileTagOverlay[] {
  if (!sketch) {
    return [];
  }
  const tags: ProfileTagOverlay[] = [];
  for (const p of analysis?.profiles ?? []) {
    const posPx = projector.projectAnchor(p.centroidMm);
    if (!posPx) {
      continue;
    }
    tags.push({
      id: p.id,
      label: p.label,
      posPx: p.kind === 'circle' ? { x: posPx.x, y: posPx.y - 26 } : posPx,
      closed: true,
    });
  }
  let arcIdx = 0;
  for (const op of analysis?.openPaths ?? []) {
    if (op.kind !== 'arc') {
      continue;
    }
    arcIdx += 1;
    const arcEnt = sketch.entities[op.entityIds[0] ?? ''];
    const midPt = arcEnt?.kind === 'arc' ? sketch.entities[arcEnt.midPointId] : undefined;
    if (midPt?.kind === 'point') {
      const p = projector.projectAnchor({ x: midPt.xMm, y: midPt.yMm });
      if (p) {
        tags.push({
          id: op.id,
          label: `Arc ${String(arcIdx)} · open path`,
          posPx: { x: p.x, y: p.y + 38 },
          closed: false,
        });
      }
    }
  }
  return tags;
}

function resolveDimParamKey(
  toolId: string | null,
  label: string,
  index: number,
  total: number,
): string | null {
  if (toolId === 'sketch.node') {
    return label === 'X' ? 'x' : label === 'Y' ? 'y' : null;
  }
  if (toolId === 'sketch.rect') {
    return label === 'W' ? 'width' : label === 'H' ? 'height' : null;
  }
  if (toolId === 'sketch.circle') {
    return label === 'Ø' ? 'diameter' : null;
  }
  if (toolId === 'sketch.arc') {
    return label === 'R' ? 'radius' : label === '∠' ? 'sweep' : null;
  }
  if (toolId === 'sketch.line' && label === 'L' && index === total - 1) {
    return 'length';
  }
  return null;
}

function getLiveFieldOffsetPx(toolId: string | null, label: string): Point2D {
  if (toolId === DIMENSION_TOOL_ID) {
    return { x: 0, y: 0 };
  }
  if (toolId === 'sketch.node') {
    return label === 'X' ? { x: 0, y: 24 } : { x: -46, y: 0 };
  }
  if (toolId === 'sketch.rect') {
    return label === 'W' ? { x: 0, y: 24 } : { x: 42, y: 0 };
  }
  if (toolId === 'sketch.circle') {
    return { x: 38, y: -16 };
  }
  if (toolId === 'sketch.arc') {
    if (label === 'R') {
      return { x: -44, y: -28 };
    }
    if (label === '∠') {
      return { x: 44, y: -28 };
    }
    return { x: 0, y: -28 };
  }
  return label === '∠' ? { x: 0, y: 26 } : { x: 0, y: -24 };
}

const LINE_FIELD_HALF_W_PX = 46;
const LINE_FIELD_HALF_H_PX = { L: 24, '∠': 26 } as const;

/** Screen offset for a Line tool field: along the segment's normal, L above/left, angle opposite. */
export function lineFieldOffsetPx(
  toolSnapshot: ToolManagerSnapshot,
  projector: OverlayProjector,
  dimIndex: number,
  dimCount: number,
  label: 'L' | '∠',
): Point2D {
  const fallback = label === '∠' ? { x: 0, y: 26 } : { x: 0, y: -24 };
  const segments = toolSnapshot.preview?.segments ?? [];
  // Line previews push one dimension per segment, in the same order.
  const seg = segments[segments.length - dimCount + dimIndex];
  if (!seg) return fallback;
  const a = projector.projectAnchor(seg.startMm);
  const b = projector.projectAnchor(seg.endMm);
  if (!a || !b) return fallback;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return fallback;
  // Unit normal pointing up (screen -y), or left when the segment is exactly vertical.
  let nx = -dy / len;
  let ny = dx / len;
  if (ny > 1e-9 || (Math.abs(ny) <= 1e-9 && nx > 0)) {
    nx = -nx;
    ny = -ny;
  }
  const dist = Math.abs(nx) * LINE_FIELD_HALF_W_PX + Math.abs(ny) * LINE_FIELD_HALF_H_PX[label];
  const sign = label === 'L' ? 1 : -1;
  return { x: sign * nx * dist + 0, y: sign * ny * dist + 0 };
}

function buildLiveFields(
  toolSnapshot: ToolManagerSnapshot,
  projector: OverlayProjector,
): LiveCanvasFieldOverlay[] {
  const dims = toolSnapshot.preview?.dimensions ?? [];
  const liveFields: LiveCanvasFieldOverlay[] = [];
  dims.forEach((dim, index) => {
    const paramKey =
      dim.paramKey ?? resolveDimParamKey(toolSnapshot.activeToolId, dim.label, index, dims.length);
    if (!paramKey) {
      return;
    }
    const basePx = projector.projectAnchor(dim.positionMm);
    if (!basePx) {
      return;
    }
    const offset =
      toolSnapshot.activeToolId === 'sketch.line'
        ? lineFieldOffsetPx(toolSnapshot, projector, index, dims.length, 'L')
        : getLiveFieldOffsetPx(toolSnapshot.activeToolId, dim.label);
    liveFields.push({
      id: `live-${paramKey}-${String(index)}`,
      paramKey,
      label: dim.label,
      valueText: dim.value,
      unit: dim.unit,
      locked: dim.locked,
      posPx: { x: basePx.x + offset.x, y: basePx.y + offset.y },
      style: dim.style ? mapPreviewStyleToUi(dim.style) : undefined,
    });
  });

  if (
    toolSnapshot.activeToolId === 'sketch.line' &&
    typeof toolSnapshot.paramValues.angle?.value === 'number' &&
    dims.length > 0
  ) {
    const lastDim = dims[dims.length - 1];
    const basePx = lastDim ? projector.projectAnchor(lastDim.positionMm) : null;
    if (basePx) {
      const offset = lineFieldOffsetPx(toolSnapshot, projector, dims.length - 1, dims.length, '∠');
      liveFields.push({
        id: 'live-angle',
        paramKey: 'angle',
        label: '∠',
        valueText: formatNumericValue(toolSnapshot.paramValues.angle.value),
        unit: '°',
        locked: toolSnapshot.paramValues.angle.locked,
        posPx: { x: basePx.x + offset.x, y: basePx.y + offset.y },
      });
    }
  }
  return liveFields;
}

export function buildOverlayItems(deps: {
  readonly sketch: SketchNode | null;
  readonly analysis: SketchTopologyAnalysis | null;
  readonly toolSnapshot: ToolManagerSnapshot;
  readonly idleNode: IdleNodeSnapshot;
  readonly activeSnap: SnapResult | null;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly planeFrame?: PlaneFrame | undefined;
}) {
  if (!deps.sketch) {
    return {
      profileTags: [],
      liveFields: [],
      selectedNodePosPx: null,
    };
  }
  const projector = createOverlayProjector({
    camera: deps.camera,
    viewport: deps.viewport,
    planeFrame: deps.planeFrame,
  });

  const selectedPt =
    deps.idleNode.selectedPointId && !deps.idleNode.dragState
      ? deps.sketch.entities[deps.idleNode.selectedPointId]
      : undefined;
  const selectedNodePosPx =
    selectedPt?.kind === 'point'
      ? projector.projectAnchor({ x: selectedPt.xMm, y: selectedPt.yMm })
      : null;

  return {
    profileTags: buildProfileAndPathTags(deps.sketch, deps.analysis, projector),
    liveFields: buildLiveFields(deps.toolSnapshot, projector),
    selectedNodePosPx,
  };
}

export function getActiveSketchFromDoc(doc: ProjectDocument): SketchNode | null {
  if (doc.activeSketchId === null) {
    return null;
  }
  const node = doc.nodes[doc.activeSketchId];
  return node?.kind === 'sketch' ? node : null;
}
