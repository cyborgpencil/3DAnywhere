import {
  is3DSketch,
  isZeroVec3Deg,
  rotateVec3EulerDeg,
  type NodeId,
  type ProjectDocument,
  type SketchEntity,
  type SketchNode,
  type Vec2Mm,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import {
  applySolveResultToSketch,
  computeThreePointArc,
  getSketchPoint3D,
  sampleArc3DPoints,
  sampleEllipsePoints,
  sampleSpline3DPoints,
  sampleSplinePoints,
} from '@3da/sketch';
import type {
  RenderPlaneFrame,
  WorldLineSeg,
  WorldPlanePreview,
  WorldPointMark,
  WorldPolyline,
} from '@3da/render';
import type { IdleNodeSnapshot } from '../../features/close-gap/src/index';
import { sketchToWorld, type PlaneFrame } from '../../features/view-cube/src/index';
import { buildIdleDragPreviewSketch, getActiveSketchFromDoc } from './sketchOverlayBuilders';
import { getActivePlaneFrame, resolvePlaneNodeFrame } from './sketchProjection';

const CIRCLE_SEGS = 64;

function pointMap(sketch: SketchNode): Map<string, Vec2Mm> {
  const map = new Map<string, Vec2Mm>();
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind === 'point') {
      map.set(entity.id, { x: entity.xMm, y: entity.yMm });
    }
  }
  return map;
}

function sampleCircle(center: Vec2Mm, radius: number, frame: PlaneFrame): Vec3[] {
  const pts: Vec3[] = [];
  for (let i = 0; i < CIRCLE_SEGS; i += 1) {
    const a = (Math.PI * 2 * i) / CIRCLE_SEGS;
    pts.push(
      sketchToWorld(
        { x: center.x + Math.cos(a) * radius, y: center.y + Math.sin(a) * radius },
        frame,
      ),
    );
  }
  return pts;
}

function sampleArc(start: Vec2Mm, end: Vec2Mm, mid: Vec2Mm, frame: PlaneFrame): Vec3[] {
  const geom = computeThreePointArc(start, end, mid);
  if (geom.isCollinear || geom.radiusMm <= 0) {
    return [sketchToWorld(start, frame), sketchToWorld(end, frame)];
  }
  const startRad = (geom.startAngleDeg * Math.PI) / 180;
  const sweepRad = ((geom.ccw ? geom.sweepDeg : -geom.sweepDeg) * Math.PI) / 180;
  const steps = Math.max(8, Math.ceil((Math.abs(geom.sweepDeg) / 360) * CIRCLE_SEGS));
  const pts: Vec3[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const a = startRad + (sweepRad * i) / steps;
    pts.push(
      sketchToWorld(
        {
          x: geom.centerMm.x + Math.cos(a) * geom.radiusMm,
          y: geom.centerMm.y + Math.sin(a) * geom.radiusMm,
        },
        frame,
      ),
    );
  }
  return pts;
}

export type WorldSketchModel = {
  readonly frame: PlaneFrame;
  readonly renderFrame: RenderPlaneFrame;
  readonly lines: readonly WorldLineSeg[];
  readonly polylines: readonly WorldPolyline[];
  readonly points: readonly WorldPointMark[];
  readonly sketchPointsMm: readonly Vec2Mm[];
};

function toRenderFrame(frame: PlaneFrame): RenderPlaneFrame {
  return { origin: frame.origin, normal: frame.normal, xAxis: frame.xAxis, yAxis: frame.yAxis };
}

type SketchLinework = Omit<WorldSketchModel, 'frame' | 'renderFrame'>;

/** Sketch selection and hover as drawn in the 3D view (the face-on canvas draws its own). */
export type WorldSketchHighlight = {
  readonly selectedIds: readonly string[];
  readonly hoveredId: string | null;
};

const SELECTED_COLOR = 0x2ec4c6;
const HOVER_COLOR = 0xffffff;
const Z_DROP_COLOR = 0x5c6878;

function entityPointIds(entity: SketchEntity): readonly string[] {
  switch (entity.kind) {
    case 'line':
      return [entity.startPointId, entity.endPointId];
    case 'arc':
      return [entity.startPointId, entity.endPointId, entity.midPointId];
    case 'circle':
    case 'ellipse':
      return [entity.centerPointId];
    case 'spline':
      return entity.controlPointIds;
    default:
      return [];
  }
}

