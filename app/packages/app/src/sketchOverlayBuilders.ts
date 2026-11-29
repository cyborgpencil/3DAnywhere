import type {
  CameraState,
  Point2D,
  ProjectDocument,
  SketchNode,
  SnapResult,
  ToolManagerSnapshot,
  Vec2Mm,
} from '@3da/core';
import { computeThreePointArc, type SketchTopologyAnalysis } from '@3da/sketch';
import {
  DEFAULT_BASE_PX_PER_MM,
  formatNumericValue,
  sketchToScreen,
  type LiveCanvasFieldOverlay,
  type OpenEndBadgeOverlay,
  type ProfileTagOverlay,
  type RenderArc,
  type RenderCircle,
  type RenderLine,
  type RenderPoint,
  type StaticDimensionOverlay,
  type ViewportRect,
} from '@3da/ui';
import type { IdleNodeSnapshot } from '../../features/close-gap/src/index';

function getEffectivePointPosition(
  pointId: string,
  xMm: number,
  yMm: number,
  idleDrag: IdleNodeSnapshot['dragState'],
): Vec2Mm {
  return idleDrag && idleDrag.pointId === pointId ? idleDrag.currentMm : { x: xMm, y: yMm };
}

function appendEntityRenderable(
  ent: SketchNode['entities'][string],
  posMap: ReadonlyMap<string, Vec2Mm>,
  idleDrag: IdleNodeSnapshot['dragState'],
  closedCircleIds: ReadonlySet<string>,
  pxPerMm: number,
  toScreen: (pt: Vec2Mm) => Point2D,
  out: {
    appliedLines: RenderLine[];
    appliedCircles: RenderCircle[];
    appliedArcs: RenderArc[];
  },
): void {
  if (ent.kind === 'line') {
    const a = posMap.get(ent.startPointId);
    const b = posMap.get(ent.endPointId);
    if (!a || !b) {
      return;
    }
    const isDragged =
      idleDrag !== null &&
      (ent.startPointId === idleDrag.pointId || ent.endPointId === idleDrag.pointId);
    out.appliedLines.push({
      id: ent.id,
      startPx: toScreen(a),
      endPx: toScreen(b),
      construction: ent.construction,
      dashed: isDragged,
    });
  } else if (ent.kind === 'circle') {
    const c = posMap.get(ent.centerPointId);
    if (c) {
      out.appliedCircles.push({
        id: ent.id,
        centerPx: toScreen(c),
        radiusPx: (ent.diameterMm / 2) * pxPerMm,
        construction: ent.construction,
        fillClosed: closedCircleIds.has(ent.id),
      });
    }
  } else if (ent.kind === 'arc') {
    const s = posMap.get(ent.startPointId);
    const e = posMap.get(ent.endPointId);
    const m = posMap.get(ent.midPointId);
    if (s && e && m) {
      const geom = computeThreePointArc(s, e, m);
      if (!geom.isCollinear) {
        out.appliedArcs.push({
          id: ent.id,
          startPx: toScreen(s),
          endPx: toScreen(e),
          radiusPx: geom.radiusMm * pxPerMm,
          sweepDeg: geom.sweepDeg,
          ccw: geom.ccw,
          construction: ent.construction,
        });
      }
    }
  }
}

export function buildAppliedGeometry(
  sketch: SketchNode | null,
  analysis: SketchTopologyAnalysis | null,
  idleNode: IdleNodeSnapshot,
  camera: CameraState,
  viewport: ViewportRect,
) {
  const toScreen = (pt: Vec2Mm): Point2D =>
    sketchToScreen(pt, camera, viewport, DEFAULT_BASE_PX_PER_MM);
  const pxPerMm = DEFAULT_BASE_PX_PER_MM * camera.zoom;
  const openEnds = new Set(analysis?.openEndPointIds ?? []);
  const closedCircleIds = new Set(
    (analysis?.profiles ?? []).filter((p) => p.kind === 'circle').flatMap((p) => p.entityIds),
  );
  const appliedLines: RenderLine[] = [];
  const appliedCircles: RenderCircle[] = [];
  const appliedArcs: RenderArc[] = [];
  const appliedPoints: RenderPoint[] = [];
  const openEndBadges: OpenEndBadgeOverlay[] = [];

  if (!sketch) {
    return { appliedLines, appliedCircles, appliedArcs, appliedPoints, openEndBadges };
  }

  const posMap = new Map<string, Vec2Mm>();
  for (const ent of Object.values(sketch.entities)) {
    if (ent.kind !== 'point') {
      continue;
    }
    const posMm = getEffectivePointPosition(ent.id, ent.xMm, ent.yMm, idleNode.dragState);
    posMap.set(ent.id, posMm);
    const posPx = toScreen(posMm);
    const isOpen = openEnds.has(ent.id) && idleNode.dragState?.pointId !== ent.id;
    appliedPoints.push({
      id: ent.id,
      posPx,
      selected: idleNode.selectedPointId === ent.id,
      hovered: idleNode.hoveredPointId === ent.id,
      openEnd: isOpen,
      construction: ent.construction,
    });
    if (isOpen) {
      openEndBadges.push({ id: ent.id, posPx });
    }
  }

  for (const ent of Object.values(sketch.entities)) {
    appendEntityRenderable(ent, posMap, idleNode.dragState, closedCircleIds, pxPerMm, toScreen, {
      appliedLines,
      appliedCircles,
      appliedArcs,
    });
  }

  return { appliedLines, appliedCircles, appliedArcs, appliedPoints, openEndBadges };
}

