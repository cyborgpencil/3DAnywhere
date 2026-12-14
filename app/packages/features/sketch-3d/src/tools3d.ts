import {
  addSketchConstraintCommand,
  addSketchEntitiesCommand,
  updateSketchPoints3DCommand,
  type Command,
  type NodeId,
  type Sketch3DConstraintKind,
  type SketchConstraint,
  type SketchEntity,
  type SketchNode,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import { getSketchPoint3D, sampleArc3DPoints, sampleSpline3DPoints } from '@3da/sketch';
import { solveSketch3D, type Sketch3DPlaneRef } from './solver3d';
import type { Render3DLineSeg, Render3DPolyline } from './worldRender3d';

export type WorkPlaneOrientation = 'XY' | 'XZ' | 'YZ';
export type AxisLock = 'free' | 'x' | 'y' | 'z';

export type WorkRay3D = {
  readonly origin: Vec3Mm;
  readonly dir: Vec3;
};

export type Sketch3DToolDraft = {
  readonly workPlane: WorkPlaneOrientation;
  readonly axisLock: AxisLock;
  readonly depthMm: number;
  readonly anchorMm: Vec3Mm;
  readonly chainPointIds: readonly NodeId[];
  readonly pendingPoints: readonly { readonly id?: NodeId | undefined; readonly pos: Vec3Mm }[];
  readonly hoverMm: Vec3Mm | null;
  readonly hoveredSnapPointId: NodeId | null;
};

const WORK_PLANES: readonly WorkPlaneOrientation[] = ['XY', 'XZ', 'YZ'];
const ROUND_FACTOR = 100;

function roundMm(v: number): number {
  return Math.round(v * ROUND_FACTOR) / ROUND_FACTOR || 0;
}

/** Unit normal vector for a 3D sketch work plane orientation. */
export function getWorkPlaneNormal(orientation: WorkPlaneOrientation): Vec3 {
  if (orientation === 'XZ') return { x: 0, y: 1, z: 0 };
  if (orientation === 'YZ') return { x: 1, y: 0, z: 0 };
  return { x: 0, y: 0, z: 1 };
}

/** Cycles through `XY -> XZ -> YZ -> XY`. */
export function cycleWorkPlane(orientation: WorkPlaneOrientation): WorkPlaneOrientation {
  const idx = WORK_PLANES.indexOf(orientation);
  return WORK_PLANES[(idx + 1) % WORK_PLANES.length] ?? 'XY';
}

/** Computes the active work plane origin shifted along its normal by `depthMm`. */
export function getWorkPlaneOrigin(
  anchorMm: Vec3Mm,
  orientation: WorkPlaneOrientation,
  depthMm: number,
): Vec3Mm {
  const n = getWorkPlaneNormal(orientation);
  return {
    x: roundMm(anchorMm.x + n.x * depthMm),
    y: roundMm(anchorMm.y + n.y * depthMm),
    z: roundMm(anchorMm.z + n.z * depthMm),
  };
}

/** Intersects a 3D ray with the active work plane + depth offset and applies optional axis lock. */
export function resolvePointOnWorkPlane(args: {
  readonly ray: WorkRay3D;
  readonly orientation: WorkPlaneOrientation;
  readonly anchorMm: Vec3Mm;
  readonly depthMm: number;
  readonly axisLock: AxisLock;
  readonly gridStepMm?: number | undefined;
}): Vec3Mm | null {
  const origin = getWorkPlaneOrigin(args.anchorMm, args.orientation, args.depthMm);
  const normal = getWorkPlaneNormal(args.orientation);
  const denom = args.ray.dir.x * normal.x + args.ray.dir.y * normal.y + args.ray.dir.z * normal.z;
  let hit: Vec3Mm | null = null;
  if (Math.abs(denom) >= 1e-4) {
    const dx = origin.x - args.ray.origin.x;
    const dy = origin.y - args.ray.origin.y;
    const dz = origin.z - args.ray.origin.z;
    const t = (dx * normal.x + dy * normal.y + dz * normal.z) / denom;
    if (t > 0 && t < 50_000) {
      hit = {
        x: args.ray.origin.x + args.ray.dir.x * t,
        y: args.ray.origin.y + args.ray.dir.y * t,
        z: args.ray.origin.z + args.ray.dir.z * t,
      };
    }
  }
  if (!hit) return null;
  if (args.axisLock === 'x') {
    hit = { x: hit.x, y: origin.y, z: origin.z };
  } else if (args.axisLock === 'y') {
    hit = { x: origin.x, y: hit.y, z: origin.z };
  } else if (args.axisLock === 'z') {
    // When locked to Z on XY plane, project along camera vertical/depth via origin Z or ray closest Z.
    const zVal =
      args.orientation === 'XY' ? closestRayCoordAlongAxis(args.ray, origin, 'z') : hit.z;
    hit = { x: origin.x, y: origin.y, z: zVal };
  }
  const step = args.gridStepMm ?? 0;
  if (step > 0) {
    return {
      x: roundMm(Math.round(hit.x / step) * step),
      y: roundMm(Math.round(hit.y / step) * step),
      z: roundMm(Math.round(hit.z / step) * step),
    };
  }
  return { x: roundMm(hit.x), y: roundMm(hit.y), z: roundMm(hit.z) };
}

function closestRayCoordAlongAxis(ray: WorkRay3D, origin: Vec3Mm, axis: 'x' | 'y' | 'z'): number {
  const d = ray.dir;
  const rx = origin.x - ray.origin.x;
  const ry = origin.y - ray.origin.y;
  if (axis === 'z') {
    const a = d.x * d.x + d.y * d.y;
    const t = a > 1e-6 ? (rx * d.x + ry * d.y) / a : 0;
    return ray.origin.z + d.z * Math.max(0, t);
  }
  return origin[axis];
}

/** Finds the closest existing 3D sketch point within `maxDistMm`, if any. */
export function findNearestSketchPoint3D(
  sketch: SketchNode,
  target: Vec3Mm,
  maxDistMm = 4,
): { readonly id: NodeId; readonly point: Vec3Mm } | null {
  let bestId: NodeId | null = null;
  let bestPt: Vec3Mm | null = null;
  let bestDist = maxDistMm;
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind !== 'point') continue;
    const p = getSketchPoint3D(entity);
    const dist = Math.hypot(p.x - target.x, p.y - target.y, p.z - target.z);
    if (dist <= bestDist) {
      bestDist = dist;
      bestId = entity.id;
      bestPt = p;
    }
  }
  return bestId && bestPt ? { id: bestId, point: bestPt } : null;
}

