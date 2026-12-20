import type {
  EdgeRef,
  ExtrudeDirection,
  Feature,
  FeatureStatus,
  NodeId,
  RollbackTarget,
  TopoGeomKind,
  Vec2Mm,
  Vec3,
  Vec3Mm,
} from '@3da/core';

export type KernelRequestLane = 'preview' | 'commit' | 'job';

export type KernelRequestId = string;

export type KernelHandleId = string;

export type KernelOpKind =
  | 'extrude'
  | 'boolean'
  | 'rebuild'
  | 'tessellate'
  | 'tessellateBatch'
  | 'importStep'
  | 'importIges'
  | 'exportStep'
  | 'exportMesh'
  | 'measureElement';

export type KernelErrorCode =
  | 'cancelled'
  | 'superseded'
  | 'invalid-input'
  | 'rebuild-failed'
  | 'volume-check-failed'
  | 'not-found'
  | 'kernel-error';

export type KernelErrorPayload = {
  readonly code: KernelErrorCode;
  readonly message: string;
  readonly featureId?: NodeId | undefined;
};

export type KernelProgressEvent = {
  readonly requestId: KernelRequestId;
  readonly lane: KernelRequestLane;
  readonly op: KernelOpKind;
  readonly fraction: number;
  readonly message?: string | undefined;
};

export type BoundingBoxMm = {
  readonly min: Vec3Mm;
  readonly max: Vec3Mm;
};

export type ProfileBounds2DMm = {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
};

export type ProfileSegmentMm =
  | { readonly kind: 'line'; readonly endMm: Vec2Mm; readonly entityId?: NodeId | undefined }
  | { readonly kind: 'arc'; readonly midMm: Vec2Mm; readonly endMm: Vec2Mm }
  | { readonly kind: 'circle'; readonly centerMm: Vec2Mm; readonly radiusMm: number };

export type ProfileContourMm = {
  readonly pointsMm: readonly Vec2Mm[];
  readonly startMm?: Vec2Mm | undefined;
  readonly segmentsMm?: readonly ProfileSegmentMm[] | undefined;
};

export type ProfileHoleMm = readonly Vec2Mm[] | ProfileContourMm;

export type ProfileLoopMm = ProfileContourMm & {
  /** Optional inner hole loops subtracted from this outer loop before extruding. */
  readonly holesMm?: readonly ProfileHoleMm[] | undefined;
};

export type ProfileAxisLineMm = {
  readonly startMm: Vec2Mm;
  readonly endMm: Vec2Mm;
};

export type KernelSegment3D =
  | { readonly kind: 'line'; readonly startMm: Vec3Mm; readonly endMm: Vec3Mm }
  | {
      readonly kind: 'arc3';
      readonly startMm: Vec3Mm;
      readonly midMm: Vec3Mm;
      readonly endMm: Vec3Mm;
    }
  | {
      readonly kind: 'spline';
      readonly pointsMm: readonly Vec3Mm[];
      readonly mode?: 'through' | 'control' | undefined;
    };

export type KernelCurve3D = {
  readonly id?: NodeId | undefined;
  readonly closed: boolean;
  readonly segments: readonly KernelSegment3D[];
};

export type KernelProfile2D = {
  readonly id: NodeId;
  readonly closed: boolean;
  readonly boundsMm: ProfileBounds2DMm;
  readonly areaMm2?: number | undefined;
  readonly loopsMm?: readonly ProfileLoopMm[] | undefined;
  /** Non-degenerate sketch lines (including construction) available as revolve axes. */
  readonly axisLinesMm?: Readonly<Record<NodeId, ProfileAxisLineMm>> | undefined;
  /** Surface profile (open sketch at 0 mm thickness): open polylines extruded into a surface. */
  readonly surface?: boolean | undefined;
  readonly openPolylinesMm?: readonly ProfileLoopMm[] | undefined;
  /** 3D sketch chains usable directly as Sweep paths in OCCT. */
  readonly curves3dMm?: readonly KernelCurve3D[] | undefined;
  readonly planeOriginMm?: Vec3Mm | undefined;
  readonly planeNormal?: Vec3 | undefined;
  readonly planeXAxis?: Vec3 | undefined;
};

export type KernelFacePlane = {
  readonly originMm: Vec3Mm;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
};

