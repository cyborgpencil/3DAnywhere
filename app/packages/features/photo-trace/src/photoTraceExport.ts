import {
  addSketchEntitiesCommand,
  addSketchLayerCommand,
  getSketchLayers,
  getSketchNode,
  type Command,
  type DocumentStore,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type SketchEntity,
  type SketchLayer,
  type Vec2Mm,
} from '@3da/core';
import type { Point2 } from '../../photo-calibration/src/index';
import type { PhotoTracePathMm, PhotoTracePrimitive, PhotoTraceResult } from './photoTraceTypes';

const PHOTO_TRACE_LAYER_NAME = 'Photo Trace';
const PHOTO_TRACE_LAYER_COLOR = '#2ec4b6';

function fmt(n: number): string {
  return String(Math.round(n * 1000) / 1000);
}

function pathToSvgD(path: PhotoTracePathMm): string {
  if (path.pointsMm.length < 2) return '';
  const cmds = path.pointsMm.map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${fmt(pt.x)} ${fmt(pt.y)}`);
  if (path.closed) cmds.push('Z');
  return cmds.join(' ');
}

function splineToSvgD(pts: readonly Point2[], closed: boolean): string {
  if (pts.length < 2) return '';
  const p0 = pts[0];
  if (!p0) return '';
  if (pts.length === 2) {
    const p1 = pts[1];
    return p1 ? `M${fmt(p0.x)} ${fmt(p0.y)} L${fmt(p1.x)} ${fmt(p1.y)}` : '';
  }
  const cmds = [`M${fmt(p0.x)} ${fmt(p0.y)}`];
  for (let i = 1; i < pts.length - 1; i += 1) {
    const cur = pts[i];
    const next = pts[i + 1];
    if (!cur || !next) continue;
    const mx = (cur.x + next.x) * 0.5;
    const my = (cur.y + next.y) * 0.5;
    cmds.push(`Q${fmt(cur.x)} ${fmt(cur.y)} ${fmt(mx)} ${fmt(my)}`);
  }
  const last = pts[pts.length - 1];
  if (last) cmds.push(`L${fmt(last.x)} ${fmt(last.y)}`);
  if (closed) cmds.push('Z');
  return cmds.join(' ');
}

function primitiveToSvgElement(prim: PhotoTracePrimitive): string {
  if (prim.kind === 'circle') {
    return `<circle cx="${fmt(prim.center.x)}" cy="${fmt(prim.center.y)}" r="${fmt(prim.radiusMm)}"/>`;
  }
  if (prim.kind === 'line') {
    return `<path d="M${fmt(prim.a.x)} ${fmt(prim.a.y)} L${fmt(prim.b.x)} ${fmt(prim.b.y)}"/>`;
  }
  if (prim.kind === 'arc') {
    const largeArc = Math.abs(prim.sweepRad) > Math.PI ? 1 : 0;
    const sweep = prim.sweepRad >= 0 ? 1 : 0;
    const r = fmt(prim.radiusMm);
    return `<path d="M${fmt(prim.start.x)} ${fmt(prim.start.y)} A${r} ${r} 0 ${String(largeArc)} ${String(sweep)} ${fmt(prim.end.x)} ${fmt(prim.end.y)}"/>`;
  }
  const d = splineToSvgD(prim.controlPoints, prim.closed);
  return d ? `<path d="${d}"/>` : '';
}

/** Builds a clean `1:1` millimetre SVG using fitted CAD primitives (`circle`, `arc`, `line`, `spline`). */
export function buildPhotoTraceSvg(result: PhotoTraceResult): string {
  const w = fmt(Math.max(1, result.widthMm));
  const h = fmt(Math.max(1, result.heightMm));
  const groups: Record<'outside' | 'inside' | 'centerline', string[]> = {
    outside: [],
    inside: [],
    centerline: [],
  };
  if (result.primitives.length > 0) {
    for (const prim of result.primitives) {
      const el = primitiveToSvgElement(prim);
      if (el) groups[prim.pathKind].push(el);
    }
  } else {
    for (const path of result.paths) {
      const d = pathToSvgD(path);
      if (d) groups[path.kind].push(`<path d="${d}"/>`);
    }
  }
  const lines = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">`,
  ];
  for (const kind of ['outside', 'inside', 'centerline'] as const) {
    if (groups[kind].length === 0) continue;
    lines.push(
      `  <g id="photo-trace-${kind}" fill="none" stroke="#000000" stroke-width="0.2" stroke-linecap="round" stroke-linejoin="round">`,
    );
    for (const p of groups[kind]) lines.push(`    ${p}`);
    lines.push('  </g>');
  }
  lines.push('</svg>');
  return lines.join('\n');
}

function nextTraceLayerName(existing: readonly SketchLayer[]): string {
  const names = new Set(existing.map((l) => l.name.toLowerCase()));
  if (!names.has(PHOTO_TRACE_LAYER_NAME.toLowerCase())) return PHOTO_TRACE_LAYER_NAME;
  for (let i = 2; i < 100; i += 1) {
    const cand = `${PHOTO_TRACE_LAYER_NAME} ${String(i)}`;
    if (!names.has(cand.toLowerCase())) return cand;
  }
  return `${PHOTO_TRACE_LAYER_NAME} ${String(Date.now())}`;
}

function pointKey(pt: Vec2Mm): string {
  return `${pt.x.toFixed(3)},${pt.y.toFixed(3)}`;
}