const COLOR_X = 0xe5534b;
const COLOR_Y = 0x57ab5a;
const COLOR_Z = 0x539bf5;
const COLOR_ACCENT = 0x2ec4c6;
const COLOR_DROP = 0x5c6878;

/** Builds triad axes, Z drop-line, and active chain rubber-band preview segments. */
export function build3DPreviewLinework(
  draft: Sketch3DToolDraft,
  activeToolId: string | null,
): { readonly lines: readonly Render3DLineSeg[]; readonly polylines: readonly Render3DPolyline[] } {
  const lines: Render3DLineSeg[] = [];
  const polylines: Render3DPolyline[] = [];
  const base = getWorkPlaneOrigin(draft.anchorMm, draft.workPlane, draft.depthMm);
  const arm = 18;
  lines.push(
    { start: base, end: { x: base.x + arm, y: base.y, z: base.z }, color: COLOR_X },
    { start: base, end: { x: base.x, y: base.y + arm, z: base.z }, color: COLOR_Y },
    { start: base, end: { x: base.x, y: base.y, z: base.z + arm }, color: COLOR_Z },
  );
  const hover = draft.hoverMm;
  if (hover) {
    if (Math.abs(hover.z) > 0.05) {
      lines.push({ start: hover, end: { x: hover.x, y: hover.y, z: 0 }, color: COLOR_DROP });
    }
    const lastPending = draft.pendingPoints[draft.pendingPoints.length - 1];
    if (activeToolId === 'sketch.line' && lastPending) {
      lines.push({ start: lastPending.pos, end: hover, color: COLOR_ACCENT });
    } else if (activeToolId === 'sketch.arc' && draft.pendingPoints.length === 2) {
      const p0 = draft.pendingPoints[0];
      const p1 = draft.pendingPoints[1];
      if (p0 && p1) {
        polylines.push({
          points: sampleArc3DPoints(p0.pos, p1.pos, hover, 20),
          closed: false,
          color: COLOR_ACCENT,
        });
      }
    } else if (activeToolId === 'sketch.spline' && draft.pendingPoints.length >= 1) {
      const ctrl = [...draft.pendingPoints.map((p) => p.pos), hover];
      polylines.push({
        points: sampleSpline3DPoints(ctrl, { mode: 'through' }),
        closed: false,
        color: COLOR_ACCENT,
      });
    }
  }
  return { lines, polylines };
}

/** Creates commands to insert (or reuse) a single 3D sketch point. */
export function buildAddPoint3DCommands(args: {
  readonly sketch: SketchNode;
  readonly pointMm: Vec3Mm;
  readonly snapPointId?: NodeId | null | undefined;
  readonly nextId: () => NodeId;
}): { readonly pointId: NodeId; readonly commands: readonly Command[] } {
  if (args.snapPointId && args.sketch.entities[args.snapPointId]?.kind === 'point') {
    return { pointId: args.snapPointId, commands: [] };
  }
  const id = args.nextId();
  return {
    pointId: id,
    commands: [
      addSketchEntitiesCommand(args.sketch.id, [
        {
          kind: 'point',
          id,
          xMm: args.pointMm.x,
          yMm: args.pointMm.y,
          zMm: args.pointMm.z,
          construction: false,
        },
      ]),
    ],
  };
}