function buildProfileAndPathTags(
  sketch: SketchNode | null,
  analysis: SketchTopologyAnalysis | null,
  toScreen: (pt: Vec2Mm) => Point2D,
): ProfileTagOverlay[] {
  const tags: ProfileTagOverlay[] = (analysis?.profiles ?? []).map((p) => {
    const posPx = toScreen(p.centroidMm);
    return {
      id: p.id,
      label: p.label,
      posPx: p.kind === 'circle' ? { x: posPx.x, y: posPx.y - 26 } : posPx,
      closed: true,
    };
  });
  if (!sketch) {
    return tags;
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
      const p = toScreen({ x: midPt.xMm, y: midPt.yMm });
      tags.push({
        id: op.id,
        label: `Arc ${String(arcIdx)} · open path`,
        posPx: { x: p.x, y: p.y + 38 },
        closed: false,
      });
    }
  }
  return tags;
}

function buildStaticDimensionOverlays(
  sketch: SketchNode | null,
  toScreen: (pt: Vec2Mm) => Point2D,
): StaticDimensionOverlay[] {
  if (!sketch) {
    return [];
  }
  const result: StaticDimensionOverlay[] = [];
  for (const dim of Object.values(sketch.dimensions)) {
    const ent = dim.entityIds[0] ? sketch.entities[dim.entityIds[0]] : undefined;
    let anchorMm: Vec2Mm = { x: 0, y: 0 };
    if (ent?.kind === 'point') {
      anchorMm = { x: ent.xMm, y: ent.yMm };
    } else if (ent?.kind === 'line') {
      const a = sketch.entities[ent.startPointId];
      const b = sketch.entities[ent.endPointId];
      if (a?.kind === 'point' && b?.kind === 'point') {
        anchorMm = { x: (a.xMm + b.xMm) / 2, y: (a.yMm + b.yMm) / 2 };
      }
    } else if (ent?.kind === 'circle') {
      const c = sketch.entities[ent.centerPointId];
      if (c?.kind === 'point') {
        anchorMm = { x: c.xMm, y: c.yMm - ent.diameterMm / 2 - 5 };
      }
    } else if (ent?.kind === 'arc') {
      const m = sketch.entities[ent.midPointId];
      if (m?.kind === 'point') {
        anchorMm = { x: m.xMm, y: m.yMm + 4 };
      }
    }
    const prefix = dim.kind === 'diameter' ? 'Ø ' : dim.kind === 'radius' ? 'R ' : '';
    result.push({
      id: dim.id,
      text: `${prefix}${formatNumericValue(dim.value)}`,
      posPx: toScreen(anchorMm),
      locked: dim.locked,
      reference: dim.reference,
    });
  }
  return result;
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

function buildLiveFields(
  toolSnapshot: ToolManagerSnapshot,
  toScreen: (pt: Vec2Mm) => Point2D,
): LiveCanvasFieldOverlay[] {
  const dims = toolSnapshot.preview?.dimensions ?? [];
  const liveFields: LiveCanvasFieldOverlay[] = [];
  dims.forEach((dim, index) => {
    const paramKey = resolveDimParamKey(toolSnapshot.activeToolId, dim.label, index, dims.length);
    if (!paramKey) {
      return;
    }
    const basePx = toScreen(dim.positionMm);
    const offset = getLiveFieldOffsetPx(toolSnapshot.activeToolId, dim.label);
    liveFields.push({
      id: `live-${paramKey}-${String(index)}`,
      paramKey,
      label: dim.label,
      valueText: dim.value,
      unit: dim.unit,
      locked: dim.locked,
      posPx: { x: basePx.x + offset.x, y: basePx.y + offset.y },
    });
  });

  if (
    toolSnapshot.activeToolId === 'sketch.line' &&
    typeof toolSnapshot.paramValues.angle?.value === 'number' &&
    dims.length > 0
  ) {
    const lastDim = dims[dims.length - 1];
    if (lastDim) {
      const basePx = toScreen(lastDim.positionMm);
      liveFields.push({
        id: 'live-angle',
        paramKey: 'angle',
        label: '∠',
        valueText: formatNumericValue(toolSnapshot.paramValues.angle.value),
        unit: '°',
        locked: toolSnapshot.paramValues.angle.locked,
        posPx: { x: basePx.x, y: basePx.y + 26 },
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
}) {
  const toScreen = (pt: Vec2Mm): Point2D =>
    sketchToScreen(pt, deps.camera, deps.viewport, DEFAULT_BASE_PX_PER_MM);

  const selectedPt =
    deps.idleNode.selectedPointId && !deps.idleNode.dragState && deps.sketch
      ? deps.sketch.entities[deps.idleNode.selectedPointId]
      : undefined;
  const selectedNodePosPx =
    selectedPt?.kind === 'point' ? toScreen({ x: selectedPt.xMm, y: selectedPt.yMm }) : null;
  const snapBadge =
    deps.activeSnap && deps.activeSnap.kind !== 'none' && deps.activeSnap.label
      ? { text: deps.activeSnap.label, posPx: toScreen(deps.activeSnap.positionMm) }
      : null;

  return {
    profileTags: buildProfileAndPathTags(deps.sketch, deps.analysis, toScreen),
    staticDimensions: buildStaticDimensionOverlays(deps.sketch, toScreen),
    liveFields: buildLiveFields(deps.toolSnapshot, toScreen),
    selectedNodePosPx,
    snapBadge,
  };
}

export function getActiveSketchFromDoc(doc: ProjectDocument): SketchNode | null {
  if (doc.activeSketchId === null) {
    return null;
  }
  const node = doc.nodes[doc.activeSketchId];
  return node?.kind === 'sketch' ? node : null;
}
