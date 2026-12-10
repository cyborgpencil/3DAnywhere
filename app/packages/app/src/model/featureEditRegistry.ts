import type {
  BooleanFeature,
  BridgeFeature,
  CutFeature,
  ExtrudeFeature,
  Feature,
  FilletFeature,
  HoleFeature,
  LinearPatternFeature,
  MoveFeature,
  NodeId,
  RevolveFeature,
  SplitFeature,
} from '@3da/core';
import type { SolidExtraFeature } from '../solid-tools/solidToolsHelpers';

/** Exhaustive list of all 17 timeline feature kinds supported by the unified edit registry. */
export const ALL_EDITABLE_FEATURE_KINDS: readonly Feature['kind'][] = [
  'extrude',
  'cut',
  'revolve',
  'move',
  'boolean',
  'split',
  'hole',
  'fillet',
  'linear-pattern',
  'shell',
  'draft',
  'sweep',
  'loft',
  'circular-pattern',
  'mirror-body',
  'direct-edit',
  'bridge',
];

export type FeatureEditSessions = {
  readonly extrude: {
    readonly editingFeatureId?: NodeId | null | undefined;
    readonly openExtrude: (feature: ExtrudeFeature | CutFeature) => void;
    readonly cancelDraft: () => void;
  };
  readonly revolve: {
    readonly editingFeatureId?: NodeId | null | undefined;
    readonly openRevolve: (feature: RevolveFeature) => void;
    readonly cancelDraft: () => void;
  };
  readonly hole: {
    readonly editingFeatureId?: NodeId | null | undefined;
    readonly openHole: (feature: HoleFeature) => void;
    readonly cancelDraft: () => void;
  };
  readonly fillet: {
    readonly editingFeatureId?: NodeId | null | undefined;
    readonly openFillet: (mode: FilletFeature['mode'], feature: FilletFeature) => void;
    readonly cancelDraft: () => void;
  };
  readonly booleanSession: {
    readonly editingFeatureId?: NodeId | null | undefined;
    readonly openBoolean: (feature: BooleanFeature) => void;
    readonly cancelBoolean: () => void;
  };
  readonly moveGizmo: {
    readonly editingFeatureId?: NodeId | null | undefined;
    readonly openEditMove: (feature: MoveFeature) => void;
    readonly cancelMove: () => void;
  };
  readonly bridge?:
    | {
        readonly editingFeatureId?: NodeId | null | undefined;
        readonly openBridge: (feature: BridgeFeature) => void;
        readonly cancelDraft: () => void;
      }
    | undefined;
  readonly move?:
    | {
        readonly editingFeatureId?: NodeId | null | undefined;
        readonly openEdit: (feature: MoveFeature) => void;
        readonly cancel: () => boolean;
      }
    | undefined;
  readonly split?:
    | {
        readonly editingFeatureId?: NodeId | null | undefined;
        readonly openSplit: (feature: SplitFeature) => void;
        readonly cancelSplit: () => boolean;
      }
    | undefined;
  readonly pattern?:
    | {
        readonly editingFeatureId?: NodeId | null | undefined;
        readonly openPattern: (feature: LinearPatternFeature) => void;
        readonly cancelPattern: () => boolean;
      }
    | undefined;
  readonly solidTools?:
    | {
        readonly editingFeatureId?: NodeId | null | undefined;
        readonly openFeature: (feature: SolidExtraFeature) => void;
        readonly cancel: () => boolean;
      }
    | undefined;
};

/** Cancels every active Part / Solid / Move edit session before opening a feature editor. */
export function cancelAllFeatureEditSessions(sessions: FeatureEditSessions): void {
  sessions.move?.cancel();
  sessions.split?.cancelSplit();
  sessions.pattern?.cancelPattern();
  sessions.solidTools?.cancel();
  sessions.moveGizmo.cancelMove();
  sessions.extrude.cancelDraft();
  sessions.revolve.cancelDraft();
  sessions.hole.cancelDraft();
  sessions.fillet.cancelDraft();
  sessions.booleanSession.cancelBoolean();
  sessions.bridge?.cancelDraft();
}

/** Opens the owning edit session for any of the 17 timeline feature kinds. Returns true when handled. */
export function openRegisteredFeatureEdit(
  feature: Feature,
  sessions: FeatureEditSessions,
): boolean {
  cancelAllFeatureEditSessions(sessions);
  switch (feature.kind) {
    case 'extrude':
    case 'cut':
      sessions.extrude.openExtrude(feature);
      return true;
    case 'revolve':
      sessions.revolve.openRevolve(feature);
      return true;
    case 'hole':
      sessions.hole.openHole(feature);
      return true;
    case 'fillet':
      sessions.fillet.openFillet(feature.mode, feature);
      return true;
    case 'boolean':
      sessions.booleanSession.openBoolean(feature);
      return true;
    case 'bridge':
      if (!sessions.bridge) return false;
      sessions.bridge.openBridge(feature);
      return true;
    case 'move':
      if (feature.targetKind === 'solid') {
        sessions.moveGizmo.openEditMove(feature);
        return true;
      }
      if (!sessions.move) return false;
      sessions.move.openEdit(feature);
      return true;
    case 'split':
      if (!sessions.split) return false;
      sessions.split.openSplit(feature);
      return true;
    case 'linear-pattern':
      if (!sessions.pattern) return false;
      sessions.pattern.openPattern(feature);
      return true;
    case 'shell':
    case 'draft':
    case 'sweep':
    case 'loft':
    case 'circular-pattern':
    case 'mirror-body':
    case 'direct-edit':
      if (!sessions.solidTools) return false;
      sessions.solidTools.openFeature(feature);
      return true;
    default: {
      const exhaustive: never = feature;
      return Boolean(exhaustive);
    }
  }
}

/** Resolves the currently active editing feature id across all registered Part sessions. */
export function resolveRegisteredEditingFeatureId(
  sessions: Pick<
    FeatureEditSessions,
    | 'moveGizmo'
    | 'move'
    | 'split'
    | 'pattern'
    | 'fillet'
    | 'hole'
    | 'bridge'
    | 'booleanSession'
    | 'extrude'
    | 'revolve'
    | 'solidTools'
  >,
): NodeId | null {
  return (
    sessions.moveGizmo.editingFeatureId ??
    sessions.move?.editingFeatureId ??
    sessions.split?.editingFeatureId ??
    sessions.pattern?.editingFeatureId ??
    sessions.solidTools?.editingFeatureId ??
    sessions.fillet.editingFeatureId ??
    sessions.hole.editingFeatureId ??
    sessions.bridge?.editingFeatureId ??
    sessions.booleanSession.editingFeatureId ??
    sessions.extrude.editingFeatureId ??
    sessions.revolve.editingFeatureId ??
    null
  );
}
