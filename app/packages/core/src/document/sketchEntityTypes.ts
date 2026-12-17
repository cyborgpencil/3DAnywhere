import type { NodeId } from './ids';
import type { Sketch3DConstraintKind, Sketch3DDimensionKind } from './sketch3dTypes';
import type { ProjectedFrom } from './topoTypes';
import type { Vec2Mm } from './types';

export type SketchPointEntity = {
  readonly id: NodeId;
  readonly kind: 'point';
  readonly xMm: number;
  readonly yMm: number;
  readonly zMm?: number | undefined;
  readonly construction: boolean;
  readonly reference?: boolean | undefined;
  /** Set on linked projections (locked references that follow a body edge). */
  readonly projectedFrom?: ProjectedFrom | undefined;
  readonly layerId?: NodeId | undefined;
};

export type SketchLineEntity = {
  readonly id: NodeId;
  readonly kind: 'line';
  readonly startPointId: NodeId;
  readonly endPointId: NodeId;
  readonly construction: boolean;
  readonly reference?: boolean | undefined;
  /** Set on linked projections (locked references that follow a body edge). */
  readonly projectedFrom?: ProjectedFrom | undefined;
  readonly layerId?: NodeId | undefined;
};

export type SketchCircleEntity = {
  readonly id: NodeId;
  readonly kind: 'circle';
  readonly centerPointId: NodeId;
  readonly diameterMm: number;
  readonly construction: boolean;
  readonly reference?: boolean | undefined;
  readonly layerId?: NodeId | undefined;
};

export type SketchArcEntity = {
  readonly id: NodeId;
  readonly kind: 'arc';
  readonly startPointId: NodeId;
  readonly endPointId: NodeId;
  readonly midPointId: NodeId;
  readonly construction: boolean;
  readonly reference?: boolean | undefined;
  readonly layerId?: NodeId | undefined;
};

export type SplineCurveMode = 'through' | 'control';

export type SketchSplineEntity = {
  readonly id: NodeId;
  readonly kind: 'spline';
  readonly controlPointIds: readonly NodeId[];
  readonly construction: boolean;
  readonly curveMode?: SplineCurveMode | undefined;
  readonly reference?: boolean | undefined;
  readonly layerId?: NodeId | undefined;
};

export type SketchEllipseEntity = {
  readonly id: NodeId;
  readonly kind: 'ellipse';
  readonly centerPointId: NodeId;
  readonly majorRadiusMm: number;
  readonly minorRadiusMm: number;
  readonly angleDeg: number;
  readonly construction: boolean;
  readonly reference?: boolean | undefined;
  readonly layerId?: NodeId | undefined;
};

export type SketchEntity =
  | SketchPointEntity
  | SketchLineEntity
  | SketchCircleEntity
  | SketchArcEntity
  | SketchSplineEntity
  | SketchEllipseEntity;

/** True when a sketch entity is a locked reference (a face outline or a linked projection). */
export function isReferenceEntity(entity: SketchEntity | undefined): boolean {
  return entity?.reference === true;
}

/** True for the locked face-outline references of a sketch on a face (not linked projections). */
export function isFaceOutlineReference(entity: SketchEntity | undefined): boolean {
  if (entity?.reference !== true) return false;
  return (entity.kind !== 'point' && entity.kind !== 'line') || entity.projectedFrom === undefined;
}

export type SketchDimensionKind =
  | 'length'
  | 'diameter'
  | 'radius'
  | 'angle'
  | 'distance'
  | 'distance-x'
  | 'distance-y'
  | Sketch3DDimensionKind;

export type SketchDimension = {
  readonly id: NodeId;
  readonly kind: SketchDimensionKind;
  readonly entityIds: readonly NodeId[];
  readonly value: number;
  readonly locked: boolean;
  readonly reference: boolean;
  readonly labelOffsetMm: Vec2Mm;
};

export type SketchConstraintKind =
  | 'coincident'
  | 'horizontal'
  | 'vertical'
  | 'parallel'
  | 'perpendicular'
  | 'tangent'
  | 'concentric'
  | 'equal'
  | 'midpoint'
  | 'symmetric'
  | 'fix'
  | Sketch3DConstraintKind;

export type SketchConstraint = {
  readonly id: NodeId;
  readonly kind: SketchConstraintKind;
  readonly entityIds: readonly NodeId[];
};