function highlightColor(
  id: string,
  highlight: WorldSketchHighlight | undefined,
): number | undefined {
  if (!highlight) return undefined;
  if (highlight.selectedIds.includes(id)) return SELECTED_COLOR;
  return highlight.hoveredId === id ? HOVER_COLOR : undefined;
}

function selectedPointIds(
  sketch: SketchNode,
  highlight: WorldSketchHighlight | undefined,
): Set<string> {
  const out = new Set<string>();
  if (!highlight) return out;
  for (const id of highlight.selectedIds) {
    out.add(id);
    const entity = sketch.entities[id];
    if (entity) for (const pid of entityPointIds(entity)) out.add(pid);
  }
  return out;
}

/** World-space outline of a curved entity (circle, arc, spline, ellipse); null for others. */
function curveOutline(
  entity: SketchEntity,
  pts: ReadonlyMap<string, Vec2Mm>,
  frame: PlaneFrame,
): { readonly points: Vec3[]; readonly closed: boolean } | null {
  if (entity.kind === 'circle') {
    const c = pts.get(entity.centerPointId);
    return c ? { points: sampleCircle(c, entity.diameterMm / 2, frame), closed: true } : null;
  }
  if (entity.kind === 'arc') {
    const a = pts.get(entity.startPointId);
    const b = pts.get(entity.endPointId);
    const m = pts.get(entity.midPointId);
    return a && b && m ? { points: sampleArc(a, b, m, frame), closed: false } : null;
  }
  if (entity.kind === 'spline') {
    const raw: Vec2Mm[] = [];
    for (const id of entity.controlPointIds) {
      const p = pts.get(id);
      if (p) raw.push(p);
    }
    const sampled = sampleSplinePoints(raw, {
      mode: entity.curveMode ?? 'through',
      segmentsPerSpan: 10,
    });
    return sampled.length >= 2
      ? { points: sampled.map((pt) => sketchToWorld(pt, frame)), closed: false }
      : null;
  }
  if (entity.kind === 'ellipse') {
    const c = pts.get(entity.centerPointId);
    if (!c) return null;
    const sampled = sampleEllipsePoints(
      c,
      entity.majorRadiusMm,
      entity.minorRadiusMm,
      entity.angleDeg,
      64,
    );
    return sampled.length >= 2
      ? { points: sampled.map((pt) => sketchToWorld(pt, frame)), closed: true }
      : null;
  }
  return null;
}

function point3DById(sketch: SketchNode, id: string): Vec3Mm | null {
  const ent = sketch.entities[id];
  return ent?.kind === 'point' ? getSketchPoint3D(ent) : null;
}

function buildDirect3DSketchLinework(
  sketch: SketchNode,
  highlight?: WorldSketchHighlight,
  includeDropLines = false,
): SketchLinework {
  const lines: WorldLineSeg[] = [];
  const polylines: WorldPolyline[] = [];
  const points: WorldPointMark[] = [];
  const sketchPointsMm: Vec2Mm[] = [];
  const litPoints = selectedPointIds(sketch, highlight);
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind !== 'point') continue;
    const p = getSketchPoint3D(entity);
    sketchPointsMm.push({ x: p.x, y: p.y });
    points.push(
      litPoints.has(entity.id)
        ? { position: p, selected: true, color: SELECTED_COLOR }
        : { position: p },
    );
    if (includeDropLines && Math.abs(p.z) > 0.05) {
      lines.push({ start: p, end: { x: p.x, y: p.y, z: 0 }, color: Z_DROP_COLOR });
    }
  }
  for (const entity of Object.values(sketch.entities)) {
    const color = highlightColor(entity.id, highlight);
    const tint = color !== undefined ? { color } : {};
    if (entity.kind === 'line') {
      const a = point3DById(sketch, entity.startPointId);
      const b = point3DById(sketch, entity.endPointId);
      if (a && b) lines.push({ start: a, end: b, ...tint });
    } else if (entity.kind === 'arc') {
      const a = point3DById(sketch, entity.startPointId);
      const b = point3DById(sketch, entity.endPointId);
      const m = point3DById(sketch, entity.midPointId);
      if (a && b && m)
        polylines.push({ points: sampleArc3DPoints(a, m, b, 24), closed: false, ...tint });
    } else if (entity.kind === 'spline') {
      const pts = entity.controlPointIds
        .map((id) => point3DById(sketch, id))
        .filter((p): p is Vec3Mm => p !== null);
      if (pts.length >= 2) {
        polylines.push({
          points: sampleSpline3DPoints(pts, { mode: entity.curveMode ?? 'through' }),
          closed: false,
          ...tint,
        });
      }
    }
  }
  return { lines, polylines, points, sketchPointsMm };
}

