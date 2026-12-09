import {
  getComponentNode,
  type BridgeFeature,
  type BridgeNodeRef,
  type BridgeOperation,
  type NodeId,
  type ProjectDocument,
  type WorkspaceBridgePrefs,
} from '@3da/core';

const DEFAULT_BRIDGE_RECT_WIDTH_MM = 10;
const DEFAULT_BRIDGE_RECT_THICKNESS_MM = 6;
const DEFAULT_BRIDGE_ROUND_DIAMETER_MM = 8;

export type BridgeProfileKind = 'rect' | 'round' | 'sketch';

export type BridgeFieldKey =
  'bridge-width' | 'bridge-thickness' | 'bridge-diameter' | 'bridge-rotate';

export type BridgeSketchOption = {
  readonly id: NodeId;
  readonly name: string;
};

export type BridgeDraft = {
  readonly editingFeatureId?: NodeId | undefined;
  readonly nodeA: BridgeNodeRef | null;
  readonly nodeB: BridgeNodeRef | null;
  readonly nodeALabel: string;
  readonly nodeBLabel: string;
  readonly activeSlot: 0 | 1;
  readonly profileKind: BridgeProfileKind;
  readonly widthMm: number;
  readonly thicknessMm: number;
  readonly diameterMm: number;
  readonly customSketchId: NodeId | null;
  readonly rotationDeg: number;
  /** Neither option is preselected on create (`G4`); `null` keeps OK disabled. */
  readonly operation: BridgeOperation | null;
  readonly warningMessage?: string | undefined;
};

/** Computes `Bridge 1`, `Bridge 2`, ... for a new timeline row (`G15`). */
export function nextBridgeFeatureName(doc: ProjectDocument): string {
  const features = getComponentNode(doc, doc.activeComponentId)?.features ?? [];
  const used = new Set(features.map((f) => f.name));
  let n = 1;
  while (used.has(`Bridge ${String(n)}`)) n += 1;
  return `Bridge ${String(n)}`;
}

/** Builds an editable draft from an existing `BridgeFeature` (`G15`). */
export function draftFromBridgeFeature(
  feature: BridgeFeature,
  prefs: WorkspaceBridgePrefs,
  labels?: { readonly nodeA?: string; readonly nodeB?: string; readonly warning?: string },
): BridgeDraft {
  return {
    editingFeatureId: feature.id,
    nodeA: { ...feature.nodeA },
    nodeB: { ...feature.nodeB },
    nodeALabel: labels?.nodeA ?? 'Node 1',
    nodeBLabel: labels?.nodeB ?? 'Node 2',
    activeSlot: 0,
    profileKind: feature.profile.kind,
    widthMm: feature.profile.kind === 'rect' ? feature.profile.widthMm : prefs.rectWidthMm,
    thicknessMm:
      feature.profile.kind === 'rect' ? feature.profile.thicknessMm : prefs.rectThicknessMm,
    diameterMm:
      feature.profile.kind === 'round' ? feature.profile.diameterMm : prefs.roundDiameterMm,
    customSketchId: feature.profile.kind === 'sketch' ? feature.profile.sketchId : null,
    rotationDeg: feature.rotationDeg,
    operation: feature.operation,
    warningMessage: labels?.warning,
  };
}

export function createInitialBridgeDraft(
  prefs: WorkspaceBridgePrefs,
  preselectA: { readonly ref: BridgeNodeRef; readonly label: string } | null = null,
  preselectB: { readonly ref: BridgeNodeRef; readonly label: string } | null = null,
): BridgeDraft {
  return {
    nodeA: preselectA?.ref ?? null,
    nodeB: preselectB?.ref ?? null,
    nodeALabel: preselectA?.label ?? 'Pick node 1',
    nodeBLabel: preselectB?.label ?? 'Pick node 2',
    activeSlot: preselectA && !preselectB ? 1 : 0,
    profileKind: 'rect',
    widthMm: prefs.rectWidthMm || DEFAULT_BRIDGE_RECT_WIDTH_MM,
    thicknessMm: prefs.rectThicknessMm || DEFAULT_BRIDGE_RECT_THICKNESS_MM,
    diameterMm: prefs.roundDiameterMm || DEFAULT_BRIDGE_ROUND_DIAMETER_MM,
    customSketchId: null,
    rotationDeg: 0,
    operation: null,
  };
}
