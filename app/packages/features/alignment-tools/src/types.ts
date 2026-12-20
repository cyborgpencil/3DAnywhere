import type { NodeId, Vec3, Vec3Mm } from '@3da/core';

export type AlignEntityKind = 'body' | 'face' | 'edge' | 'vertex';

export type AlignBoundingBoxMm = {
  readonly min: Vec3Mm;
  readonly max: Vec3Mm;
};

export type AlignEntityRef = {
  readonly kind: AlignEntityKind;
  readonly handleId: string;
  readonly bodyFeatureId: NodeId | null;
  readonly bodyLabel: string;
  readonly elementLabel: string;
  readonly bbox: AlignBoundingBoxMm;
  readonly pivotMm: Vec3Mm;
  readonly pointMm: Vec3Mm;
  readonly edgeStartMm?: Vec3Mm | undefined;
  readonly edgeEndMm?: Vec3Mm | undefined;
  readonly edgeDir?: Vec3 | undefined;
  readonly faceOriginMm?: Vec3Mm | undefined;
  readonly faceNormal?: Vec3 | undefined;
};

export type AlignMode = 'edge-to-edge' | 'face-to-face' | 'vertex-to-target' | 'body-to-body';

export type AlignAxisSlot = 'none' | 'min' | 'center' | 'max';

export type AlignOptions = {
  readonly matchAngle: boolean;
  readonly flip: boolean;
  readonly offsetMm: number;
  readonly bodyX: AlignAxisSlot;
  readonly bodyY: AlignAxisSlot;
  readonly bodyZ: AlignAxisSlot;
};

export type AlignFailureReason = 'incomplete' | 'same-body' | 'degenerate';

export type AlignComputeSuccess = {
  readonly ok: true;
  readonly mode: AlignMode;
  readonly deltaMm: Vec3Mm;
  readonly rotationDeg?: Vec3 | undefined;
  readonly pivotMm: Vec3Mm;
  readonly guideFromMm: Vec3Mm;
  readonly guideToMm: Vec3Mm;
  readonly summary: string;
};

export type AlignComputeFailure = {
  readonly ok: false;
  readonly reason: AlignFailureReason;
  readonly message: string;
};

export type AlignComputeResult = AlignComputeSuccess | AlignComputeFailure;

export type AlignMultiBodyStep = {
  readonly entity: AlignEntityRef;
  readonly result: AlignComputeSuccess;
};

export type AlignSelectionInput = {
  readonly kind: 'body' | 'face' | 'edge' | 'vertex' | 'sketch';
  readonly handleId: string;
  readonly faceId?: number | undefined;
  readonly edgeId?: number | undefined;
  readonly vertexId?: number | undefined;
  readonly pointMm?: Vec3Mm | undefined;
};

export type AlignMeshFaceGroup = {
  readonly start: number;
  readonly count: number;
  readonly faceId: number;
};

export type AlignMeshEdgeGroup = {
  readonly start: number;
  readonly count: number;
  readonly edgeId: number;
};

export type AlignSolidMeshInput = {
  readonly positionsMm: Float32Array;
  readonly indices: Uint32Array;
  readonly faceGroups?: readonly AlignMeshFaceGroup[] | undefined;
  readonly edgePositionsMm?: Float32Array | undefined;
  readonly edgeGroups?: readonly AlignMeshEdgeGroup[] | undefined;
};

export type AlignSolidInput = {
  readonly handleId: string;
  readonly featureId: NodeId | null;
  readonly bodyId?: NodeId | undefined;
  readonly mesh: AlignSolidMeshInput;
};

export type AlignRebuildResultInput = {
  readonly shapes: readonly {
    readonly handleId: string;
    readonly faces?:
      | readonly {
          readonly faceId: number;
          readonly plane?: { readonly originMm: Vec3Mm; readonly normal: Vec3 } | undefined;
        }[]
      | undefined;
  }[];
};
