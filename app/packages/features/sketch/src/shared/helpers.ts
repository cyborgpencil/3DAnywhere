import {
  getSketchNode,
  mmToDisplay,
  precisionToDecimals,
  roundToPrecision,
  type NodeId,
  type Point2D,
  type SketchDimension,
  type SketchDimensionKind,
  type SketchNode,
  type SnapQueryOptions,
  type SnapResult,
  type ToolContext,
  type UnitSettings,
  type Vec2Mm,
} from '@3da/core';

/** Returns the currently active SketchNode from ToolContext, if any. */
export function getActiveSketch(ctx: ToolContext): SketchNode | null {
  const doc = ctx.getDocument();
  if (doc.activeSketchId === null) {
    return null;
  }
  return getSketchNode(doc, doc.activeSketchId) ?? null;
}

/** Projects a canvas point onto the active sketch plane and runs snapping. */
export function projectAndSnap(
  ctx: ToolContext,
  point: Point2D,
  options?: SnapQueryOptions,
): { readonly pointMm: Vec2Mm; readonly snap: SnapResult } | null {
  const projected = ctx.projectToSketch(point);
  if (!projected) {
    return null;
  }
  const snap = ctx.snap(projected, options);
  return { pointMm: snap.positionMm, snap };
}

/** Formats a millimetre or degree value according to current unit settings. */
export function formatDimValue(valueMmOrDeg: number, units: UnitSettings, isAngle = false): string {
  if (isAngle) {
    return String(Math.round(valueMmOrDeg * 10) / 10);
  }
  const display = mmToDisplay(valueMmOrDeg, units.displayUnit);
  const rounded = roundToPrecision(display, units.precision);
  return rounded.toFixed(precisionToDecimals(units.precision));
}

/** Builds a locked driving SketchDimension record. */
export function buildLockedDimension(
  id: NodeId,
  kind: SketchDimensionKind,
  entityIds: readonly NodeId[],
  value: number,
  labelOffsetMm: Vec2Mm = { x: 0, y: 6 },
): SketchDimension {
  return {
    id,
    kind,
    entityIds,
    value,
    locked: true,
    reference: false,
    labelOffsetMm,
  };
}
