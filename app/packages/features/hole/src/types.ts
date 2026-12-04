import type { FacePlaneSource, HoleType, NodeId, Vec2Mm, Vec3, Vec3Mm } from '@3da/core';

export type HoleFacePlane = {
  readonly originMm: Vec3Mm;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
};

export type HoleDraft = {
  readonly face: FacePlaneSource | null;
  readonly targetBodyId: NodeId | null;
  readonly faceLabel: string;
  readonly facePlane: HoleFacePlane | null;
  readonly pointsMm: readonly Vec2Mm[];
  readonly holeType: HoleType;
  readonly diameterMm: number;
  readonly depthMode: 'through' | 'distance';
  readonly distanceDepthMm: number;
  readonly counterboreDiameterMm: number;
  readonly counterboreDepthMm: number;
  readonly countersinkDiameterMm: number;
  readonly countersinkAngleDeg: number;
};

export type HoleFieldKey =
  | 'hole-diameter'
  | 'hole-depth'
  | 'hole-cb-diameter'
  | 'hole-cb-depth'
  | 'hole-cs-diameter'
  | 'hole-cs-angle'
  | 'hole-pt-x'
  | 'hole-pt-y';

export type HoleValidationResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: string };
