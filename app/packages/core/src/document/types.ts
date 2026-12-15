import type { UnitSettings } from '../units/units';
import type { CamProjectData } from './camTypes';
import type { NodeId } from './ids';
import type { SketchLayer } from './layers';
import type { MachineExportSettings } from './machineTypes';
import type { BodyGeometryKind, MeshRef, MeshSourceKind } from './meshTypes';
import type { BodyStyle } from './materialTypes';
import type { MotionProjectData } from './motionTypes';
import type { ParametricObjectInstance } from './parametricTypes';
import type { ScanNode } from './scanTypes';
import type { ImageNode } from './solidExtraTypes';
import type { EdgeRef, FacePlaneSource, ProjectedFrom } from './topoTypes';

/**
 * Schema 3 adds `ImageNode`; Schema 4 adds `LinearPatternFeature`; Schema 5 adds `camera`/`free`
 * `PlaneSource`, `ExtrudeFeature.operation`, `RevolveOperation.intersect`, `MoveFeature.rotationDeg`;
 * Schema 6 adds angled/face-offset construction `PlaneSource`, `PlaneNode.fixedPlacement`,
 * `AxisNode.source`, `PointNode`, and `RevolveAxis.kind = 'axis-node'`;
 * Schema 7 (2026-12-08) adds `ShellFeature`, `DraftFeature`, `SweepFeature`, `LoftFeature`,
 * `CircularPatternFeature`, `MirrorBodyFeature`, and `DirectEditFeature`;
 * Schema 8 (2026-12-08) adds `ProjectDocument.cam` (CAM stock/WCS setup, tools, operations);
 * Schema 9 adds `ProjectDocument.bodyStyles`;
 * Schema 10 adds `BridgeFeature`;
 * Schema 11 adds additive CAM v1 multi-setup, materials, holders, 9 WCS, and 2.5D operation types;
 * Schema 12: `ScanNode`; Schema 13: `BodyNode.geometry`/`meshRef`/`sourceKind`;
 * Schema 14: `SketchNode.space` (`'2d'|'3d'`), `SketchPointEntity.zMm`, 3D constraints & `'distance-z'`;
 * Schema 15: additive `TopoSignature` on `FacePlaneSource` & `EdgeRef` for stable topological naming and parametric DAG;
 * Schema 16: `FolderNode.role = '2d'`, `DrawLayerNode`, and `SvgDocumentNode` for unified Draw Mode.
 */
export const CURRENT_SCHEMA_VERSION = 16;

import type { DrawLayerNode, SvgDocumentNode } from './drawTypes';
import type { Sketch3DConstraintKind, Sketch3DDimensionKind, SketchSpace } from './sketch3dTypes';
export * from './drawTypes';
export type { Sketch3DConstraintKind, Sketch3DDimensionKind, SketchSpace };
export { is3DSketch } from './sketch3dTypes';
export * from './camTypes';
export * from './materialTypes';
export * from './meshTypes';
export * from './parametricTypes';
export * from './scanTypes';
export type { ImageMime, ImageNode, ImagePlacement } from './solidExtraTypes';
export type {
  EdgeRef,
  FacePlaneSource,
  ProjectedFrom,
  TopoGeomKind,
  TopoSignature,
} from './topoTypes';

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

export type PlaneHingeRef =
  | { readonly kind: 'base-axis'; readonly axis: 'x' | 'y' | 'z' }
  | { readonly kind: 'axis-node'; readonly axisId: NodeId }
  | { readonly kind: 'line'; readonly sketchId: NodeId; readonly entityId: NodeId }
  | { readonly kind: 'edge'; readonly edge: EdgeRef };

export type PlaneSource =
  | { readonly kind: 'base'; readonly plane: BasePlaneName }
  | {
      readonly kind: 'offset';
      readonly referencePlaneId?: NodeId | undefined;
      readonly face?: FacePlaneSource | undefined;
      readonly offsetMm: number;
    }
  | {
      readonly kind: 'angle';
      readonly referencePlaneId?: NodeId | undefined;
      readonly face?: FacePlaneSource | undefined;
      readonly hinge: PlaneHingeRef;
      readonly angleDeg: number;
    }
  | FacePlaneSource
  | { readonly kind: 'camera' }
  | { readonly kind: 'free' };

export type HoleType = 'simple' | 'counterbore' | 'countersink';

export type HoleDepth = 'through' | number;

export type FeatureStatus = 'ok' | 'warning' | 'failed';

