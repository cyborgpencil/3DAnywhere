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
import type { PhotoTracePathMm, PhotoTraceResult } from './photoTraceTypes';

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

/** Builds a clean `1:1` millimetre SVG containing the extracted Photo Trace paths. */
export function buildPhotoTraceSvg(result: PhotoTraceResult): string {
  const w = fmt(Math.max(1, result.widthMm));
  const h = fmt(Math.max(1, result.heightMm));
  const groups: Record<'outside' | 'inside' | 'centerline', string[]> = {
    outside: [],
    inside: [],
    centerline: [],
  };
  for (const path of result.paths) {
    const d = pathToSvgD(path);
    if (d) groups[path.kind].push(`<path d="${d}"/>`);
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

/**
 * Builds an atomic command batch creating a dedicated `"Photo Trace"` sketch layer and inserting
 * `1:1` mm `point` and `line` `SketchEntity` records into `sketchId`.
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
  if (!sketch || result.paths.length === 0) {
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
  for (const path of result.paths) {
    appendSketchLinesForPath(path, offset, layerId, nextId, ensurePoint, entities);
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
