import type { NodeId, PlaneSource, Vec3, Vec3Mm } from '@3da/core';

export type FacePlane = {
  readonly originMm: Vec3Mm;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
};

export type FacePlaneSource = Extract<PlaneSource, { readonly kind: 'face' }>;

export type TaggedFaceRecord = {
  readonly featureId: NodeId;
  readonly role: string;
  readonly plane: FacePlane;
};

export type FeatureTaggedFaces = {
  readonly featureId: NodeId;
  readonly skipped: boolean;
  readonly taggedFaces?:
    | readonly {
        readonly role: string;
        readonly plane: FacePlane;
        readonly sourceFeatureId?: NodeId | undefined;
      }[]
    | undefined;
};

export type BuiltFaceShape = {
  readonly featureId: NodeId | null;
  readonly faces?:
    | readonly {
        readonly role?: string | undefined;
        readonly sourceFeatureId?: NodeId | undefined;
        readonly planar?: boolean | undefined;
        readonly plane?: FacePlane | undefined;
      }[]
    | undefined;
};

export type BuiltFaceResults = {
  readonly featureReports: readonly FeatureTaggedFaces[];
  readonly shapes?: readonly BuiltFaceShape[] | undefined;
};

export type FaceMatchResult = {
  readonly featureId: NodeId;
  readonly role: string;
  readonly plane: FacePlane;
};

export type FacePlaneBrokenReason =
  'missing-feature' | 'suppressed-feature' | 'rolled-back-feature' | 'not-built' | 'missing-role';

export type ResolvedFacePlane =
  | { readonly ok: true; readonly plane: FacePlane }
  | {
      readonly ok: false;
      readonly reason: FacePlaneBrokenReason;
      readonly message: string;
    };

export type PickedSolidFaceGroup = {
  readonly start: number;
  readonly count: number;
  readonly faceId: number;
  readonly role?: string | undefined;
  readonly planar?: boolean | undefined;
  readonly plane?: FacePlane | undefined;
};

export type PickedSolidMesh = {
  readonly handleId: string;
  readonly featureId: NodeId | null;
  readonly mesh: {
    readonly positionsMm: Float32Array;
    readonly indices: Uint32Array;
    readonly triangleCount: number;
    readonly faceGroups?: readonly PickedSolidFaceGroup[] | undefined;
  };
};

export type PickedSolidRef = {
  readonly kind: 'body' | 'face' | 'edge' | 'vertex' | 'sketch';
  readonly handleId: string;
  readonly faceId?: number | undefined;
  readonly edgeId?: number | undefined;
  readonly sketchId?: NodeId | undefined;
};

export type SelectedFaceEvaluation =
  | {
      readonly ok: true;
      readonly label: string;
      readonly featureId: NodeId;
      readonly role: string;
      readonly plane: FacePlane;
    }
  | {
      readonly ok: false;
      readonly reason: string;
    };