export type ExtrudeDirection = 'positive' | 'negative' | 'symmetric';

export type FeatureBase = {
  readonly id: NodeId;
  readonly name: string;
  readonly suppressed: boolean;
};

export type ExtrudeOperation = 'new-body' | 'join' | 'intersect';

export type ExtrudeFeature = FeatureBase & {
  readonly kind: 'extrude';
  readonly sketchId: NodeId;
  readonly profileId: NodeId | null;
  readonly profileIds?: readonly NodeId[] | undefined;
  readonly curveIds?: readonly NodeId[] | undefined;
  readonly distanceMm: number;
  readonly direction: ExtrudeDirection;
  /** Open-sketch Extrude only: wall thickness in mm (0 or absent = surface). DESIGN.md Â§8. */
  readonly thicknessMm?: number | undefined;
  /** Schema 5+: absent defaults to `'new-body'`; `'join'` or `'intersect'` combine with `targetBodyIds`. */
  readonly operation?: ExtrudeOperation | undefined;
  readonly targetBodyIds?: readonly NodeId[] | undefined;
};

export type CutFeature = FeatureBase & {
  readonly kind: 'cut';
  readonly sketchId: NodeId;
  readonly profileId: NodeId | null;
  readonly profileIds?: readonly NodeId[] | undefined;
  readonly curveIds?: readonly NodeId[] | undefined;
  readonly distanceMm: number;
  readonly direction: ExtrudeDirection;
  readonly thicknessMm?: number | undefined;
  readonly targetBodyIds: readonly NodeId[];
};

/** What a Move feature moves: the target ids follow this kind. */
export type MoveTargetKind = 'solid' | 'sketch' | 'plane' | 'entity';

/**
 * One Move on the timeline. `solid` targets are the feature ids of the shapes the kernel replays
 * the translation on (so suppress, rollback and reorder work); `sketch`, `plane` and `entity` moves
 * are applied to the document by the same command and the row is their record. For `entity`
 * moves `sketchId` names the sketch and `deltaMm` is in that sketch's plane (z is 0).
 */
export type MoveFeature = FeatureBase & {
  readonly kind: 'move';
  readonly targetKind: MoveTargetKind;
  readonly targetIds: readonly NodeId[];
  readonly sketchId?: NodeId | undefined;
  readonly deltaMm: Vec3Mm;
  /** Schema 5+: optional XYZ Euler rotation (degrees) around target bounding-box/plane pivot. */
  readonly rotationDeg?: Vec3 | undefined;
  /** Additive: optional scale factor around target bounding-box/custom pivot (1,1,1 = identity). */
  readonly scale?: Vec3 | undefined;
  /** Additive: optional world-space custom origin/pivot point (mm) for Move/Rotate/Scale. */
  readonly pivotMm?: Vec3Mm | undefined;
};

export type BooleanOperation = 'union' | 'subtract' | 'intersect';

export type BooleanFeature = FeatureBase & {
  readonly kind: 'boolean';
  readonly operation: BooleanOperation;
  readonly targetBodyId: NodeId;
  readonly toolBodyIds: readonly NodeId[];
  readonly keepTools: boolean;
};

export type SplitTool =
  | {
      readonly kind: 'plane';
      readonly plane: BasePlaneName;
      readonly offsetMm: number;
      readonly tiltUDeg?: number | undefined;
      readonly tiltVDeg?: number | undefined;
    }
  | {
      readonly kind: 'face';
      readonly face: FacePlaneSource;
      readonly offsetMm: number;
      readonly tiltUDeg?: number | undefined;
      readonly tiltVDeg?: number | undefined;
    }
  | {
      readonly kind: 'body';
      readonly toolBodyId: NodeId;
    }
  | {
      readonly kind: 'sketch';
      readonly sketchId: NodeId;
      readonly profileIds?: readonly NodeId[] | undefined;
    };

export type SplitKeep = 'both' | 'a' | 'b';

/** Splits one body by a base plane, planar face, or cutting body, keeping both sides (`<id>.A`, `<id>.B`) or one side. */
export type SplitFeature = FeatureBase & {
  readonly kind: 'split';
  readonly bodyId: NodeId;
  readonly tool: SplitTool;
  readonly keep: SplitKeep;
};