/** Creates commands to append a 3D line segment between an anchor point ID and target position. */
export function buildAddLine3DCommands(args: {
  readonly sketch: SketchNode;
  readonly startPointId: NodeId;
  readonly endMm: Vec3Mm;
  readonly snapEndPointId?: NodeId | null | undefined;
  readonly nextId: () => NodeId;
}): {
  readonly endPointId: NodeId;
  readonly lineId: NodeId;
  readonly commands: readonly Command[];
} {
  const entities: SketchEntity[] = [];
  let endId = args.snapEndPointId ?? null;
  if (!endId || args.sketch.entities[endId]?.kind !== 'point') {
    endId = args.nextId();
    entities.push({
      kind: 'point',
      id: endId,
      xMm: args.endMm.x,
      yMm: args.endMm.y,
      zMm: args.endMm.z,
      construction: false,
    });
  }
  const lineId = args.nextId();
  entities.push({
    kind: 'line',
    id: lineId,
    startPointId: args.startPointId,
    endPointId: endId,
    construction: false,
  });
  return {
    endPointId: endId,
    lineId,
    commands: [addSketchEntitiesCommand(args.sketch.id, entities)],
  };
}

/** Creates commands for a 3-point arc (`start -> mid -> end`) from 3 placed 3D points. */
export function buildAddArc3DCommands(args: {
  readonly sketch: SketchNode;
  readonly pts: readonly { readonly id?: NodeId | undefined; readonly pos: Vec3Mm }[];
  readonly nextId: () => NodeId;
}): {
  readonly arcId: NodeId;
  readonly pointIds: readonly NodeId[];
  readonly commands: readonly Command[];
} {
  const entities: SketchEntity[] = [];
  const pids: NodeId[] = [];
  for (const pt of args.pts) {
    if (pt.id && args.sketch.entities[pt.id]?.kind === 'point') {
      pids.push(pt.id);
    } else {
      const pid = args.nextId();
      pids.push(pid);
      entities.push({
        kind: 'point',
        id: pid,
        xMm: pt.pos.x,
        yMm: pt.pos.y,
        zMm: pt.pos.z,
        construction: false,
      });
    }
  }
  const arcId = args.nextId();
  entities.push({
    kind: 'arc',
    id: arcId,
    startPointId: pids[0] ?? args.nextId(),
    midPointId: pids[1] ?? args.nextId(),
    endPointId: pids[2] ?? args.nextId(),
    construction: false,
  });
  return {
    arcId,
    pointIds: pids,
    commands: [addSketchEntitiesCommand(args.sketch.id, entities)],
  };
}

/** Creates commands for a 3D spline from 2+ placed 3D points. */
export function buildAddSpline3DCommands(args: {
  readonly sketch: SketchNode;
  readonly pts: readonly { readonly id?: NodeId | undefined; readonly pos: Vec3Mm }[];
  readonly nextId: () => NodeId;
}): {
  readonly splineId: NodeId;
  readonly pointIds: readonly NodeId[];
  readonly commands: readonly Command[];
} {
  const entities: SketchEntity[] = [];
  const pids: NodeId[] = [];
  for (const pt of args.pts) {
    if (pt.id && args.sketch.entities[pt.id]?.kind === 'point') {
      pids.push(pt.id);
    } else {
      const pid = args.nextId();
      pids.push(pid);
      entities.push({
        kind: 'point',
        id: pid,
        xMm: pt.pos.x,
        yMm: pt.pos.y,
        zMm: pt.pos.z,
        construction: false,
      });
    }
  }
  const splineId = args.nextId();
  entities.push({
    kind: 'spline',
    id: splineId,
    controlPointIds: pids,
    curveMode: 'through',
    construction: false,
  });
  return {
    splineId,
    pointIds: pids,
    commands: [addSketchEntitiesCommand(args.sketch.id, entities)],
  };
}

/** Adds a 3D constraint and synchronously solves the sketch, emitting one command batch. */
export function build3DConstraintApplyCommands(args: {
  readonly sketch: SketchNode;
  readonly kind: Sketch3DConstraintKind | 'fix' | 'perpendicular';
  readonly pointIds: readonly NodeId[];
  readonly entityIds: readonly NodeId[];
  readonly constraintId: NodeId;
  readonly referencePlane?: Sketch3DPlaneRef | undefined;
}): {
  readonly commands: readonly Command[];
  readonly dof: number;
  readonly ok: boolean;
} {
  const constraint: SketchConstraint = {
    id: args.constraintId,
    kind: args.kind,
    entityIds: args.entityIds.length > 0 ? args.entityIds : args.pointIds,
  };
  const nextConstraints = { ...args.sketch.constraints, [constraint.id]: constraint };
  const solved = solveSketch3D({
    entities: args.sketch.entities,
    constraints: nextConstraints,
    dimensions: args.sketch.dimensions,
    referencePlane: args.referencePlane,
  });
  const commands: Command[] = [addSketchConstraintCommand(args.sketch.id, constraint)];
  if (Object.keys(solved.positions).length > 0) {
    commands.push(updateSketchPoints3DCommand(args.sketch.id, solved.positions));
  }
  return { commands, dof: solved.dof, ok: solved.ok };
}
