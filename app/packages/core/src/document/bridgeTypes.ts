import type { NodeId } from './ids';
import type { FeatureBase } from './types';

/** Minimum center-to-center distance (mm) allowed between the two Bridge nodes. */
export const MIN_BRIDGE_LENGTH_MM = 0.1;

/** Default breakaway clearance gap (mm) when breakaway support mode is enabled. */
export const DEFAULT_BRIDGE_BREAKAWAY_GAP_MM = 0.2;

/** Bridge mode: two picked sketch nodes (`two-nodes`) or single-node ray-cast Support (`support`). */
export type BridgeMode = 'two-nodes' | 'support';

/** World axis direction for Support mode ray-casting (defaults to `-z`). */
export type BridgeSupportDirection = '-z' | '+z' | '-x' | '+x' | '-y' | '+y';

/** Geometry shape at the Support contact end (`bridge-11-support-options`). */
export type BridgeContactEnd = 'none' | 'taper' | 'foot';

/** Reference to a sketch point entity in a sketch used as a Bridge endpoint. */
export type BridgeNodeRef = {
  readonly sketchId: NodeId;
  readonly pointId: NodeId;
};

/** Cross-section profile of a Bridge feature (`bridge-06-profile-variants`). */
export type BridgeProfile =
  | {
      readonly kind: 'rect';
      readonly widthMm: number;
      readonly thicknessMm: number;
    }
  | {
      readonly kind: 'round';
      readonly diameterMm: number;
    }
  | {
      readonly kind: 'sketch';
      readonly sketchId: NodeId;
      readonly profileId?: NodeId | null | undefined;
    };

/** Boolean outcome for a Bridge feature (`bridge-04-result-new-and-join`). */
export type BridgeOperation = 'new-body' | 'join';

/** Builds a solid strut between two sketch point nodes (`bridge-01..09`) or a Support (`bridge-10..12`). */
export type BridgeFeature = FeatureBase & {
  readonly kind: 'bridge';
  readonly mode?: BridgeMode | undefined;
  readonly nodeA: BridgeNodeRef;
  readonly nodeB?: BridgeNodeRef | undefined;
  readonly direction?: BridgeSupportDirection | undefined;
  readonly breakawayGapMm?: number | undefined;
  readonly contactEnd?: BridgeContactEnd | undefined;
  readonly profile: BridgeProfile;
  readonly rotationDeg: number;
  readonly operation: BridgeOperation;
  readonly targetBodyIds?: readonly NodeId[] | undefined;
};
