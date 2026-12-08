import {
  getSketchNode,
  type CameraState,
  type Point2D,
  type ProjectDocument,
  type SketchEntity,
  type SketchNode,
  type ToolEvent,
  type Unsubscribe,
  type Vec2Mm,
} from '@3da/core';
import type { RawPointerDevice } from '@3da/input';
import {
  buildPickableProfileRegions,
  detectSketchProfiles,
  findConnectedSketchEdges,
  findConnectedSketchEdgesFromPoint,
  findProfileRegionAtPoint,
  idsInsideSelectBox,
  idsInsideSelectCircle,
  idsInsideSelectLasso,
  idsUnderPaintBrush,
  pickSketchEntity,
  type ScreenSample,
  type SelectBoxPx,
  type SelectCirclePx,
  type SelectModifierOp,
  type SelectPointPx,
  type SelectToolKind,
} from '@3da/sketch';
import { CANVAS_PX_PER_MM, getActivePlaneFrame, projectSketchToCanvas } from './sketchProjection';

export type SketchSelectionSnapshot = {
  readonly entityIds: readonly string[];
  readonly hoveredEntityId: string | null;
  readonly box: SelectBoxPx | null;
  readonly circle: SelectCirclePx | null;
  readonly lasso: readonly SelectPointPx[] | null;
  readonly paintBrush: SelectCirclePx | null;
};

export type SketchSelectOptions = {
  readonly toolKind: SelectToolKind;
  readonly modifierOp: SelectModifierOp;
  readonly paintRadiusPx: number;
};

const EMPTY: SketchSelectionSnapshot = {
  entityIds: [],
  hoveredEntityId: null,
  box: null,
  circle: null,
  lasso: null,
  paintBrush: null,
};

const DOUBLE_TAP_MS = 380;
const DOUBLE_TAP_PX = 14;

export type SketchSelectionDeps = {
  readonly getDocument: () => ProjectDocument;
  readonly getCamera: () => CameraState;
  readonly getCanvasSize: () => { readonly width: number; readonly height: number };
  readonly getDevice: () => RawPointerDevice;
  readonly getIdlePointId: () => string | null;
  readonly projectToSketch: (point: Point2D) => Vec2Mm;
  readonly nowMs?: (() => number) | undefined;
};

export type SketchSelection = {
  readonly getSnapshot: () => SketchSelectionSnapshot;
  readonly subscribe: (listener: () => void) => Unsubscribe;
  readonly handle: (event: ToolEvent) => boolean;
  readonly syncTap: (position: Point2D) => void;
  readonly replace: (ids: readonly string[]) => void;
  readonly selectAll: () => void;
  readonly clear: () => void;
  readonly pickAt: (position: Point2D) => string | null;
  readonly getSelectOptions: () => SketchSelectOptions;
  readonly setSelectOptions: (next: SketchSelectOptions) => void;
};

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

function pointMm(sketch: SketchNode, id: string): Vec2Mm | null {
  const entity = sketch.entities[id];
  return entity?.kind === 'point' ? { x: entity.xMm, y: entity.yMm } : null;
}

function circlePoints(center: Vec2Mm, radius: number): Vec2Mm[] {
  const points: Vec2Mm[] = [];
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2;
    points.push({
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius,
    });
  }
  return points;
}

function entityMmPoints(sketch: SketchNode, entity: SketchEntity): Vec2Mm[] | null {
  if (entity.kind === 'point') return [{ x: entity.xMm, y: entity.yMm }];
  if (entity.kind === 'line') {
    const a = pointMm(sketch, entity.startPointId);
    const b = pointMm(sketch, entity.endPointId);
    return a && b ? [a, b] : null;
  }
  if (entity.kind === 'circle') {
    const center = pointMm(sketch, entity.centerPointId);
    return center ? circlePoints(center, entity.diameterMm / 2) : null;
  }
  if (entity.kind === 'arc') {
    const start = pointMm(sketch, entity.startPointId);
    const mid = pointMm(sketch, entity.midPointId);
    const end = pointMm(sketch, entity.endPointId);
    return start && mid && end ? [start, mid, end] : null;
  }
  if (entity.kind === 'ellipse') {
    const center = pointMm(sketch, entity.centerPointId);
    return center ? [center] : null;
  }
  const controls = entity.controlPointIds
    .map((id) => pointMm(sketch, id))
    .filter((point): point is Vec2Mm => point !== null);
  return controls.length > 0 ? controls : null;
}

