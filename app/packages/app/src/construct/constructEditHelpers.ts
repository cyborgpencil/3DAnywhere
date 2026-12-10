import {
  findBasePlaneId,
  type AxisNode,
  type DocumentNode,
  type PlaneHingeRef,
  type PlaneNode,
  type PointNode,
  type ProjectDocument,
  type Vec3Mm,
} from '@3da/core';
import type { AddPlaneDraft } from '../../../features/add-plane/src/index';
import type { AddAxisDraft, AddPointDraft } from '../../../features/construct/src/index';
import { buildCircleCenterOptions, buildSketchLineOptions } from './constructHelpers';

/** True when a construction node has user-editable parameters (non-base Plane, Axis, or Point). */
export function isEditableConstructNode(node: DocumentNode | undefined): boolean {
  if (!node) return false;
  if (node.kind === 'plane') {
    return node.source.kind === 'offset' || node.source.kind === 'angle';
  }
  return node.kind === 'axis' || node.kind === 'point';
}

function hingeRefToId(hinge: PlaneHingeRef): string {
  if (hinge.kind === 'base-axis') return `base:${hinge.axis}`;
  if (hinge.kind === 'axis-node') return `axis:${hinge.axisId}`;
  if (hinge.kind === 'line') return `line:${hinge.sketchId}:${hinge.entityId}`;
  return 'base:x';
}

/** Converts an offset or angled construction PlaneNode into an editable AddPlaneDraft. */
export function draftFromPlaneNode(node: PlaneNode, doc: ProjectDocument): AddPlaneDraft | null {
  const defaultFrom = findBasePlaneId(doc, 'XY') ?? '';
  if (node.source.kind === 'offset') {
    return {
      mode: 'offset',
      fromId: node.source.referencePlaneId ?? defaultFrom,
      offsetMm: node.source.offsetMm,
      hingeId: 'base:x',
      angleDeg: 45,
      name: node.name,
    };
  }
  if (node.source.kind === 'angle') {
    return {
      mode: 'angle',
      fromId: node.source.referencePlaneId ?? defaultFrom,
      offsetMm: 0,
      hingeId: hingeRefToId(node.source.hinge),
      angleDeg: node.source.angleDeg,
      name: node.name,
    };
  }
  return null;
}

/** Converts a construction AxisNode into an editable AddAxisDraft. */
export function draftFromAxisNode(node: AxisNode, doc: ProjectDocument): AddAxisDraft {
  const xyId = findBasePlaneId(doc, 'XY') ?? '';
  const xzId = findBasePlaneId(doc, 'XZ') ?? xyId;
  const lines = buildSketchLineOptions(doc);
  const base: AddAxisDraft = {
    method: 'two-points',
    pointA: node.originMm,
    pointB: {
      x: node.originMm.x + node.direction.x * 40,
      y: node.originMm.y + node.direction.y * 40,
      z: node.originMm.z + node.direction.z * 40,
    },
    lineId: lines[0]?.id ?? '',
    cylinderLabel: null,
    planeAId: xyId,
    planeBId: xzId,
    name: node.name,
  };
  const src = node.source;
  if (!src) return base;
  if (src.kind === 'two-points') {
    return { ...base, method: 'two-points', pointA: src.pointA, pointB: src.pointB };
  }
  if (src.kind === 'plane-intersection') {
    return {
      ...base,
      method: 'plane-intersection',
      planeAId: src.planeAId,
      planeBId: src.planeBId,
    };
  }
  if (src.kind === 'line') {
    return { ...base, method: 'line', lineId: `${src.sketchId}:${src.entityId}` };
  }
  return base;
}

/** Converts a construction PointNode into an editable AddPointDraft. */
export function draftFromPointNode(node: PointNode, doc: ProjectDocument): AddPointDraft {
  const xyId = findBasePlaneId(doc, 'XY') ?? '';
  const centers = buildCircleCenterOptions(doc);
  const base: AddPointDraft = {
    method: 'coordinates',
    coords: node.positionMm,
    pointA: { x: 0, y: 0, z: 0 },
    pointB: { x: 20, y: 20, z: 0 },
    centerId: centers[0]?.id ?? '',
    planeId: xyId,
    axisId: 'base:z',
    name: node.name,
  };
  const src = node.source;
  if (!src) return base;
  if (src.kind === 'coordinates') {
    return { ...base, method: 'coordinates', coords: src.positionMm };
  }
  if (src.kind === 'midpoint') {
    return { ...base, method: 'midpoint', pointA: src.pointA, pointB: src.pointB };
  }
  if (src.kind === 'intersection') {
    return {
      ...base,
      method: 'intersection',
      planeId: src.planeId,
      axisId: src.axisId,
    };
  }
  return base;
}

export function axisSourceFromDraft(draft: AddAxisDraft): AxisNode['source'] {
  if (draft.method === 'plane-intersection') {
    return { kind: 'plane-intersection', planeAId: draft.planeAId, planeBId: draft.planeBId };
  }
  if (draft.method === 'line' && draft.lineId.includes(':')) {
    const [sketchId = '', entityId = ''] = draft.lineId.split(':');
    return { kind: 'line', sketchId, entityId };
  }
  return { kind: 'two-points', pointA: draft.pointA, pointB: draft.pointB };
}

export function pointSourceFromDraft(
  draft: AddPointDraft,
  positionMm: Vec3Mm,
): PointNode['source'] {
  if (draft.method === 'midpoint') {
    return { kind: 'midpoint', pointA: draft.pointA, pointB: draft.pointB };
  }
  if (draft.method === 'center') {
    return { kind: 'center', positionMm };
  }
  if (draft.method === 'intersection') {
    return { kind: 'intersection', planeId: draft.planeId, axisId: draft.axisId };
  }
  return { kind: 'coordinates', positionMm };
}
