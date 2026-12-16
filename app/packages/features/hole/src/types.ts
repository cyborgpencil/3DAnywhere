import type {
  FacePlaneSource,
  HoleCylinderAxisSpec,
  HoleThreadEntryMode,
  HoleThreadSpec,
  HoleType,
  NodeId,
  ThreadFitPreset,
  Vec2Mm,
  Vec3,
  Vec3Mm,
} from '@3da/core';

export type HoleFacePlane = {
  readonly originMm: Vec3Mm;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
};

export type HoleReferenceKind = 'edge' | 'face' | 'node' | 'hole-center' | 'object' | 'outliner';

export type HoleReferenceSpec = {
  readonly kind: HoleReferenceKind;
  readonly id: string;
  readonly label: string;
  readonly anchorWorldMm: Vec3Mm;
  readonly endWorldMm?: Vec3Mm | undefined;
  readonly anchor2dMm: Vec2Mm;
  readonly end2dMm?: Vec2Mm | undefined;
  readonly normalSign?: 1 | -1 | undefined;
};

export type HoleThreadDraft = {
  readonly system: 'metric' | 'sae' | 'tr' | 'acme' | 'custom';
  readonly sizeLabel: string;
  readonly threadSeries: 'coarse' | 'fine';
  readonly customMajorDiaMm: number;
  readonly customPitchMm: number;
  readonly starts: number;
  readonly leftHand: boolean;
  readonly flankAngleDeg: number;
  readonly crestFlatMm: number;
  readonly rootFlatMm: number;
  readonly fitPreset: ThreadFitPreset;
  readonly radialClearanceMm: number;
  readonly matesWithMetal: boolean;
  readonly crestTruncationMm: number;
  readonly rootClearanceMm: number;
  readonly firstTurnChamfer: boolean;
  readonly entryMode: HoleThreadEntryMode;
  readonly sizeAutoMatched?: boolean | undefined;
  readonly cylinderAxis?: HoleCylinderAxisSpec | null | undefined;
  readonly resolvedSpec?: HoleThreadSpec | undefined;
};

export type HoleDraft = {
  readonly face: FacePlaneSource | null;
  readonly targetBodyId: NodeId | null;
  readonly faceLabel: string;
  readonly facePlane: HoleFacePlane | null;
  /** Saved on HoleFeature when placing on curved or untagged faces. */
  readonly directFacePlane?: HoleFacePlane | null | undefined;
  readonly pointsMm: readonly Vec2Mm[];
  readonly holeType: HoleType;
  readonly diameterMm: number;
  readonly depthMode: 'through' | 'distance';
  readonly distanceDepthMm: number;
  readonly counterboreDiameterMm: number;
  readonly counterboreDepthMm: number;
  readonly countersinkDiameterMm: number;
  readonly countersinkAngleDeg: number;
  readonly thread?: HoleThreadDraft | undefined;
  readonly reference?: HoleReferenceSpec | null | undefined;
  readonly referencePicking?: boolean | undefined;
  readonly referencePickSlot?: 1 | 2 | null | undefined;
  readonly referenceOffsetMm?: number | undefined;
  readonly referenceOffsetYMm?: number | undefined;
  readonly referenceOffsetEdited?: boolean | undefined;
  readonly reference2?: HoleReferenceSpec | null | undefined;
  readonly reference2OffsetMm?: number | undefined;
  readonly reference2OffsetEdited?: boolean | undefined;
  readonly reference2Error?: string | null | undefined;
  readonly holeCount?: number | undefined;
  readonly holeSpacingMm?: number | undefined;
  readonly spacingDirection2d?: Vec2Mm | undefined;
  readonly faceSpanMm?: number | undefined;
  readonly consumedSketchId?: NodeId | null | undefined;
};

export type HoleFieldKey =
  | 'hole-diameter'
  | 'hole-depth'
  | 'hole-count'
  | 'hole-spacing'
  | 'hole-cb-diameter'
  | 'hole-cb-depth'
  | 'hole-cs-diameter'
  | 'hole-cs-angle'
  | 'hole-pt-x'
  | 'hole-pt-y'
  | 'hole-ref-offset'
  | 'hole-ref-offset-y'
  | 'hole-ref2-offset'
  | 'hole-thread-major'
  | 'hole-thread-pitch'
  | 'hole-thread-flank'
  | 'hole-thread-starts'
  | 'hole-thread-clearance'
  | 'hole-thread-crest'
  | 'hole-thread-root';

export type HoleValidationResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: string };
