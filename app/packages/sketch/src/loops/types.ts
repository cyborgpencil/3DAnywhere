import type { NodeId, Vec2Mm } from '@3da/core';
import type { ProfileSegmentMm } from './profileSegments';

export type ClosedProfile = {
  readonly id: string;
  readonly index: number;
  readonly kind: 'polygon' | 'circle';
  readonly label: string;
  readonly entityIds: readonly NodeId[];
  readonly pointIds: readonly NodeId[];
  readonly polygonMm: readonly Vec2Mm[];
  readonly startMm?: Vec2Mm | undefined;
  readonly segmentsMm?: readonly ProfileSegmentMm[] | undefined;
  readonly areaMm2: number;
  readonly centroidMm: Vec2Mm;
};

export type OpenPath = {
  readonly id: string;
  readonly kind: 'line-chain' | 'arc' | 'mixed';
  readonly entityIds: readonly NodeId[];
  readonly pointIds: readonly NodeId[];
  readonly openEndPointIds: readonly NodeId[];
  readonly tag: 'open path' | 'open end';
  readonly displayLabel: string;
  readonly statusLabel: string;
};

export type SketchTopologyAnalysis = {
  readonly profiles: readonly ClosedProfile[];
  readonly openPaths: readonly OpenPath[];
  readonly openEndPointIds: readonly NodeId[];
  readonly openShapeStatus: string | null;
};