/** Converts one sketch's entities into world-space linework on the given plane frame. */
function buildSketchLinework(
  sketch: SketchNode,
  frame: PlaneFrame,
  highlight?: WorldSketchHighlight,
  includeDropLines = false,
): SketchLinework {
  if (is3DSketch(sketch)) {
    return buildDirect3DSketchLinework(sketch, highlight, includeDropLines);
  }
  const lines: WorldLineSeg[] = [];
  const polylines: WorldPolyline[] = [];
  const points: WorldPointMark[] = [];
  const sketchPointsMm: Vec2Mm[] = [];
  const pts = pointMap(sketch);
  const litPoints = selectedPointIds(sketch, highlight);
  for (const [pid, p] of pts) {
    sketchPointsMm.push(p);
    points.push(
      litPoints.has(pid)
        ? { position: sketchToWorld(p, frame), selected: true, color: SELECTED_COLOR }
        : { position: sketchToWorld(p, frame) },
    );
  }
  for (const entity of Object.values(sketch.entities)) {
    const color = highlightColor(entity.id, highlight);
    const tint = color !== undefined ? { color } : {};
    if (entity.kind === 'line') {
      const a = pts.get(entity.startPointId);
      const b = pts.get(entity.endPointId);
      if (a && b)
        lines.push({ start: sketchToWorld(a, frame), end: sketchToWorld(b, frame), ...tint });
      continue;
    }
    const outline = curveOutline(entity, pts, frame);
    if (outline) polylines.push({ ...outline, ...tint });
  }
  return { lines, polylines, points, sketchPointsMm };
}

/**
 * True when an active sketch is shown (its own flag and any present ancestor containers are visible).
 * Orphaned parentIds in isolated unit fixtures stay visible unless a present ancestor is hidden.
 */
export function isActiveSketchShown(doc: ProjectDocument, sketch: SketchNode): boolean {
  if (!sketch.visible) return false;
  const seen = new Set<NodeId>([sketch.id]);
  let parentId = sketch.parentId;
  while (parentId !== null && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = doc.nodes[parentId];
    if (!parent) return true;
    if (!parent.visible) return false;
    parentId = parent.parentId;
  }
  return true;
}

/** Converts the active sketch (and optional idle drag or trial entity move preview) into world-space linework. */
export function buildWorldSketchModel(
  doc: ProjectDocument,
  idleDrag?: IdleNodeSnapshot['dragState'],
  entityPreview?: {
    readonly sketchId: NodeId;
    readonly positions: Readonly<Record<NodeId, Vec2Mm>>;
  } | null,
  highlight?: WorldSketchHighlight,
): WorldSketchModel {
  const frame = getActivePlaneFrame(doc);
  const rawActive = getActiveSketchFromDoc(doc);
  const active = rawActive && isActiveSketchShown(doc, rawActive) ? rawActive : null;
  const trial =
    active && entityPreview && entityPreview.sketchId === active.id
      ? applySolveResultToSketch(active, { ok: true, positions: entityPreview.positions })
      : active;
  const sketch = buildIdleDragPreviewSketch(trial, idleDrag ?? null);
  const work: SketchLinework = sketch
    ? buildSketchLinework(sketch, frame, highlight, true)
    : { lines: [], polylines: [], points: [], sketchPointsMm: [] };
  return { frame, renderFrame: toRenderFrame(frame), ...work };
}

