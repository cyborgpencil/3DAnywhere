import {
  addPlaneCommand,
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createSketchCommand,
  upsertScanReFeatureCommand,
  type Command,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type SketchConstraint,
  type SketchDimension,
  type SketchEntity,
  type Vec2Mm,
} from '@3da/core';
import type { Fitted2DSketchResult, FittedCurveSegment } from './scanSketchFit';
import type { ScanSliceFrame } from './scanTypes';

function appendSegmentEntities(
  sketchId: NodeId,
  seg: FittedCurveSegment,
  nextId: IdGenerator,
  cmds: Command[],
  pointCache: Map<string, NodeId>,
): NodeId | null {
  const ptKey = (p: Vec2Mm) =>
    `${(Math.round(p.x * 100) / 100).toFixed(2)},${(Math.round(p.y * 100) / 100).toFixed(2)}`;
  const getOrAddPt = (p: Vec2Mm): NodeId => {
    const key = ptKey(p);
    const hit = pointCache.get(key);
    if (hit) return hit;
    const id = nextId();
    pointCache.set(key, id);
    cmds.push(
      addSketchEntityCommand(sketchId, {
        id,
        kind: 'point',
        xMm: p.x,
        yMm: p.y,
        construction: false,
      }),
    );
    return id;
  };
  if (seg.kind === 'circle') {
    const id = nextId();
    const ent: SketchEntity = {
      id,
      kind: 'circle',
      centerPointId: getOrAddPt(seg.center),
      diameterMm: seg.radiusMm * 2,
      construction: false,
    };
    cmds.push(addSketchEntityCommand(sketchId, ent));
    return id;
  }
  if (seg.kind === 'line') {
    const id = nextId();
    cmds.push(
      addSketchEntityCommand(sketchId, {
        id,
        kind: 'line',
        startPointId: getOrAddPt(seg.a),
        endPointId: getOrAddPt(seg.b),
        construction: false,
      }),
    );
    return id;
  }
  if (seg.kind === 'arc') {
    const id = nextId();
    cmds.push(
      addSketchEntityCommand(sketchId, {
        id,
        kind: 'arc',
        startPointId: getOrAddPt(seg.start),
        midPointId: getOrAddPt(seg.mid),
        endPointId: getOrAddPt(seg.end),
        construction: false,
      }),
    );
    return id;
  }
  const id = nextId();
  cmds.push(
    addSketchEntityCommand(sketchId, {
      id,
      kind: 'spline',
      controlPointIds: seg.controlPoints.map((p) => getOrAddPt(p)),
      curveMode: 'through',
      construction: false,
    }),
  );
  return id;
}

function appendPolygonLoopEntities(
  sketchId: NodeId,
  loops: readonly (readonly Vec2Mm[])[],
  nextId: IdGenerator,
  cmds: Command[],
): void {
  for (const loop of loops) {
    if (loop.length < 3) continue;
    const ptIds = loop.map((p) => {
      const id = nextId();
      cmds.push(
        addSketchEntityCommand(sketchId, {
          id,
          kind: 'point',
          xMm: p.x,
          yMm: p.y,
          construction: false,
        }),
      );
      return id;
    });
    for (let i = 0; i < ptIds.length; i += 1) {
      const a = ptIds[i];
      const b = ptIds[(i + 1) % ptIds.length];
      if (!a || !b) continue;
      cmds.push(
        addSketchEntityCommand(sketchId, {
          id: nextId(),
          kind: 'line',
          startPointId: a,
          endPointId: b,
          construction: false,
        }),
      );
    }
  }
}

function appendFitConstraintsAndDims(
  sketchId: NodeId,
  fit: Fitted2DSketchResult,
  entityIds: readonly (NodeId | null)[],
  nextId: IdGenerator,
  cmds: Command[],
): void {
  for (const ch of fit.constraintHints) {
    const ids = ch.segIndices
      .map((idx) => entityIds[idx])
      .filter((id): id is NodeId => Boolean(id));
    if (ids.length === 0) continue;
    const constraint: SketchConstraint = { id: nextId(), kind: ch.kind, entityIds: ids };
    cmds.push(addSketchConstraintCommand(sketchId, constraint));
  }
  for (const dh of fit.dimensionHints) {
    const entId = entityIds[dh.segIndex];
    if (!entId) continue;
    const dim: SketchDimension = {
      id: nextId(),
      kind: dh.kind,
      entityIds: [entId],
      value: Number(dh.value.toFixed(4)),
      locked: false,
      reference: true,
      labelOffsetMm: { x: 4, y: 4 },
    };
    cmds.push(addSketchDimensionCommand(sketchId, dim));
  }
}

/**
 * Creates a native Parts `PlaneNode` + `SketchNode` containing fitted entities, constraints,
 * dimensions, and optional offset/wall polygons (linked via `scan-fitted-sketch` in `scanRe`).
 */
export function buildFittedSketchCommands(
  doc: ProjectDocument,
  frame: ScanSliceFrame,
  fit: Fitted2DSketchResult,
  offsetLoops2D: readonly (readonly Vec2Mm[])[],
  nextId: IdGenerator,
  name = 'Fitted Scan Sketch',
  link?: {
    readonly scanId: NodeId;
    readonly offsetMm?: number | undefined;
    readonly wallMm?: number | undefined;
  },
): { readonly commands: readonly Command[]; readonly sketchId: NodeId; readonly planeId: NodeId } {
  const planeId = nextId();
  const sketchId = nextId();
  const cmds: Command[] = [
    addPlaneCommand({
      id: planeId,
      kind: 'plane',
      name: `${name} Plane`,
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      originMm: frame.originMm,
      normal: frame.normal,
      xAxis: frame.xAxis,
      source: { kind: 'free' },
      fixedPlacement: true,
    }),
    createSketchCommand({
      id: sketchId,
      name,
      parentId: doc.activeComponentId,
      planeId,
      activate: true,
    }),
  ];
  if (offsetLoops2D.length > 0) {
    appendPolygonLoopEntities(sketchId, offsetLoops2D, nextId, cmds);
  } else {
    const pointCache = new Map<string, NodeId>();
    const entityIds = fit.segments.map((seg) =>
      appendSegmentEntities(sketchId, seg, nextId, cmds, pointCache),
    );
    appendFitConstraintsAndDims(sketchId, fit, entityIds, nextId, cmds);
  }
  if (link) {
    cmds.push(
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-fitted-sketch',
        name,
        scanId: link.scanId,
        suppressed: false,
        params: {
          planeId,
          sketchId,
          offsetMm: link.offsetMm ?? 0,
          wallMm: link.wallMm ?? 0,
          rmsErrorMm: Number(fit.rmsErrorMm.toFixed(4)),
        },
      }),
    );
  }
  return { commands: cmds, sketchId, planeId };
}
