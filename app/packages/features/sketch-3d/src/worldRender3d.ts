import type { NodeId, SketchEntity, SketchNode, Vec3, Vec3Mm } from '@3da/core';
import { getSketchPoint3D, sampleArc3DPoints, sampleSpline3DPoints } from '@3da/sketch';

export type Render3DLineSeg = {
  readonly start: Vec3;
  readonly end: Vec3;
  readonly preview?: boolean | undefined;
  readonly dashed?: boolean | undefined;
  readonly color?: number | undefined;
  readonly ghost?: boolean | undefined;
  readonly sketchId?: string | undefined;
  readonly emphasis?: 'hover' | 'selected' | undefined;
};

export type Render3DPolyline = {
  readonly points: readonly Vec3[];
  readonly preview?: boolean | undefined;
  readonly closed?: boolean | undefined;
  readonly ghost?: boolean | undefined;
  readonly sketchId?: string | undefined;
  readonly emphasis?: 'hover' | 'selected' | undefined;
  readonly color?: number | undefined;
};

export type Render3DPointMark = {
  readonly position: Vec3;
  readonly selected?: boolean | undefined;
  readonly color?: number | undefined;
};

export type Render3DSketchOutput = {
  readonly lines: readonly Render3DLineSeg[];
  readonly polylines: readonly Render3DPolyline[];
  readonly points: readonly Render3DPointMark[];
};

const SELECTED_COLOR = 0x2ec4c6;
const HOVER_COLOR = 0xffffff;
const DROP_LINE_COLOR = 0x6b747d;

function entityPointIds(entity: SketchEntity): readonly string[] {
  switch (entity.kind) {
    case 'line':
      return [entity.startPointId, entity.endPointId];
    case 'arc':
      return [entity.startPointId, entity.endPointId, entity.midPointId];
    case 'spline':
      return entity.controlPointIds;
    default:
      return [];
  }
}

type GhostLineTag = {
  readonly ghost?: true | undefined;
  readonly sketchId?: string | undefined;
  readonly emphasis?: 'hover' | 'selected' | undefined;
};

function appendEntity3DLinework(
  ent: SketchEntity,
  pts: ReadonlyMap<NodeId, Vec3Mm>,
  selectedSet: ReadonlySet<string>,
  hoveredId: string | null | undefined,
  ghostTag: GhostLineTag,
  lines: Render3DLineSeg[],
  polylines: Render3DPolyline[],
): void {
  const isGhost = ghostTag.ghost === true;
  const tintColor = selectedSet.has(ent.id)
    ? SELECTED_COLOR
    : hoveredId === ent.id
      ? HOVER_COLOR
      : undefined;
  const tint = tintColor !== undefined && !isGhost ? { color: tintColor } : {};
  if (ent.kind === 'line') {
    const a = pts.get(ent.startPointId);
    const b = pts.get(ent.endPointId);
    if (a && b) {
      lines.push({
        start: a,
        end: b,
        ...(ent.construction ? { dashed: true } : {}),
        ...tint,
        ...ghostTag,
      });
    }
  } else if (ent.kind === 'arc') {
    const a = pts.get(ent.startPointId);
    const m = pts.get(ent.midPointId);
    const b = pts.get(ent.endPointId);
    if (a && m && b) {
      polylines.push({
        points: sampleArc3DPoints(a, m, b, 32),
        closed: false,
        ...tint,
        ...ghostTag,
      });
    }
  } else if (ent.kind === 'spline') {
    const ctrl = ent.controlPointIds
      .map((id) => pts.get(id))
      .filter((p): p is Vec3Mm => p !== undefined);
    if (ctrl.length >= 2) {
      polylines.push({
        points: sampleSpline3DPoints(ctrl, {
          mode: ent.curveMode ?? 'through',
          segmentsPerSpan: 10,
        }),
        closed: false,
        ...tint,
        ...ghostTag,
      });
    }
  }
}

/** Converts a 3D sketch into world-space lines, polylines, points, and optional Z drop-lines. */
export function build3DSketchLinework(
  sketch: SketchNode,
  options?: {
    readonly selectedIds?: readonly string[] | undefined;
    readonly hoveredId?: string | null | undefined;
    readonly showDropLines?: boolean | undefined;
    readonly ghost?: boolean | undefined;
    readonly emphasis?: 'hover' | 'selected' | undefined;
  },
): Render3DSketchOutput {
  const pts = new Map<NodeId, Vec3Mm>();
  for (const ent of Object.values(sketch.entities)) {
    if (ent.kind === 'point') pts.set(ent.id, getSketchPoint3D(ent));
  }
  const selectedSet = new Set<string>(options?.selectedIds ?? []);
  for (const id of [...selectedSet]) {
    const ent = sketch.entities[id];
    if (ent) for (const pid of entityPointIds(ent)) selectedSet.add(pid);
  }
  const ghostTag: GhostLineTag = options?.ghost
    ? {
        ghost: true,
        sketchId: sketch.id,
        ...(options.emphasis ? { emphasis: options.emphasis } : {}),
      }
    : {};

  const lines: Render3DLineSeg[] = [];
  const polylines: Render3DPolyline[] = [];
  const points: Render3DPointMark[] = [];

  for (const [pid, pos] of pts) {
    if (options?.ghost) continue;
    const sel = selectedSet.has(pid);
    points.push(sel ? { position: pos, selected: true, color: SELECTED_COLOR } : { position: pos });
    if (options?.showDropLines !== false && Math.abs(pos.z) > 0.1) {
      lines.push({
        start: pos,
        end: { x: pos.x, y: pos.y, z: 0 },
        dashed: true,
        color: DROP_LINE_COLOR,
      });
    }
  }

  for (const ent of Object.values(sketch.entities)) {
    appendEntity3DLinework(ent, pts, selectedSet, options?.hoveredId, ghostTag, lines, polylines);
  }
  return { lines, polylines, points };
}