function activeSketch(deps: SketchSelectionDeps): SketchNode | null {
  const doc = deps.getDocument();
  return doc.activeSketchId !== null ? (getSketchNode(doc, doc.activeSketchId) ?? null) : null;
}

type SelectMode = 'replace' | 'add' | 'toggle' | 'subtract';

function applySelectionIds(
  current: readonly string[],
  ids: readonly string[],
  mode: SelectMode,
  replace: (ids: readonly string[]) => void,
): void {
  if (mode === 'replace') {
    replace(ids);
    return;
  }
  const next = new Set(current);
  for (const id of ids) {
    if (mode === 'subtract') next.delete(id);
    else if (mode === 'toggle' && next.has(id)) next.delete(id);
    else next.add(id);
  }
  replace([...next]);
}

function resolveMode(
  event: {
    readonly modifiers: { readonly shift: boolean; readonly ctrl: boolean; readonly meta: boolean };
  },
  baseOp: SelectModifierOp,
): SelectMode {
  if (event.modifiers.ctrl || event.modifiers.meta) return 'subtract';
  if (event.modifiers.shift) return 'add';
  return baseOp;
}

function isLinkableEdge(sketch: SketchNode | null, id: string | null): boolean {
  if (!sketch || !id) return false;
  const entity = sketch.entities[id];
  return Boolean(entity && entity.kind !== 'point');
}

type LastTapState = {
  readonly id: string;
  readonly timeMs: number;
  readonly x: number;
  readonly y: number;
};

type SelCtx = {
  readonly deps: SketchSelectionDeps;
  readonly toScreen: (mm: Vec2Mm) => Point2D;
  readonly get: () => SketchSelectionSnapshot;
  readonly getOpts: () => SketchSelectOptions;
  readonly getLastTap: () => LastTapState | null;
  readonly setLastTap: (next: LastTapState | null) => void;
  readonly publish: (next: SketchSelectionSnapshot) => void;
  readonly pickAt: (position: Point2D) => string | null;
  readonly applyIds: (ids: readonly string[], mode: SelectMode) => void;
  readonly dragStroke: { current: SelectPointPx[] | null };
};

function screenSamples(ctx: SelCtx): ScreenSample[] {
  const sketch = activeSketch(ctx.deps);
  if (!sketch) return [];
  const rows: ScreenSample[] = [];
  for (const entity of Object.values(sketch.entities)) {
    const points = entityMmPoints(sketch, entity);
    if (!points) continue;
    rows.push({
      id: entity.id,
      points: points.map(ctx.toScreen),
      closed: entity.kind === 'circle',
    });
  }
  return rows;
}

function beginRegionDrag(ctx: SelCtx, event: ToolEvent): boolean {
  if (event.kind !== 'dragStart') return false;
  const opts = ctx.getOpts();
  if (opts.toolKind === 'click' && ctx.deps.getDevice() !== 'mouse') return false;
  const hit = ctx.pickAt(event.position);
  if (
    opts.toolKind === 'click' &&
    ctx.deps.getIdlePointId() !== null &&
    hit === ctx.deps.getIdlePointId()
  ) {
    return false;
  }
  const p = event.position;
  if (opts.toolKind === 'circle') {
    ctx.publish({ ...ctx.get(), circle: { centerX: p.x, centerY: p.y, radiusPx: 0 } });
    return true;
  }
  if (opts.toolKind === 'lasso') {
    ctx.dragStroke.current = [p];
    ctx.publish({ ...ctx.get(), lasso: [p] });
    return true;
  }
  if (opts.toolKind === 'paint') {
    ctx.dragStroke.current = [p];
    ctx.publish({
      ...ctx.get(),
      paintBrush: { centerX: p.x, centerY: p.y, radiusPx: opts.paintRadiusPx },
    });
    return true;
  }
  ctx.publish({ ...ctx.get(), box: { x1: p.x, y1: p.y, x2: p.x, y2: p.y } });
  return true;
}