export type KernelFaceInfo = {
  readonly faceId: number;
  readonly sourceFeatureId?: NodeId | undefined;
  readonly role?: string | undefined;
  readonly planar: boolean;
  readonly plane?: KernelFacePlane | undefined;
  readonly geomType?: TopoGeomKind | undefined;
  readonly normalizedCentroid?: Vec3 | undefined;
  readonly splitIndex?: number | undefined;
};

export type KernelEdgeInfo = {
  readonly edgeId: number;
  readonly featureId?: NodeId | undefined;
  readonly roleA?: string | undefined;
  readonly roleB?: string | undefined;
  readonly tangentChainIds?: readonly number[] | undefined;
  readonly normalizedCentroid?: Vec3 | undefined;
  readonly tangent?: Vec3 | undefined;
};

export type KernelTaggedFace = {
  readonly role: string;
  readonly plane: KernelFacePlane;
  readonly sourceFeatureId?: NodeId | undefined;
};

export type KernelShapeSummary = {
  readonly handleId: KernelHandleId;
  readonly featureId: NodeId | null;
  readonly volumeMm3: number;
  readonly boundingBoxMm: BoundingBoxMm;
  readonly faceCount: number;
  readonly edgeCount: number;
  readonly faces?: readonly KernelFaceInfo[] | undefined;
  readonly edges?: readonly KernelEdgeInfo[] | undefined;
};

export type TessellationQuality = 'preview' | 'standard' | 'fine';

export type KernelMeshFaceGroup = {
  readonly start: number;
  readonly count: number;
  readonly faceId: number;
  readonly role?: string | undefined;
  readonly planar?: boolean | undefined;
  readonly plane?: KernelFacePlane | undefined;
};

export type KernelMeshEdgeGroup = {
  readonly start: number;
  readonly count: number;
  readonly edgeId: number;
  readonly ref?: EdgeRef | undefined;
  readonly tangentChainRefs?: readonly EdgeRef[] | undefined;
};

export type KernelMeshData = {
  readonly handleId: KernelHandleId;
  readonly meshVersion?: string | undefined;
  readonly positionsMm: Float32Array;
  readonly normals: Float32Array;
  readonly indices: Uint32Array;
  readonly triangleCount: number;
  readonly boundingBoxMm: BoundingBoxMm;
  readonly faceGroups?: readonly KernelMeshFaceGroup[] | undefined;
  /** Pre-split per-vertex face ids prepared in the worker (parallels `positionsMm` vertices). */
  readonly vertexFaceIds?: Float32Array | undefined;
  readonly edgePositionsMm?: Float32Array | undefined;
  readonly edgeGroups?: readonly KernelMeshEdgeGroup[] | undefined;
};

export type ExtrudeRequest = {
  readonly profile: KernelProfile2D;
  readonly distanceMm: number;
  readonly direction: ExtrudeDirection;
  readonly featureId?: NodeId | undefined;
  readonly planeOriginMm?: Vec3Mm | undefined;
};

export type ExtrudeResult = {
  readonly shape: KernelShapeSummary;
};

export type BooleanOpKind = 'union' | 'cut' | 'intersect';

export type BooleanRequest = {
  readonly op: BooleanOpKind;
  readonly targetHandleId: KernelHandleId;
  readonly toolHandleId: KernelHandleId;
  readonly featureId?: NodeId | undefined;
};

export type BooleanResult = {
  readonly shape: KernelShapeSummary;
  readonly volumeBeforeMm3: number;
  readonly volumeAfterMm3: number;
};

export type KernelPlaneFrame = {
  readonly originMm: Vec3Mm;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
};

export type KernelAxisFrame = {
  readonly originMm: Vec3Mm;
  readonly direction: Vec3;
};

export type KernelBridgePoint = {
  readonly pointMm: Vec3Mm;
  readonly normal: Vec3;
  readonly sketchId: NodeId;
  readonly entityId: NodeId;
  readonly ownerBodyId?: NodeId | undefined;
};

export type FeatureBrokenRef = {
  readonly kind: 'face' | 'edge' | 'body' | 'sketch' | 'plane' | 'axis';
  readonly refLabel: string;
  readonly upstreamFeatureId?: NodeId | undefined;
  readonly reason: string;
};

export type RebuildRequest = {
  readonly features: readonly Feature[];
  readonly profiles: Readonly<Record<NodeId, KernelProfile2D>>;
  readonly planes?: Readonly<Record<NodeId, KernelPlaneFrame>> | undefined;
  readonly axes?: Readonly<Record<NodeId, KernelAxisFrame>> | undefined;
  readonly points?: Readonly<Record<NodeId, KernelBridgePoint>> | undefined;
  readonly rollback?: RollbackTarget | undefined;
  readonly useDagTopo?: boolean | undefined;
  readonly dagParents?: Readonly<Record<NodeId, readonly NodeId[]>> | undefined;
};

