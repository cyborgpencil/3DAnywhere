import type { NodeId } from '@3da/core';
import type { OutlinerRow } from './types';

export type OutlinerKeyAction =
  | { readonly kind: 'select'; readonly id: NodeId }
  | { readonly kind: 'toggle-collapse'; readonly id: NodeId }
  | { readonly kind: 'rename'; readonly id: NodeId; readonly name: string }
  | { readonly kind: 'delete'; readonly id: NodeId };

/** Resolves keyboard navigation and item shortcuts across visible Outliner tree rows. */
export function resolveOutlinerKeyAction(
  key: string,
  rows: readonly OutlinerRow[],
  selectedId: NodeId | null,
): OutlinerKeyAction | null {
  if (rows.length === 0) return null;
  const currentIndex = selectedId !== null ? rows.findIndex((row) => row.id === selectedId) : -1;
  if (key === 'Home') {
    const first = rows[0];
    return first ? { kind: 'select', id: first.id } : null;
  }
  if (key === 'End') {
    const last = rows[rows.length - 1];
    return last ? { kind: 'select', id: last.id } : null;
  }
  if (key === 'ArrowDown') {
    const nextIndex = currentIndex < 0 ? 0 : Math.min(rows.length - 1, currentIndex + 1);
    const next = rows[nextIndex];
    return next ? { kind: 'select', id: next.id } : null;
  }
  if (key === 'ArrowUp') {
    const prevIndex = currentIndex < 0 ? rows.length - 1 : Math.max(0, currentIndex - 1);
    const prev = rows[prevIndex];
    return prev ? { kind: 'select', id: prev.id } : null;
  }
  const selected = currentIndex >= 0 ? rows[currentIndex] : undefined;
  if (!selected) return null;
  if (key === 'ArrowRight' && selected.hasChildren && selected.collapsed) {
    return { kind: 'toggle-collapse', id: selected.id };
  }
  if (key === 'ArrowLeft' && selected.hasChildren && !selected.collapsed) {
    return { kind: 'toggle-collapse', id: selected.id };
  }
  if (key === 'F2' && !selected.locked) {
    return { kind: 'rename', id: selected.id, name: selected.name };
  }
  if ((key === 'Delete' || key === 'Backspace') && selected.canDelete) {
    return { kind: 'delete', id: selected.id };
  }
  return null;
}