export type HoleFeature = FeatureBase & {
  readonly kind: 'hole';
  readonly face: FacePlaneSource;
  /** Optional target body feature id (falls back to `face.featureId` / lineage). */
  readonly targetBodyId?: NodeId | undefined;
  /** Direct face plane fallback when placing holes on curved or untagged faces. */
  readonly facePlane?:
    { readonly originMm: Vec3Mm; readonly normal: Vec3; readonly xAxis: Vec3 } | undefined;
  readonly pointsMm: readonly Vec2Mm[];
  readonly holeType: HoleType;
  readonly diameterMm: number;
  readonly depth: HoleDepth;
  readonly counterboreDiameterMm?: number | undefined;
  readonly counterboreDepthMm?: number | undefined;
  readonly countersinkDiameterMm?: number | undefined;
  readonly countersinkAngleDeg?: number | undefined;
};

export type FilletMode = 'fillet' | 'chamfer';

export type ChamferType = 'equal' | 'two-distances' | 'distance-angle';

export type FilletFeature = FeatureBase & {
  readonly kind: 'fillet';
  readonly mode: FilletMode;
  readonly edges: readonly EdgeRef[];
  readonly radiusMm: number;
  readonly chamferType?: ChamferType | undefined;
  readonly distanceMm?: number | undefined;
  readonly distance2Mm?: number | undefined;
  readonly angleDeg?: number | undefined;
  readonly tangentChain: boolean;
};

export type RevolveBaseAxis = 'x' | 'y' | 'z';

export type RevolveAxis =
  | {
      readonly kind: 'line';
      readonly entityId: NodeId;
      /** Set when the axis line belongs to another (ghosted) sketch than the profile's. */
      readonly sketchId?: NodeId | undefined;
    }
  | { readonly kind: 'axis-node'; readonly axisId: NodeId }
  | { readonly kind: 'base'; readonly axis: RevolveBaseAxis };

export type RevolveAngleMode = 'full' | 'one-side' | 'two-sides';

export type RevolveOperation = 'new-body' | 'join' | 'cut' | 'intersect';

export type RevolveFeature = FeatureBase & {
  readonly kind: 'revolve';
  readonly sketchId: NodeId;
  readonly profileId: NodeId | null;
  /** Picked closed profiles (region ids) of the sketch; absent = every closed profile. */
  readonly profileIds?: readonly NodeId[] | undefined;
  readonly axis: RevolveAxis;
  readonly angleMode: RevolveAngleMode;
  readonly angleDeg: number;
  readonly angle2Deg?: number | undefined;
  readonly flip: boolean;
  readonly operation: RevolveOperation;
  readonly targetBodyIds?: readonly NodeId[] | undefined;
};

export type PatternBaseAxis = 'x' | 'y' | 'z';

import type {
  CircularPatternFeature,
  DirectEditFeature,
  DraftFeature,
  LinearPatternExtraFields,
  LoftFeature,
  MirrorBodyFeature,
  ShellFeature,
  SweepFeature,
} from './solidExtraTypes';

export type PatternDirection =
  | {
      readonly kind: 'base';
      readonly axis: PatternBaseAxis;
      readonly flip?: boolean | undefined;
    }
  | {
      readonly kind: 'vector';
      readonly dir: Vec3;
      readonly label?: string | undefined;
    };

export type PatternDistanceMode = 'spacing' | 'total';

export type PatternResultMode = 'join' | 'new-bodies';

/** Linear, Grid, or Circular pattern of a body or upstream Part features (`solid-08-linear-pattern`, `feature-array`). */
export type LinearPatternFeature = FeatureBase &
  LinearPatternExtraFields & {
    readonly kind: 'linear-pattern';
    readonly bodyId: NodeId;
    readonly direction: PatternDirection;
    readonly count: number;
    readonly distanceMode: PatternDistanceMode;
    readonly distanceMm: number;
    readonly result: PatternResultMode;
  };

export type {
  CircularPatternAxis,
  CircularPatternFeature,
  DirectEditFeature,
  DirectEditMode,
  DraftFeature,
  LoftFeature,
  MirrorBodyFeature,
  MirrorBodyPlane,
  MirrorBodyResultMode,
  PatternAngleMode,
  PatternArrangement,
  PatternCircularAxis,
  PatternCircularCenterMode,
  PatternTargetKind,
  ShellDirection,
  ShellFeature,
  SolidOpCombineMode,
  SweepFeature,
  SweepHelixSpec,
} from './solidExtraTypes';
import type { BridgeFeature } from './bridgeTypes';

/** Features that build geometry from a sketch (the kernel extrudes, cuts, or revolves them). */
export type GeometryFeature = ExtrudeFeature | CutFeature | RevolveFeature;