function moveRegionDrag(ctx: SelCtx, event: ToolEvent): boolean {
  if (event.kind !== 'dragMove') return false;
  const cur = ctx.get();
  const p = event.position;
  const opts = ctx.getOpts();
  if (cur.circle) {
    const r = Math.hypot(p.x - cur.circle.centerX, p.y - cur.circle.centerY);
    ctx.publish({ ...cur, circle: { ...cur.circle, radiusPx: r } });
    return true;
  }
  if (cur.lasso && ctx.dragStroke.current) {
    ctx.dragStroke.current = [...ctx.dragStroke.current, p];
    ctx.publish({ ...cur, lasso: ctx.dragStroke.current });
    return true;
  }
  if (opts.toolKind === 'paint' && ctx.dragStroke.current) {
    ctx.dragStroke.current = [...ctx.dragStroke.current, p];
    ctx.publish({
      ...cur,
      paintBrush: { centerX: p.x, centerY: p.y, radiusPx: opts.paintRadiusPx },
    });
    return true;
  }
  if (cur.box) {
    ctx.publish({ ...cur, box: { ...cur.box, x2: p.x, y2: p.y } });
    return true;
  }
  return false;
}

function endRegionDrag(ctx: SelCtx, event: ToolEvent): boolean {
  if (event.kind !== 'dragEnd') return false;
  const cur = ctx.get();
  const p = event.position;
  const opts = ctx.getOpts();
  const mode = resolveMode(event, opts.modifierOp);
  const clearShapes = { box: null, circle: null, lasso: null };
  if (cur.circle) {
    const r = Math.hypot(p.x - cur.circle.centerX, p.y - cur.circle.centerY);
    const circle = { ...cur.circle, radiusPx: r };
    ctx.publish({ ...cur, ...clearShapes });
    ctx.applyIds(idsInsideSelectCircle(screenSamples(ctx), circle), mode);
    return true;
  }
  if (cur.lasso && ctx.dragStroke.current) {
    const poly = [...ctx.dragStroke.current, p];
    ctx.dragStroke.current = null;
    ctx.publish({ ...cur, ...clearShapes });
    ctx.applyIds(idsInsideSelectLasso(screenSamples(ctx), poly), mode);
    return true;
  }
  if (opts.toolKind === 'paint' && ctx.dragStroke.current) {
    const stroke = [...ctx.dragStroke.current, p];
    ctx.dragStroke.current = null;
    ctx.publish({
      ...cur,
      ...clearShapes,
      paintBrush: { centerX: p.x, centerY: p.y, radiusPx: opts.paintRadiusPx },
    });
    ctx.applyIds(idsUnderPaintBrush(screenSamples(ctx), stroke, opts.paintRadiusPx), mode);
    return true;
  }
  if (!cur.box) return false;
  const final = { ...cur.box, x2: p.x, y2: p.y };
  ctx.publish({ ...cur, ...clearShapes });
  if (Math.abs(final.x2 - final.x1) < 3 && Math.abs(final.y2 - final.y1) < 3) return true;
  ctx.applyIds(idsInsideSelectBox(screenSamples(ctx), final), mode);
  return true;
}

