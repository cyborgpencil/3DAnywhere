import type { NodeId } from '../document/ids';
import type { TopoGeomKind } from '../document/topoTypes';
import type {
  EdgeRef,
  Feature,
  FeatureStatus,
  RollbackTarget,
  Vec3,
  Vec3Mm,
} from '../document/types';
import type { Unsubscribe } from '../events/emitter';
import type { WorldMeshEdgeGroup, WorldMeshFaceGroup, WorldSolidMeshData } from './viewportPort';

export type KernelStatusKind = 'idle' | 'loading' | 'ready' | 'error';
export type TessellationQualityKind = 'preview' | 'standard' | 'fine';

export type HostBoundingBoxMm = {
  readonly min: Vec3Mm;
  readonly max: Vec3Mm;
};

export type HostPlaneFrame = {
  readonly originMm: Vec3Mm;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
};

export type HostMeshFaceGroup = WorldMeshFaceGroup & {
  readonly role?: string | undefined;
  readonly planar?: boolean | undefined;
  readonly plane?: HostPlaneFrame | undefined;
};

export type HostMeshEdgeGroup = WorldMeshEdgeGroup & {
  readonly ref?: EdgeRef | undefined;
  readonly tangentChainRefs?: readonly EdgeRef[] | undefined;
};

export type HostMeshData = Omit<WorldSolidMeshData, 'faceGroups' | 'edgeGroups'> & {
  readonly handleId: string;
  readonly boundingBoxMm: HostBoundingBoxMm;
  readonly faceGroups?: readonly HostMeshFaceGroup[] | undefined;
  readonly edgeGroups?: readonly HostMeshEdgeGroup[] | undefined;
};

export type HostBodyMeshView = {
  readonly handleId: string;
  readonly featureId: NodeId | null;
  readonly mesh: HostMeshData;
};

export type HostFaceInfo = {
  readonly faceId: number;
  readonly sourceFeatureId?: NodeId | undefined;
  readonly role?: string | undefined;
  readonly planar: boolean;
  readonly plane?: HostPlaneFrame | undefined;
  readonly geomType?: TopoGeomKind | undefined;
  readonly normalizedCentroid?: Vec3 | undefined;
  readonly splitIndex?: number | undefined;
};

export type HostEdgeInfo = {
  readonly edgeId: number;
  readonly featureId?: NodeId | undefined;
  readonly roleA?: string | undefined;
  readonly roleB?: string | undefined;
  readonly tangentChainIds?: readonly number[] | undefined;
  readonly normalizedCentroid?: Vec3 | undefined;
  readonly tangent?: Vec3 | undefined;
};

export type HostRebuildShapeSummary = {
  readonly handleId: string;
  readonly featureId: NodeId | null;
  readonly volumeMm3: number;
  readonly boundingBoxMm: HostBoundingBoxMm;
  readonly faceCount: number;
  readonly edgeCount: number;
  readonly faces?: readonly HostFaceInfo[] | undefined;
  readonly edges?: readonly HostEdgeInfo[] | undefined;
};

export type HostRebuildErrorSummary = {
  readonly code: string;
  readonly message: string;
  readonly featureId?: NodeId | undefined;
};

export type HostSelfIntersectionSummary = {
  readonly startMm: Vec3Mm;
  readonly endMm: Vec3Mm;
  readonly lengthMm: number;
  readonly bodyId: NodeId | null;
};

export type HostFeatureBrokenRef = {
  readonly kind: 'face' | 'edge' | 'body' | 'sketch' | 'plane' | 'axis';
  readonly refLabel: string;
  readonly upstreamFeatureId?: NodeId | undefined;
  readonly reason: string;
};

export type HostTaggedFaceSummary = {
  readonly role: string;
  readonly plane: HostPlaneFrame;
  readonly sourceFeatureId?: NodeId | undefined;
};

export type HostFeatureReportSummary = {
  readonly featureId: NodeId;
  readonly status: FeatureStatus;
  readonly skipped: boolean;
  readonly cached: boolean;
  readonly handleId: string | null;
  readonly volumeMm3: number | null;
  readonly message?: string | undefined;
  readonly taggedFaces?: readonly HostTaggedFaceSummary[] | undefined;
  readonly brokenRef?: HostFeatureBrokenRef | undefined;
  readonly bridgeSelfIntersection?: HostSelfIntersectionSummary | undefined;
};

export type HostRebuildSummary = {
  readonly status: 'ok' | 'rolled-back';
  readonly shapes: readonly HostRebuildShapeSummary[];
  readonly featureReports: readonly HostFeatureReportSummary[];
  readonly rolledBackToLastGood: boolean;
  readonly error?: HostRebuildErrorSummary | undefined;
};

/** Host port for solid kernel startup, parametric rebuilds, tool previews, and edit rollback context. */
export type KernelJobsPort = {
  readonly startKernel: () => void;
  readonly getStatus: () => KernelStatusKind;
  readonly getError: () => string | null;
  readonly rebuild: (quality?: TessellationQualityKind) => Promise<HostRebuildSummary>;
  readonly preview: (
    features: readonly Feature[],
    quality?: TessellationQualityKind,
  ) => Promise<readonly HostBodyMeshView[]>;
  readonly toolPreview: (
    features: readonly Feature[],
    quality?: TessellationQualityKind,
  ) => Promise<readonly HostBodyMeshView[]>;
  readonly clearPreview: () => void;
  readonly setEditContext: (
    rollback: RollbackTarget | null,
    previewRollback?: RollbackTarget | null,
  ) => void;
  readonly getEditContext: () => RollbackTarget | null;
  readonly getMeshes: () => readonly HostBodyMeshView[];
  readonly getPreviewMeshes: () => readonly HostBodyMeshView[] | null;
  readonly getLastResult: () => HostRebuildSummary | null;
  readonly getPreviewResult: () => HostRebuildSummary | null;
  readonly getPreviewError: () => string | null;
  readonly subscribe: (listener: () => void) => Unsubscribe;
};
