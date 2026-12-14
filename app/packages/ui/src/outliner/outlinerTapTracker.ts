import type { OutlinerRow } from './types';
import type { NodeId } from '@3da/core';
import type { OutlinerPanelProps, OutlinerSelectModifiers } from './OutlinerPanel';

export type OutlinerTapTracker = {
  lastRowId: NodeId | null;
  lastTapMs: number;
  lastDoubleRowId: NodeId | null;
  lastDoubleMs: number;
  lastPointerIsMouse: boolean;
};

/** Creates a shared multi-row tap/double-tap tracker for an Outliner list. */
export function createOutlinerTapTracker(): OutlinerTapTracker {
  return {
    lastRowId: null,
    lastTapMs: 0,
    lastDoubleRowId: null,
    lastDoubleMs: 0,
    lastPointerIsMouse: false,
  };
}

export function triggerRowDoubleSelect(
  row: OutlinerRow,
  panel: OutlinerPanelProps,
  modifiers: OutlinerSelectModifiers,
): void {
  if (panel.onDoubleSelect) {
    panel.onDoubleSelect(row.id, modifiers);
    return;
  }
  if (row.kind === 'sketch') panel.onEditSketch?.(row.id);
  else if (row.canEditConstruct && !row.locked) panel.onEditConstructNode?.(row.id);
}
