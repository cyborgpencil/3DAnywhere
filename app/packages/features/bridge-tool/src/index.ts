export { BRIDGE_ACTION_ID, BRIDGE_FEATURE_MANIFEST, BRIDGE_TOOL_ID } from './manifest';
export { BridgePanel, type BridgePanelProps } from './BridgePanel';
export type { BridgeSelfIntersectionPrompt } from './BridgeSelfIntersectModal';
export type { SupportHitStatus } from './BridgeSupportControls';
export {
  DEFAULT_BRIDGE_BREAKAWAY_GAP_MM,
  createInitialBridgeDraft,
  draftFromBridgeFeature,
  nextBridgeFeatureName,
  type BridgeDraft,
  type BridgeFieldKey,
  type BridgeProfileKind,
  type BridgeSketchOption,
} from './types';
