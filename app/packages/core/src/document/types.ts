import type { UnitSettings } from '../units/units';
import type { NodeId } from './ids';

export const CURRENT_SCHEMA_VERSION = 1;

export type Vec2Mm = {
  readonly x: number;
  readonly y: number;
};

export type Vec3Mm = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
};

export type Vec3 = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
};

export type BasePlaneName = 'XY' | 'XZ' | 'YZ';

export type PlaneSource =
  | { readonly kind: 'base'; readonly plane: BasePlaneName }
  | {
      readonly kind: 'offset';
      readonly referencePlaneId: NodeId;
      readonly offsetMm: number;
    }
  | { readonly kind: 'face'; readonly featureId: NodeId; readonly role: string };

export type FeatureStatus = 'ok' | 'warning' | 'failed';

export type ExtrudeDirection = 'positive' | 'negative' | 'symmetric';

export type FeatureBase = {
  readonly id: NodeId;
  readonly name: string;
  readonly suppressed: boolean;
};

export type ExtrudeFeature = FeatureBase & {
  readonly kind: 'extrude';
  readonly sketchId: NodeId;
  readonly profileId: NodeId | null;
  readonly distanceMm: number;
  readonly direction: ExtrudeDirection;
  /** Open-sketch Extrude only: wall thickness in mm (0 or absent = surface). DESIGN.md §8. */
  readonly thicknessMm?: number | undefined;
};

export type CutFeature = FeatureBase & {
  readonly kind: 'cut';
  readonly sketchId: NodeId;
  readonly profileId: NodeId | null;
  readonly distanceMm: number;
  readonly direction: ExtrudeDirection;
  readonly thicknessMm?: number | undefined;
  readonly targetBodyIds: readonly NodeId[];
};

export type MoveFeature = FeatureBase & {
  readonly kind: 'move';
  readonly targetBodyIds: readonly NodeId[];
  readonly deltaMm: Vec3Mm;
};

export type Feature = ExtrudeFeature | CutFeature | MoveFeature;

export type RollbackTarget =
  | { readonly mode: 'end' }
  | { readonly mode: 'start' }
  | { readonly mode: 'after'; readonly featureId: NodeId };

export type SketchPointEntity = {
  readonly id: NodeId;
  readonly kind: 'point';
  readonly xMm: number;
  readonly yMm: number;
  readonly construction: boolean;
};

export type SketchLineEntity = {
  readonly id: NodeId;
  readonly kind: 'line';
  readonly startPointId: NodeId;
  readonly endPointId: NodeId;
  readonly construction: boolean;
};

export type SketchCircleEntity = {
  readonly id: NodeId;
  readonly kind: 'circle';
  readonly centerPointId: NodeId;
  readonly diameterMm: number;
  readonly construction: boolean;
};

export type SketchArcEntity = {
  readonly id: NodeId;
  readonly kind: 'arc';
  readonly startPointId: NodeId;
  readonly endPointId: NodeId;
  readonly midPointId: NodeId;
  readonly construction: boolean;
};

export type SketchSplineEntity = {
  readonly id: NodeId;
  readonly kind: 'spline';
  readonly controlPointIds: readonly NodeId[];
  readonly construction: boolean;
};

export type SketchEntity =
  SketchPointEntity | SketchLineEntity | SketchCircleEntity | SketchArcEntity | SketchSplineEntity;

export type SketchDimensionKind =
  'length' | 'diameter' | 'radius' | 'angle' | 'distance' | 'distance-x' | 'distance-y';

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
  | 'fix';

export type SketchConstraint = {
  readonly id: NodeId;
  readonly kind: SketchConstraintKind;
  readonly entityIds: readonly NodeId[];
};

export type BaseNode = {
  readonly id: NodeId;
  readonly name: string;
  readonly parentId: NodeId | null;
  readonly visible: boolean;
  readonly locked: boolean;
};

export type AssemblyNode = BaseNode & {
  readonly kind: 'assembly';
  readonly childIds: readonly NodeId[];
};

export type ComponentNode = BaseNode & {
  readonly kind: 'component';
  readonly childIds: readonly NodeId[];
  readonly features: readonly Feature[];
  readonly rollback: RollbackTarget;
};

export type FolderNode = BaseNode & {
  readonly kind: 'folder';
  readonly childIds: readonly NodeId[];
};

export type PlaneNode = BaseNode & {
  readonly kind: 'plane';
  readonly originMm: Vec3Mm;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly source: PlaneSource;
};

export type AxisNode = BaseNode & {
  readonly kind: 'axis';
  readonly originMm: Vec3Mm;
  readonly direction: Vec3;
};

export type BodyNode = BaseNode & {
  readonly kind: 'body';
  readonly sourceFeatureId: NodeId | null;
};

export type SketchNode = BaseNode & {
  readonly kind: 'sketch';
  readonly planeId: NodeId;
  readonly entities: Readonly<Record<NodeId, SketchEntity>>;
  readonly dimensions: Readonly<Record<NodeId, SketchDimension>>;
  readonly constraints: Readonly<Record<NodeId, SketchConstraint>>;
};

export type DocumentNode =
  AssemblyNode | ComponentNode | FolderNode | PlaneNode | AxisNode | BodyNode | SketchNode;

export type ContainerNode = AssemblyNode | ComponentNode | FolderNode;

export type ProjectDocument = {
  readonly schemaVersion: number;
  readonly id: NodeId;
  readonly name: string;
  readonly units: UnitSettings;
  readonly rootAssemblyId: NodeId;
  readonly activeComponentId: NodeId;
  readonly activeSketchId: NodeId | null;
  readonly nodes: Readonly<Record<NodeId, DocumentNode>>;
};

export type CameraProjection = 'orthographic' | 'perspective';

/** Ephemeral camera/view state kept separate from ProjectDocument and undo history. */
export type CameraState = {
  readonly position: Vec3;
  readonly target: Vec3;
  readonly up: Vec3;
  readonly projection: CameraProjection;
  readonly zoom: number;
};