export type BridgeRayHitInfo = {
  readonly pointMm: Vec3Mm;
  readonly normal: Vec3;
  readonly distanceMm: number;
  readonly targetBodyId: NodeId | null;
};

export type BridgeSelfIntersectionInfo = {
  readonly startMm: Vec3Mm;
  readonly endMm: Vec3Mm;
  readonly lengthMm: number;
  readonly bodyId: NodeId | null;
};

export type FeatureRebuildReport = {
  readonly featureId: NodeId;
  readonly status: FeatureStatus;
  readonly skipped: boolean;
  readonly cached: boolean;
  readonly handleId: KernelHandleId | null;
  readonly volumeMm3: number | null;
  readonly message?: string | undefined;
  readonly taggedFaces?: readonly KernelTaggedFace[] | undefined;
  readonly brokenRef?: FeatureBrokenRef | undefined;
  readonly bridgeHit?: BridgeRayHitInfo | undefined;
  readonly bridgeSelfIntersection?: BridgeSelfIntersectionInfo | undefined;
};

export type RebuildResult = {
  readonly status: 'ok' | 'rolled-back';
  readonly shapes: readonly KernelShapeSummary[];
  readonly featureReports: readonly FeatureRebuildReport[];
  readonly rolledBackToLastGood: boolean;
  readonly error?: KernelErrorPayload | undefined;
};

export type TessellateRequest = {
  readonly handleId: KernelHandleId;
  readonly quality?: TessellationQuality | undefined;
  readonly linearDeflectionMm?: number | undefined;
};

export type TessellateResult = {
  readonly mesh: KernelMeshData;
};

export type TessellateBatchItem = TessellateRequest;

export type TessellateBatchRequest = {
  readonly items: readonly TessellateBatchItem[];
};

export type TessellateBatchResult = {
  readonly meshes: readonly KernelMeshData[];
};

export type ImportStepRequest = {
  readonly bytes: Uint8Array;
  readonly fileName?: string | undefined;
  readonly unitScale?: number | undefined;
};

export type ImportStepResult = {
  readonly shapes: readonly KernelShapeSummary[];
};

export type ImportIgesRequest = {
  readonly bytes: Uint8Array;
  readonly fileName?: string | undefined;
  readonly unitScale?: number | undefined;
};

export type ImportIgesResult = {
  readonly shapes: readonly KernelShapeSummary[];
};

export type ExportStepTransform = {
  readonly deltaMm: Vec3Mm;
  readonly rotationDeg?: Vec3 | undefined;
  readonly scale?: Vec3 | undefined;
  readonly pivotMm?: Vec3Mm | undefined;
};

export type ExportStepRequest = {
  readonly handleIds: readonly KernelHandleId[];
  readonly transformsByHandle?:
    Readonly<Record<KernelHandleId, readonly ExportStepTransform[]>> | undefined;
};

export type ExportStepResult = {
  readonly bytes: Uint8Array;
};

export type ExportMeshFormat = 'stl' | '3mf';

export type ExportMeshRequest = {
  readonly handleIds: readonly KernelHandleId[];
  readonly format: ExportMeshFormat;
  readonly quality?: TessellationQuality | undefined;
};

export type ExportMeshResult = {
  readonly format: ExportMeshFormat;
  readonly bytes: Uint8Array;
  readonly triangleCount: number;
};

export type MeasureElementKind = 'edge' | 'face';

export type MeasureElementRequest = {
  readonly handleId: KernelHandleId;
  readonly kind: MeasureElementKind;
  readonly edgeId?: number | undefined;
  readonly faceId?: number | undefined;
};

export type MeasureElementResult = {
  readonly kind: MeasureElementKind;
  readonly approximate: boolean;
  readonly lengthMm?: number | undefined;
  readonly areaMm2?: number | undefined;
  readonly perimeterMm?: number | undefined;
};

