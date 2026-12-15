import {
  find2DFolder,
  isFeatureEnabled,
  moveSketchToDrawContainerCommand,
  removeDrawLayerCommand,
  removeSketchFromLayerCommand,
  reorderDrawLayerCommand,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { OutlinerMenuAction, OutlinerRow } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import { openDrawLayersPanel, setActiveDrawLayerId } from './drawLayersState';

function layerMenuActions(row: OutlinerRow, activeLayerId: NodeId | null): OutlinerMenuAction[] {
  const isActive = row.id === activeLayerId;
  return [
    {
      key: 'draw-set-active-layer',
      label: isActive ? 'Active 2D Layer' : 'Set as Active Layer',
      testId: `outliner-set-active-layer-${row.id}`,
      disabled: isActive || row.locked,
      tooltip: row.locked ? 'Locked layer cannot be active' : undefined,
      run: () => {
        setActiveDrawLayerId(row.id);
      },
    },
    {
      key: 'draw-open-layers',
      label: 'Manage 2D Layers…',
      testId: `outliner-manage-layers-${row.id}`,
      run: () => {
        openDrawLayersPanel();
      },
    },
  ];
}

function decorateSketchInLayer(
  doc: ProjectDocument,
  row: OutlinerRow,
  runtime: AppRuntime,
): OutlinerRow {
  const parent = row.parentId ? doc.nodes[row.parentId] : undefined;
  if (parent?.kind !== 'draw-layer') return row;
  const action: OutlinerMenuAction = {
    key: 'draw-remove-from-layer',
    label: 'Remove from Layer',
    testId: `outliner-remove-from-layer-${row.id}`,
    disabled: row.locked || parent.locked,
    run: () => {
      const folderId = find2DFolder(runtime.store.getDocument())?.id ?? runtime.nextId();
      runtime.store.dispatch(removeSketchFromLayerCommand(row.id, folderId));
    },
  };
  return { ...row, extraMenuActions: [...(row.extraMenuActions ?? []), action] };
}

/** Decorates Outliner rows with 2D folder, DrawLayerNode swatches, active state, and layer menus. */
export function decorateDrawOutlinerRows(
  doc: ProjectDocument,
  rows: readonly OutlinerRow[],
  activeLayerId: NodeId | null,
  runtime: AppRuntime,
): readonly OutlinerRow[] {
  if (!isFeatureEnabled('drawMode')) return rows;
  return rows.map((row) => {
    if (row.role === '2d') {
      return {
        ...row,
        extraButton: {
          label: 'Layers',
          testId: 'outliner-open-draw-layers',
          onClick: openDrawLayersPanel,
        },
      };
    }
    if (row.kind === 'draw-layer') {
      const node = doc.nodes[row.id];
      const isActive = row.id === activeLayerId;
      return {
        ...row,
        ...(node?.kind === 'draw-layer' ? { colorDotHex: node.color } : {}),
        ...(isActive ? { isActiveComponent: true } : {}),
        extraMenuActions: [
          ...(row.extraMenuActions ?? []),
          ...layerMenuActions(row, activeLayerId),
        ],
      };
    }
    if (row.kind === 'sketch') {
      return decorateSketchInLayer(doc, row, runtime);
    }
    return row;
  });
}

/** Deletes a DrawLayerNode non-destructively (promotes child sketches up to the 2D folder). */
export function dispatchDrawOutlinerDelete(runtime: AppRuntime, id: NodeId): boolean {
  const node = runtime.store.getDocument().nodes[id];
  if (node?.kind !== 'draw-layer') return false;
  runtime.store.dispatch(removeDrawLayerCommand(id, 'keep-sketches'));
  return true;
}

/** Reorders a DrawLayerNode inside the 2D folder or SvgDocument. */
export function dispatchDrawOutlinerMove(
  runtime: AppRuntime,
  id: NodeId,
  direction: 1 | -1,
): boolean {
  const doc = runtime.store.getDocument();
  const node = doc.nodes[id];
  if (node?.kind !== 'draw-layer' || node.parentId === null) return false;
  const parent = doc.nodes[node.parentId];
  if (!parent || !('childIds' in parent)) return false;
  const layerPositions = parent.childIds
    .map((cid, i) => (doc.nodes[cid]?.kind === 'draw-layer' ? i : -1))
    .filter((i) => i >= 0);
  const pos = layerPositions.indexOf(parent.childIds.indexOf(id));
  const targetIndex = pos >= 0 ? layerPositions[pos + direction] : undefined;
  if (targetIndex !== undefined) {
    runtime.store.dispatch(reorderDrawLayerCommand(id, targetIndex));
  }
  return true;
}

/** Reparents a SketchNode into the 2D folder, a DrawLayerNode, or an SvgDocumentNode. */
export function dispatchDrawOutlinerReparent(
  runtime: AppRuntime,
  nodeId: NodeId,
  newParentId: NodeId,
  showToast?: (text: string, tone?: 'success' | 'warn') => void,
): boolean {
  const doc = runtime.store.getDocument();
  const node = doc.nodes[nodeId];
  const target = doc.nodes[newParentId];
  if (node?.kind !== 'sketch' || !target) return false;
  const isDrawContainer =
    target.kind === 'draw-layer' ||
    target.kind === 'svg-document' ||
    (target.kind === 'folder' && target.role === '2d');
  if (!isDrawContainer) return false;
  if (target.locked) {
    showToast?.('Target layer is locked', 'warn');
    return true;
  }
  runtime.store.dispatch(moveSketchToDrawContainerCommand(nodeId, newParentId));
  return true;
}