function appendSketchLinesForPath(
  path: PhotoTracePathMm,
  offsetMm: Vec2Mm,
  layerId: NodeId,
  nextId: IdGenerator,
  ensurePoint: (pt: Vec2Mm) => NodeId,
  entities: SketchEntity[],
): void {
  const pts = path.sketchPointsMm;
  if (pts.length < 2) return;
  const pointIds = pts.map((p) => ensurePoint({ x: p.x + offsetMm.x, y: p.y + offsetMm.y }));
  const segCount = path.closed ? pointIds.length : pointIds.length - 1;
  for (let i = 0; i < segCount; i += 1) {
    const startPointId = pointIds[i];
    const endPointId = pointIds[(i + 1) % pointIds.length];
    if (!startPointId || !endPointId || startPointId === endPointId) continue;
    entities.push({
      id: nextId(),
      kind: 'line',
      startPointId,
      endPointId,
      construction: false,
      layerId,
    });
  }
}

function appendSketchPrimitive(
  prim: PhotoTracePrimitive,
  result: PhotoTraceResult,
  offsetMm: Vec2Mm,
  layerId: NodeId,
  nextId: IdGenerator,
  ensurePoint: (pt: Vec2Mm) => NodeId,
  entities: SketchEntity[],
): void {
  const toSketchPt = (p: Point2): Vec2Mm => ({
    x: p.x - result.widthMm * 0.5 + offsetMm.x,
    y: result.heightMm * 0.5 - p.y + offsetMm.y,
  });
  if (prim.kind === 'line') {
    const startPointId = ensurePoint(toSketchPt(prim.a));
    const endPointId = ensurePoint(toSketchPt(prim.b));
    if (startPointId !== endPointId) {
      entities.push({
        id: nextId(),
        kind: 'line',
        startPointId,
        endPointId,
        construction: false,
        layerId,
      });
    }
    return;
  }
  if (prim.kind === 'circle') {
    entities.push({
      id: nextId(),
      kind: 'circle',
      centerPointId: ensurePoint(toSketchPt(prim.center)),
      diameterMm: prim.radiusMm * 2,
      construction: false,
      layerId,
    });
    return;
  }
  if (prim.kind === 'arc') {
    entities.push({
      id: nextId(),
      kind: 'arc',
      startPointId: ensurePoint(toSketchPt(prim.start)),
      midPointId: ensurePoint(toSketchPt(prim.mid)),
      endPointId: ensurePoint(toSketchPt(prim.end)),
      construction: false,
      layerId,
    });
    return;
  }
  const controlPointIds = prim.controlPoints.map((p) => ensurePoint(toSketchPt(p)));
  if (controlPointIds.length >= 2) {
    entities.push({
      id: nextId(),
      kind: 'spline',
      controlPointIds,
      construction: false,
      curveMode: 'through',
      layerId,
    });
  }
}

/**
 * Builds an atomic command batch creating a dedicated `"Photo Trace"` sketch layer and inserting
 * `1:1` mm `circle`, `arc`, `line`, and `spline` `SketchEntity` records into `sketchId`.
 */
export function buildPhotoTraceSketchCommands(
  doc: ProjectDocument,
  sketchId: NodeId,
  result: PhotoTraceResult,
  nextId: IdGenerator,
  options?: { readonly offsetMm?: Vec2Mm | undefined },
): {
  readonly commands: readonly Command[];
  readonly entityCount: number;
  readonly layerId: NodeId | null;
} {
  const sketch = getSketchNode(doc, sketchId);
  if (!sketch || (result.paths.length === 0 && result.primitives.length === 0)) {
    return { commands: [], entityCount: 0, layerId: null };
  }
  const layerId = nextId();
  const layer: SketchLayer = {
    id: layerId,
    name: nextTraceLayerName(getSketchLayers(sketch)),
    color: PHOTO_TRACE_LAYER_COLOR,
    intent: 'cut',
  };
  const pointMap = new Map<string, NodeId>();
  const entities: SketchEntity[] = [];
  const ensurePoint = (pt: Vec2Mm): NodeId => {
    const key = pointKey(pt);
    const existing = pointMap.get(key);
    if (existing) return existing;
    const id = nextId();
    pointMap.set(key, id);
    entities.push({
      id,
      kind: 'point',
      xMm: pt.x,
      yMm: pt.y,
      construction: false,
      layerId,
    });
    return id;
  };

  const offset = options?.offsetMm ?? { x: 0, y: 0 };
  if (result.primitives.length > 0) {
    for (const prim of result.primitives) {
      appendSketchPrimitive(prim, result, offset, layerId, nextId, ensurePoint, entities);
    }
  } else {
    for (const path of result.paths) {
      appendSketchLinesForPath(path, offset, layerId, nextId, ensurePoint, entities);
    }
  }
  if (entities.length === 0) {
    return { commands: [], entityCount: 0, layerId: null };
  }
  return {
    commands: [
      addSketchLayerCommand(sketchId, layer, false),
      addSketchEntitiesCommand(sketchId, entities),
    ],
    entityCount: entities.length,
    layerId,
  };
}

/** Dispatches the Photo Trace sketch entities as one undoable document batch. */
export function applyPhotoTraceToDocument(
  store: DocumentStore,
  sketchId: NodeId,
  result: PhotoTraceResult,
  nextId: IdGenerator,
  options?: { readonly offsetMm?: Vec2Mm | undefined },
): { readonly ok: boolean; readonly entityCount: number } {
  const built = buildPhotoTraceSketchCommands(
    store.getDocument(),
    sketchId,
    result,
    nextId,
    options,
  );
  if (built.commands.length === 0) return { ok: false, entityCount: 0 };
  const ok = store.dispatchBatch('Photo trace', built.commands);
  return { ok, entityCount: ok ? built.entityCount : 0 };
}