export type KernelWorkerRequestMessage =
  | {
      readonly kind: 'request';
      readonly requestId: KernelRequestId;
      readonly lane: KernelRequestLane;
      readonly op: 'extrude';
      readonly payload: ExtrudeRequest;
    }
  | {
      readonly kind: 'request';
      readonly requestId: KernelRequestId;
      readonly lane: KernelRequestLane;
      readonly op: 'boolean';
      readonly payload: BooleanRequest;
    }
  | {
      readonly kind: 'request';
      readonly requestId: KernelRequestId;
      readonly lane: KernelRequestLane;
      readonly op: 'rebuild';
      readonly payload: RebuildRequest;
    }
  | {
      readonly kind: 'request';
      readonly requestId: KernelRequestId;
      readonly lane: KernelRequestLane;
      readonly op: 'tessellate';
      readonly payload: TessellateRequest;
    }
  | {
      readonly kind: 'request';
      readonly requestId: KernelRequestId;
      readonly lane: KernelRequestLane;
      readonly op: 'tessellateBatch';
      readonly payload: TessellateBatchRequest;
    }
  | {
      readonly kind: 'request';
      readonly requestId: KernelRequestId;
      readonly lane: KernelRequestLane;
      readonly op: 'importStep';
      readonly payload: ImportStepRequest;
    }
  | {
      readonly kind: 'request';
      readonly requestId: KernelRequestId;
      readonly lane: KernelRequestLane;
      readonly op: 'importIges';
      readonly payload: ImportIgesRequest;
    }
  | {
      readonly kind: 'request';
      readonly requestId: KernelRequestId;
      readonly lane: KernelRequestLane;
      readonly op: 'exportStep';
      readonly payload: ExportStepRequest;
    }
  | {
      readonly kind: 'request';
      readonly requestId: KernelRequestId;
      readonly lane: KernelRequestLane;
      readonly op: 'exportMesh';
      readonly payload: ExportMeshRequest;
    }
  | {
      readonly kind: 'request';
      readonly requestId: KernelRequestId;
      readonly lane: KernelRequestLane;
      readonly op: 'measureElement';
      readonly payload: MeasureElementRequest;
    }
  | {
      readonly kind: 'cancel';
      readonly requestId: KernelRequestId;
    };

export type KernelWorkerResponseMessage =
  | {
      readonly kind: 'result';
      readonly requestId: KernelRequestId;
      readonly op: 'extrude';
      readonly payload: ExtrudeResult;
      readonly wasmHeapBytes?: number | undefined;
    }
  | {
      readonly kind: 'result';
      readonly requestId: KernelRequestId;
      readonly op: 'boolean';
      readonly payload: BooleanResult;
      readonly wasmHeapBytes?: number | undefined;
    }
  | {
      readonly kind: 'result';
      readonly requestId: KernelRequestId;
      readonly op: 'rebuild';
      readonly payload: RebuildResult;
      readonly wasmHeapBytes?: number | undefined;
    }
  | {
      readonly kind: 'result';
      readonly requestId: KernelRequestId;
      readonly op: 'tessellate';
      readonly payload: TessellateResult;
      readonly wasmHeapBytes?: number | undefined;
    }
  | {
      readonly kind: 'result';
      readonly requestId: KernelRequestId;
      readonly op: 'tessellateBatch';
      readonly payload: TessellateBatchResult;
      readonly wasmHeapBytes?: number | undefined;
    }
  | {
      readonly kind: 'result';
      readonly requestId: KernelRequestId;
      readonly op: 'importStep';
      readonly payload: ImportStepResult;
      readonly wasmHeapBytes?: number | undefined;
    }
  | {
      readonly kind: 'result';
      readonly requestId: KernelRequestId;
      readonly op: 'importIges';
      readonly payload: ImportIgesResult;
      readonly wasmHeapBytes?: number | undefined;
    }
  | {
      readonly kind: 'result';
      readonly requestId: KernelRequestId;
      readonly op: 'exportStep';
      readonly payload: ExportStepResult;
      readonly wasmHeapBytes?: number | undefined;
    }
  | {
      readonly kind: 'result';
      readonly requestId: KernelRequestId;
      readonly op: 'exportMesh';
      readonly payload: ExportMeshResult;
      readonly wasmHeapBytes?: number | undefined;
    }
  | {
      readonly kind: 'result';
      readonly requestId: KernelRequestId;
      readonly op: 'measureElement';
      readonly payload: MeasureElementResult;
      readonly wasmHeapBytes?: number | undefined;
    }
  | {
      readonly kind: 'error';
      readonly requestId: KernelRequestId;
      readonly error: KernelErrorPayload;
      readonly wasmHeapBytes?: number | undefined;
    }
  | {
      readonly kind: 'progress';
      readonly event: KernelProgressEvent;
    };
