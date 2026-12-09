import type { NodeId } from './ids';
import type { FeatureBase } from './types';

/** Minimum center-to-center distance (mm) allowed between the two Bridge nodes. */
export const MIN_BRIDGE_LENGTH_MM = 0.1;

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

/** Builds a solid strut between two sketch point nodes (`design/bridge-tool`). */
export type BridgeFeature = FeatureBase & {
  readonly kind: 'bridge';
  readonly nodeA: BridgeNodeRef;
  readonly nodeB: BridgeNodeRef;
  readonly profile: BridgeProfile;
  readonly rotationDeg: number;
  readonly operation: BridgeOperation;
  readonly targetBodyIds?: readonly NodeId[] | undefined;
};