/** Outer boundary edge ids of the closed profile under the pointer (the fill of a closed shape). */
function fillBoundaryAt(
  ctx: SelCtx,
  sketch: SketchNode | null,
  position: Point2D,
): { readonly key: string; readonly ids: readonly string[] } | null {
  if (!sketch) return null;
  const regions = buildPickableProfileRegions(detectSketchProfiles(sketch).profiles);
  if (regions.length === 0) return null;
  const region = findProfileRegionAtPoint(ctx.deps.projectToSketch(position), regions);
  if (!region) return null;
  return { key: `fill:${region.outer.id}`, ids: region.outer.entityIds };
}

function isDoubleTapOn(ctx: SelCtx, key: string, position: Point2D, now: number): boolean {
  const prev = ctx.getLastTap();
  return (
    prev !== null &&
    prev.id === key &&
    now - prev.timeMs <= DOUBLE_TAP_MS &&
    Math.hypot(position.x - prev.x, position.y - prev.y) <= DOUBLE_TAP_PX
  );
}

function pickTapWithLinked(ctx: SelCtx, position: Point2D, mode: SelectMode): boolean {
  const hit = ctx.pickAt(position);
  const sketch = activeSketch(ctx.deps);
  const now = (ctx.deps.nowMs ?? Date.now)();
  if (!hit) {
    // Double-click on the fill of a closed shape selects its boundary edges.
    const fill = fillBoundaryAt(ctx, sketch, position);
    if (fill && isDoubleTapOn(ctx, fill.key, position, now)) {
      ctx.setLastTap(null);
      ctx.applyIds(fill.ids, mode);
      return true;
    }
    ctx.setLastTap(fill ? { id: fill.key, timeMs: now, x: position.x, y: position.y } : null);
    if (mode === 'replace') ctx.applyIds([], 'replace');
    return false;
  }
  const linkable = Boolean(sketch?.entities[hit]);
  if (linkable && isDoubleTapOn(ctx, hit, position, now)) {
    ctx.setLastTap(null);
    const isNode = sketch?.entities[hit]?.kind === 'point';
    const linked = isNode
      ? findConnectedSketchEdgesFromPoint(sketch, hit)
      : findConnectedSketchEdges(sketch, hit);
    ctx.applyIds(linked.length > 0 ? linked : [hit], mode);
    return true;
  }
  ctx.setLastTap(linkable ? { id: hit, timeMs: now, x: position.x, y: position.y } : null);
  ctx.applyIds([hit], mode);
  return false;
}

function routeSelectionEvent(ctx: SelCtx, event: ToolEvent): boolean {
  const opts = ctx.getOpts();
  if (event.kind === 'hoverEnd') {
    const cur = ctx.get();
    if (cur.hoveredEntityId !== null || cur.paintBrush !== null) {
      ctx.publish({ ...cur, hoveredEntityId: null, paintBrush: null });
    }
    return false;
  }
  if (event.kind === 'hover') {
    const cur = ctx.get();
    const hovered =
      ctx.deps.getDevice() === 'mouse' ? ctx.pickAt(event.position) : cur.hoveredEntityId;
    const brush =
      opts.toolKind === 'paint'
        ? { centerX: event.position.x, centerY: event.position.y, radiusPx: opts.paintRadiusPx }
        : null;
    if (hovered !== cur.hoveredEntityId || brush !== cur.paintBrush) {
      ctx.publish({ ...cur, hoveredEntityId: hovered, paintBrush: brush });
    }
    return false;
  }
  if (event.kind === 'dragCancel') {
    const cur = ctx.get();
    ctx.dragStroke.current = null;
    if (!cur.box && !cur.circle && !cur.lasso && !cur.paintBrush) return false;
    ctx.publish({ ...cur, box: null, circle: null, lasso: null, paintBrush: null });
    return true;
  }
  if (event.kind === 'dragStart') return beginRegionDrag(ctx, event);
  if (event.kind === 'dragMove') return moveRegionDrag(ctx, event);
  if (event.kind === 'dragEnd') return endRegionDrag(ctx, event);
  if (event.kind !== 'tap') return false;

  const hasKeyMod = event.modifiers.shift || event.modifiers.ctrl || event.modifiers.meta;
  const op = resolveMode(event, opts.modifierOp);
  if (!hasKeyMod && opts.modifierOp === 'replace') return false;
  const hit = ctx.pickAt(event.position);
  if (hit || hasKeyMod) pickTapWithLinked(ctx, event.position, op);
  return true;
}

