import type { NodeId } from './ids';
import type {
  BaseNode,
  FacePlaneSource,
  FeatureBase,
  PatternBaseAxis,
  PatternDirection,
  PatternDistanceMode,
  PatternResultMode,
  PlaneSource,
  Vec3,
  Vec3Mm,
} from './types';

export type ShellDirection = 'inside' | 'outside';

/** Hollows a solid body with wall thickness and optional open faces (`solid-12-shell-panel`). */
export type ShellFeature = FeatureBase & {
  readonly kind: 'shell';
  readonly bodyId: NodeId;
  readonly thicknessMm: number;
  readonly direction: ShellDirection;
  readonly openFaces: readonly FacePlaneSource[];
};

/** Applies a taper angle to selected/side faces relative to a neutral plane (`solid-13-draft-panel`). */
export type DraftFeature = FeatureBase & {
  readonly kind: 'draft';
  readonly bodyId: NodeId;
  readonly angleDeg: number;
  readonly neutralPlane: NodeId;
  readonly pullSign?: 1 | -1 | undefined;
  readonly faces: readonly FacePlaneSource[];
};

export type SolidOpCombineMode = 'new-body' | 'join' | 'cut';

/** Analytical helical spine parameters for real OCCT thread & helix sweeps. */
export type SweepHelixSpec = {
  readonly pitchMm: number;
  readonly heightMm: number;
  readonly radiusMm: number;
  readonly centerMm: { readonly x: number; readonly y: number; readonly z: number };
  readonly axis: { readonly x: number; readonly y: number; readonly z: number };
  readonly leftHand?: boolean | undefined;
  readonly starts?: number | undefined;
  readonly trimRangeMm?:
    | {
        readonly minAxialMm: number;
        readonly maxAxialMm: number;
        readonly outerRadiusMm: number;
      }
    | undefined;
  readonly startChamferMm?: number | undefined;
  readonly endChamferMm?: number | undefined;
  readonly chamferAngleDeg?: number | undefined;
  readonly chamferOuterRadiusMm?: number | undefined;
};

/** Sweeps a closed sketch profile along a guide/path sketch (`solid-14-sweep-panel`). */
export type SweepFeature = FeatureBase & {
  readonly kind: 'sweep';
  readonly profileSketchId: NodeId;
  readonly pathSketchId: NodeId;
  readonly helix?: SweepHelixSpec | undefined;
  readonly operation: SolidOpCombineMode;
  readonly targetBodyIds?: readonly NodeId[] | undefined;
};

/** Lofts a solid across 2+ ordered sketch profiles (`solid-15-loft-panel`). */
export type LoftFeature = FeatureBase & {
  readonly kind: 'loft';
  readonly profileSketchIds: readonly NodeId[];
  readonly ruled: boolean;
  readonly operation: SolidOpCombineMode;
  readonly targetBodyIds?: readonly NodeId[] | undefined;
};

export type PatternTargetKind = 'bodies' | 'features';

export type PatternArrangement = 'linear' | 'grid' | 'circular';

export type PatternAngleMode = 'total' | 'spacing';

export type PatternCircularCenterMode = 'body-center' | 'world-origin' | 'custom';

export type PatternCircularAxis =
  | CircularPatternAxis
  | {
      readonly kind: 'point-normal';
      readonly originMm: Vec3Mm;
      readonly dir: Vec3;
      readonly label?: string | undefined;
    };

export type LinearPatternExtraFields = {
  readonly targetKind?: PatternTargetKind | undefined;
  readonly featureIds?: readonly NodeId[] | undefined;
  readonly arrangement?: PatternArrangement | undefined;
  readonly direction2?: PatternDirection | undefined;
  readonly count2?: number | undefined;
  readonly distanceMode2?: PatternDistanceMode | undefined;
  readonly distance2Mm?: number | undefined;
  readonly circularAxis?: PatternCircularAxis | undefined;
  readonly totalAngleDeg?: number | undefined;
  readonly angleMode?: PatternAngleMode | undefined;
  readonly centerMm?: Vec3Mm | undefined;
  readonly centerMode?: PatternCircularCenterMode | undefined;
};

export type CircularPatternAxis =
  | { readonly kind: 'base'; readonly axis: PatternBaseAxis }
  | { readonly kind: 'axis-node'; readonly axisId: NodeId };

/** Circular pattern of a body around an X/Y/Z or construction axis (`solid-16-circular-pattern`). */
export type CircularPatternFeature = FeatureBase & {
  readonly kind: 'circular-pattern';
  readonly bodyId: NodeId;
  readonly axis: CircularPatternAxis;
  readonly count: number;
  readonly totalAngleDeg: number;
  readonly result: PatternResultMode;
};

export type MirrorBodyPlane =
  | { readonly kind: 'base'; readonly plane: 'XY' | 'XZ' | 'YZ' }
  | { readonly kind: 'plane-node'; readonly planeId: NodeId };

export type MirrorBodyResultMode = 'join' | 'new-body';

/** Mirrors a solid body across a base or construction plane (`solid-17-mirror-body`). */
export type MirrorBodyFeature = FeatureBase & {
  readonly kind: 'mirror-body';
  readonly bodyId: NodeId;
  readonly plane: MirrorBodyPlane;
  readonly result: MirrorBodyResultMode;
};

export type DirectEditMode = 'push-pull' | 'move-face';

/** Direct face Push/Pull or Move face edit referencing a feature+role face (`direct-edit-01`). */
export type DirectEditFeature = FeatureBase & {
  readonly kind: 'direct-edit';
  readonly bodyId: NodeId;
  readonly mode: DirectEditMode;
  readonly face: FacePlaneSource;
  readonly distanceMm: number;
  readonly deltaMm?: Vec3Mm | undefined;
};

export type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp';

export type ImagePlacement = {
  readonly planeSource: PlaneSource;
  readonly originMm: Vec3Mm;
  readonly rotationDeg: number;
  readonly offsetMm: number;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly fixedPlacement?: boolean | undefined;
};

export type ImageNode = BaseNode & {
  readonly kind: 'image';
  readonly fileName: string;
  readonly mime: ImageMime;
  readonly byteLength: number;
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  readonly mmPerPixel: number | null;
  readonly placement: ImagePlacement;
  readonly opacity: number;
};