export type Feature =
  | GeometryFeature
  | MoveFeature
  | BooleanFeature
  | SplitFeature
  | HoleFeature
  | FilletFeature
  | LinearPatternFeature
  | ShellFeature
  | DraftFeature
  | SweepFeature
  | LoftFeature
  | CircularPatternFeature
  | MirrorBodyFeature
  | DirectEditFeature
  | BridgeFeature;

export type RollbackTarget =
  | { readonly mode: 'end' }
  | { readonly mode: 'start' }
  | { readonly mode: 'after'; readonly featureId: NodeId };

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
  readonly role?: 'images' | '2d' | undefined;
  readonly childIds: readonly NodeId[];
};

export type PlaneNode = BaseNode & {
  readonly kind: 'plane';
  readonly originMm: Vec3Mm;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly source: PlaneSource;
  readonly fixedPlacement?: boolean | undefined;
};

export type ConstructionAxisSource =
  | { readonly kind: 'two-points'; readonly pointA: Vec3Mm; readonly pointB: Vec3Mm }
  | { readonly kind: 'line'; readonly sketchId: NodeId; readonly entityId: NodeId }
  | { readonly kind: 'edge'; readonly edge: EdgeRef }
  | { readonly kind: 'cylinder'; readonly featureId: NodeId; readonly role: string }
  | { readonly kind: 'plane-intersection'; readonly planeAId: NodeId; readonly planeBId: NodeId };

export type AxisNode = BaseNode & {
  readonly kind: 'axis';
  readonly originMm: Vec3Mm;
  readonly direction: Vec3;
  readonly source?: ConstructionAxisSource | undefined;
};

export type ConstructionPointSource =
  | { readonly kind: 'coordinates'; readonly positionMm: Vec3Mm }
  | { readonly kind: 'midpoint'; readonly pointA: Vec3Mm; readonly pointB: Vec3Mm }
  | { readonly kind: 'center'; readonly positionMm: Vec3Mm }
  | { readonly kind: 'intersection'; readonly planeId: NodeId; readonly axisId: NodeId };

export type PointNode = BaseNode & {
  readonly kind: 'point';
  readonly positionMm: Vec3Mm;
  readonly source?: ConstructionPointSource | undefined;
};

export type BodyNode = BaseNode & {
  readonly kind: 'body';
  readonly sourceFeatureId: NodeId | null;
  /** `undefined` means a parametric B-rep solid; `'mesh'` is an editable polygon mesh. */
  readonly geometry?: BodyGeometryKind | undefined;
  /** Version pointer of the mesh payload stored outside the document (mesh bodies only). */
  readonly meshRef?: MeshRef | undefined;
  readonly sourceKind?: MeshSourceKind | undefined;
};

export type SketchNode = BaseNode & {
  readonly kind: 'sketch';
  readonly planeId: NodeId;
  readonly space?: SketchSpace | undefined;
  readonly layers?: readonly SketchLayer[] | undefined;
  readonly activeLayerId?: NodeId | undefined;
  readonly entities: Readonly<Record<NodeId, SketchEntity>>;
  readonly dimensions: Readonly<Record<NodeId, SketchDimension>>;
  readonly constraints: Readonly<Record<NodeId, SketchConstraint>>;
};

export type DocumentNode =
  | AssemblyNode
  | ComponentNode
  | FolderNode
  | PlaneNode
  | AxisNode
  | PointNode
  | BodyNode
  | SketchNode
  | ImageNode
  | ScanNode
  | DrawLayerNode
  | SvgDocumentNode;

export type ContainerNode =
  AssemblyNode | ComponentNode | FolderNode | DrawLayerNode | SvgDocumentNode;

export type ProjectDocument = {
  readonly schemaVersion: number;
  readonly id: NodeId;
  readonly name: string;
  readonly units: UnitSettings;
  readonly rootAssemblyId: NodeId;
  readonly activeComponentId: NodeId;
  readonly activeSketchId: NodeId | null;
  readonly nodes: Readonly<Record<NodeId, DocumentNode>>;
  readonly machineExport?: MachineExportSettings | undefined;
  readonly cam?: CamProjectData | undefined;
  /** Motion Mode joints and keyframes (optional, additive; design/motion/). */
  readonly motion?: MotionProjectData | undefined;
  readonly bodyStyles?: Readonly<Record<NodeId, BodyStyle>> | undefined;
  /** Optional generated parametric addon instances (additive, schema 13 compatible). */
  readonly parametricObjects?: readonly ParametricObjectInstance[] | undefined;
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