function syncSelectionTap(ctx: SelCtx, position: Point2D): void {
  const sketch = activeSketch(ctx.deps);
  const hit = ctx.pickAt(position);
  const pointId = ctx.deps.getIdlePointId();
  if (pointId && !isLinkableEdge(sketch, hit)) {
    // Double-click on a node selects the whole connected chain or loop through it.
    const now = (ctx.deps.nowMs ?? Date.now)();
    if (isDoubleTapOn(ctx, pointId, position, now)) {
      ctx.setLastTap(null);
      const linked = findConnectedSketchEdgesFromPoint(sketch, pointId);
      ctx.applyIds(linked.length > 0 ? linked : [pointId], 'replace');
      return;
    }
    ctx.setLastTap({ id: pointId, timeMs: now, x: position.x, y: position.y });
    ctx.applyIds([pointId], 'replace');
    return;
  }
  pickTapWithLinked(ctx, position, ctx.getOpts().modifierOp);
}

/** Multi-select, hover, region/paint select, and linked-edge double-tap for the active sketch. */
export function createSketchSelection(deps: SketchSelectionDeps): SketchSelection {
  let snapshot: SketchSelectionSnapshot = EMPTY;
  let selectOpts: SketchSelectOptions = {
    toolKind: 'click',
    modifierOp: 'replace',
    paintRadiusPx: 24,
  };
  let lastTap: LastTapState | null = null;
  const dragStroke = { current: null as SelectPointPx[] | null };
  const listeners = new Set<() => void>();
  const toScreen = (mm: Vec2Mm): Point2D =>
    projectSketchToCanvas(
      mm,
      deps.getCanvasSize(),
      deps.getCamera(),
      getActivePlaneFrame(deps.getDocument()),
    );
  const publish = (next: SketchSelectionSnapshot): void => {
    snapshot = next;
    for (const listener of [...listeners]) listener();
  };
  const pickAt = (position: Point2D): string | null => {
    const sketch = activeSketch(deps);
    const scale = CANVAS_PX_PER_MM * deps.getCamera().zoom;
    return pickSketchEntity(sketch, deps.projectToSketch(position), scale).entityId;
  };
  const replace = (ids: readonly string[]): void => {
    if (sameIds(snapshot.entityIds, ids) && snapshot.box === null) return;
    publish({ ...snapshot, entityIds: [...ids], box: null, circle: null, lasso: null });
  };
  const applyIds = (ids: readonly string[], mode: SelectMode): void => {
    applySelectionIds(snapshot.entityIds, ids, mode, replace);
  };
  const ctx: SelCtx = {
    deps,
    toScreen,
    get: () => snapshot,
    getOpts: () => selectOpts,
    getLastTap: () => lastTap,
    setLastTap: (next) => {
      lastTap = next;
    },
    publish,
    pickAt,
    applyIds,
    dragStroke,
  };
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    pickAt,
    getSelectOptions: () => selectOpts,
    replace,
    setSelectOptions: (next) => {
      selectOpts = next;
      if (next.toolKind !== 'paint' && snapshot.paintBrush !== null) {
        publish({ ...snapshot, paintBrush: null });
      }
    },
    selectAll: () => {
      const sketch = activeSketch(deps);
      if (sketch) replace(Object.keys(sketch.entities));
    },
    clear: () => {
      lastTap = null;
      if (snapshot === EMPTY) return;
      publish(EMPTY);
    },
    syncTap: (position) => {
      syncSelectionTap(ctx, position);
    },
    handle: (event) => routeSelectionEvent(ctx, event),
  };
}
