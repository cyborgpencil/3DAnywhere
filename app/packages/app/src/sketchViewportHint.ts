import type { NodeId, ToolManagerSnapshot } from '@3da/core';
import type { SnapResult } from '@3da/core';
import type { SketchTopologyAnalysis } from '@3da/sketch';
import type { IdleNodeSnapshot } from '../../features/close-gap/src/index';

/** Contextual status hint for idle mode, node drag, or active Sketch tool. */
export function buildContextualHint(
  activeToolId: string | null,
  analysis: SketchTopologyAnalysis | null,
  idleNode: IdleNodeSnapshot,
  selectedConstraintId: NodeId | null = null,
  editingDimId: NodeId | null = null,
  selectedConstraintLabel: string | null = null,
  selectedCount = 0,
): string {
  if (activeToolId !== null) {
    return '';
  }
  if (editingDimId) {
    return 'Edit dimension · type value and ✓ Apply';
  }
  if (selectedConstraintId) {
    const name = selectedConstraintLabel ?? 'Constraint';
    return `${name} · hold for Delete or Swap`;
  }
  if (idleNode.dragState) {
    if (idleNode.dragState.blocked) {
      return 'Move blocked';
    }
    return idleNode.dragState.snap.closesLoop
      ? 'Snap · release to close shape'
      : 'Drag node · release to place';
  }
  if (selectedCount > 1) {
    return `${String(selectedCount)} selected`;
  }
  if (idleNode.selectedPointId) {
    return 'Selected node · drag or Delete';
  }
  if (selectedCount === 1) {
    return '1 selected';
  }
  if (analysis?.openShapeStatus) {
    return 'Open shape · drag end to close';
  }
  return '';
}

/** Hint pill text: conflict > blocked drag > active snap > contextual hint. */
export function buildViewportHint(
  toolSnapshot: ToolManagerSnapshot,
  analysis: SketchTopologyAnalysis | null,
  idleNode: IdleNodeSnapshot,
  activeSnap: SnapResult | null,
  deps: {
    readonly selectedConstraintId: NodeId | null;
    readonly editContext: { readonly editingDimId: NodeId | null };
    readonly measureHint?: string | null | undefined;
    readonly sketchSelection?: { readonly entityIds: readonly string[] } | undefined;
  },
  selectedConstraintLabel: string | null,
  blockedHint: string | null,
): string {
  const over = toolSnapshot.preview?.overConstraint;
  if (over) {
    return `Conflict · ${over.conflictValueText ?? 'size'} already sets this`;
  }
  if (blockedHint) {
    return blockedHint;
  }
  if (deps.measureHint) {
    return deps.measureHint;
  }
  if (activeSnap && activeSnap.kind !== 'none' && activeSnap.label) {
    return activeSnap.label;
  }
  return buildContextualHint(
    toolSnapshot.activeToolId,
    analysis,
    idleNode,
    deps.selectedConstraintId,
    deps.editContext.editingDimId,
    selectedConstraintLabel,
    deps.sketchSelection?.entityIds.length ?? 0,
  );
}