/** Which ghost sketch the pointer is over and which ones the user picked (session only). */
export type GhostSketchEmphasis = {
  readonly hover: string | null;
  readonly picked: ReadonlySet<string>;
  readonly orangeSelected?: ReadonlySet<string> | undefined;
  readonly ghostHidden?: ReadonlySet<string> | undefined;
};

/**
 * Faint ghost linework of other sketches (Part mode, eye turned on): their lines, circles, arcs
 * and splines on their own planes, no node dots. Hover and picking name them through `sketchId`; `emphasis` draws the hovered or picked ones brighter.
 */
export function buildGhostSketchLinework(
  doc: ProjectDocument,
  sketchIds: readonly string[],
  emphasis?: GhostSketchEmphasis,
): { readonly lines: readonly WorldLineSeg[]; readonly polylines: readonly WorldPolyline[] } {
  const lines: WorldLineSeg[] = [];
  const polylines: WorldPolyline[] = [];
  for (const id of sketchIds) {
    const sketch = doc.nodes[id];
    if (sketch?.kind !== 'sketch') continue;
    const work = buildSketchLinework(sketch, resolvePlaneNodeFrame(doc, sketch.planeId));
    const tag = {
      ghost: true,
      sketchId: id,
      emphasis: emphasis?.ghostHidden?.has(id)
        ? 'ghost-hidden-orange'
        : emphasis?.orangeSelected?.has(id)
          ? 'selected-orange'
          : emphasis?.picked.has(id)
            ? 'selected'
            : emphasis?.hover === id
              ? 'hover'
              : undefined,
    } as const;
    for (const line of work.lines) lines.push({ ...line, ...tag });
    for (const poly of work.polylines) polylines.push({ ...poly, ...tag });
  }
  return { lines, polylines };
}

function transformFrame(frame: PlaneFrame, delta: Vec3Mm, rotationDeg?: Vec3): PlaneFrame {
  const origin = {
    x: frame.origin.x + delta.x,
    y: frame.origin.y + delta.y,
    z: frame.origin.z + delta.z,
  };
  if (isZeroVec3Deg(rotationDeg) || !rotationDeg) {
    return { ...frame, origin };
  }
  return {
    origin,
    xAxis: rotateVec3EulerDeg(frame.xAxis, rotationDeg),
    yAxis: rotateVec3EulerDeg(frame.yAxis, rotationDeg),
    normal: rotateVec3EulerDeg(frame.normal, rotationDeg),
  };
}

/** Builds ghost linework at the offset and rotation for whole sketches previewed in Move. */
export function buildMovedSketchPreviewLinework(
  doc: ProjectDocument,
  sketches: readonly {
    readonly sketchId: NodeId;
    readonly deltaMm: Vec3Mm;
    readonly rotationDeg?: Vec3 | undefined;
  }[],
): { readonly lines: readonly WorldLineSeg[]; readonly polylines: readonly WorldPolyline[] } {
  const lines: WorldLineSeg[] = [];
  const polylines: WorldPolyline[] = [];
  for (const item of sketches) {
    const sketch = doc.nodes[item.sketchId];
    if (sketch?.kind !== 'sketch') continue;
    const baseFrame = resolvePlaneNodeFrame(doc, sketch.planeId);
    const work = buildSketchLinework(
      sketch,
      transformFrame(baseFrame, item.deltaMm, item.rotationDeg),
    );
    const tag = { ghost: true, sketchId: item.sketchId, emphasis: 'selected' } as const;
    for (const line of work.lines) lines.push({ ...line, ...tag });
    for (const poly of work.polylines) polylines.push({ ...poly, ...tag });
  }
  return { lines, polylines };
}

/** Builds faint original + turquoise offset plane sheets for planes previewed in the Move card. */
export function buildMovedPlanePreviews(
  doc: ProjectDocument,
  planes: readonly { readonly planeId: NodeId; readonly deltaMm: Vec3Mm }[],
): readonly WorldPlanePreview[] {
  const out: WorldPlanePreview[] = [];
  for (const item of planes) {
    if (doc.nodes[item.planeId]?.kind !== 'plane') continue;
    const base = resolvePlaneNodeFrame(doc, item.planeId);
    out.push({ frame: toRenderFrame(base), ghost: true });
    out.push({ frame: toRenderFrame(transformFrame(base, item.deltaMm)), ghost: false });
  }
  return out;
}
