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
  idsInsideSelectBox,
  pickSketchEntity,
  type ScreenSample,
  type SelectBoxPx,
} from '@3da/sketch';
import { CANVAS_PX_PER_MM, getActivePlaneFrame, projectSketchToCanvas } from './sketchProjection';

export type SketchSelectionSnapshot = {
  readonly entityIds: readonly string[];
  readonly hoveredEntityId: string | null;
  readonly box: SelectBoxPx | null;
};

const EMPTY: SketchSelectionSnapshot = { entityIds: [], hoveredEntityId: null, box: null };

export type SketchSelectionDeps = {
  readonly getDocument: () => ProjectDocument;
  readonly getCamera: () => CameraState;
  readonly getCanvasSize: () => { readonly width: number; readonly height: number };
  readonly getDevice: () => RawPointerDevice;
  readonly getIdlePointId: () => string | null;
  readonly projectToSketch: (point: Point2D) => Vec2Mm;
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

/** Mouse multi-select, hover, and box-select for the open sketch. Phone taps stay on the idle point. */
export function createSketchSelection(deps: SketchSelectionDeps): SketchSelection {
  let snapshot: SketchSelectionSnapshot = EMPTY;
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
    publish({ ...snapshot, entityIds: [...ids], box: null });
  };
  const applyIds = (ids: readonly string[], mode: 'replace' | 'add' | 'toggle'): void => {
    applySelectionIds(snapshot.entityIds, ids, mode, replace);
  };
  const ctx: SelCtx = {
    deps,
    toScreen,
    get: () => snapshot,
    publish,
    pickAt,
    applyIds,
  };
  const setHover = (id: string | null): void => {
    if (snapshot.hoveredEntityId === id) return;
    publish({ ...snapshot, hoveredEntityId: id });
  };
  const beginBox = (event: ToolEvent): boolean => beginSelectionBox(ctx, event);
  const endBox = (event: ToolEvent): boolean => endSelectionBox(ctx, event);
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    pickAt,
    replace,
    selectAll: () => {
      const sketch = activeSketch(deps);
      if (sketch) replace(Object.keys(sketch.entities));
    },
    clear: () => {
      if (snapshot === EMPTY) return;
      publish(EMPTY);
    },
    syncTap: (position) => {
      const pointId = deps.getIdlePointId();
      if (pointId) {
        replace([pointId]);
        return;
      }
      const hit = pickAt(position);
      replace(hit ? [hit] : []);
    },
    handle: (event) =>
      routeSelectionEvent(event, deps, {
        setHover,
        beginBox,
        endBox,
        pickAt,
        applyIds,
        publish,
        get: () => snapshot,
      }),
  };
}

type SelectMode = 'replace' | 'add' | 'toggle';

type SelCtx = {
  readonly deps: SketchSelectionDeps;
  readonly toScreen: (mm: Vec2Mm) => Point2D;
  readonly get: () => SketchSelectionSnapshot;
  readonly publish: (next: SketchSelectionSnapshot) => void;
  readonly pickAt: (position: Point2D) => string | null;
  readonly applyIds: (ids: readonly string[], mode: SelectMode) => void;
};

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
    if (mode === 'toggle' && next.has(id)) next.delete(id);
    else next.add(id);
  }
  replace([...next]);
}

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

function beginSelectionBox(ctx: SelCtx, event: ToolEvent): boolean {
  if (event.kind !== 'dragStart') return false;
  const hit = ctx.pickAt(event.position);
  if (ctx.deps.getIdlePointId() !== null && hit === ctx.deps.getIdlePointId()) return false;
  ctx.publish({
    ...ctx.get(),
    box: { x1: event.position.x, y1: event.position.y, x2: event.position.x, y2: event.position.y },
  });
  return true;
}

function endSelectionBox(ctx: SelCtx, event: ToolEvent): boolean {
  if (event.kind !== 'dragEnd') return false;
  const box = ctx.get().box;
  if (!box) return false;
  const final = { ...box, x2: event.position.x, y2: event.position.y };
  ctx.publish({ ...ctx.get(), box: null });
  if (Math.abs(final.x2 - final.x1) < 3 && Math.abs(final.y2 - final.y1) < 3) return true;
  const mode: SelectMode =
    event.modifiers.ctrl || event.modifiers.meta
      ? 'toggle'
      : event.modifiers.shift
        ? 'add'
        : 'replace';
  ctx.applyIds(idsInsideSelectBox(screenSamples(ctx), final), mode);
  return true;
}

type RouteFns = {
  readonly setHover: (id: string | null) => void;
  readonly beginBox: (event: ToolEvent) => boolean;
  readonly endBox: (event: ToolEvent) => boolean;
  readonly pickAt: (position: Point2D) => string | null;
  readonly applyIds: (ids: readonly string[], mode: 'replace' | 'add' | 'toggle') => void;
  readonly publish: (next: SketchSelectionSnapshot) => void;
  readonly get: () => SketchSelectionSnapshot;
};

function routeSelectionEvent(event: ToolEvent, deps: SketchSelectionDeps, fns: RouteFns): boolean {
  if (event.kind === 'hoverEnd') {
    fns.setHover(null);
    return false;
  }
  if (event.kind === 'hover') {
    if (deps.getDevice() === 'mouse') fns.setHover(fns.pickAt(event.position));
    return false;
  }
  if (deps.getDevice() !== 'mouse') return false;
  if (event.kind === 'dragCancel') {
    if (!fns.get().box) return false;
    fns.publish({ ...fns.get(), box: null });
    return true;
  }
  if (event.kind === 'dragStart') return fns.beginBox(event);
  if (event.kind === 'dragMove') {
    const box = fns.get().box;
    if (!box) return false;
    fns.publish({ ...fns.get(), box: { ...box, x2: event.position.x, y2: event.position.y } });
    return true;
  }
  if (event.kind === 'dragEnd') return fns.endBox(event);
  if (event.kind !== 'tap') return false;
  const toggle = event.modifiers.ctrl || event.modifiers.meta;
  if (!event.modifiers.shift && !toggle) return false;
  const hit = fns.pickAt(event.position);
  if (hit) fns.applyIds([hit], toggle ? 'toggle' : 'add');
  return true;
}
