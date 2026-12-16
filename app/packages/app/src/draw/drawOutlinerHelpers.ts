import {
  find2DFolder,
  isFeatureEnabled,
  moveSketchToDrawContainerCommand,
  removeDrawLayerCommand,
  removeSketchFromLayerCommand,
  removeSvgDocumentCommand,
  reorderDrawLayerCommand,
  type NodeId,
  type ProjectDocument,
  type SvgDocumentNode,
} from '@3da/core';
import type { OutlinerMenuAction, OutlinerRow } from '@3da/ui';
import { openExportSvgForDocument } from '../files/svgSession';
import type { AppRuntime } from '../runtime';
import {
  createSketchInsideDocument,
  getDrawLayersUiSnapshot,
  openDocumentSettingsPanel,
  openDrawLayersPanel,
  setActiveDrawLayerId,
  setActiveSvgDocumentId,
} from './drawLayersState';

function documentMenuActions(
  row: OutlinerRow,
  activeDocumentId: NodeId | null,
): OutlinerMenuAction[] {
  const isActive = row.id === activeDocumentId;
  return [
    {
      key: 'draw-doc-settings',
      label: 'Document Settings…',
      testId: `outliner-doc-settings-action-${row.id}`,
      run: () => {
        openDocumentSettingsPanel(row.id);
      },
    },
    {
      key: 'draw-doc-set-active',
      label: isActive ? 'Active Document' : 'Set as Active Document',
      testId: `outliner-set-active-doc-${row.id}`,
      disabled: isActive || row.locked,
      tooltip: row.locked ? 'Locked document cannot be active' : undefined,
      run: () => {
        setActiveSvgDocumentId(row.id);
      },
    },
    {
      key: 'draw-doc-export-svg',
      label: 'Export Document SVG…',
      testId: `outliner-export-doc-svg-${row.id}`,
      run: () => {
        setActiveSvgDocumentId(row.id);
        openExportSvgForDocument(row.id);
      },
    },
  ];
}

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
  if (parent?.kind === 'svg-document') {
    const action: OutlinerMenuAction = {
      key: 'draw-remove-from-doc',
      label: 'Remove from Document',
      testId: `outliner-remove-from-doc-${row.id}`,
      disabled: row.locked || parent.locked,
      run: () => {
        const folderId = find2DFolder(runtime.store.getDocument())?.id ?? runtime.nextId();
        runtime.store.dispatch(moveSketchToDrawContainerCommand(row.id, folderId));
      },
    };
    return { ...row, extraMenuActions: [...(row.extraMenuActions ?? []), action] };
  }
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

function decorateSvgDocRow(
  _node: SvgDocumentNode,
  row: OutlinerRow,
  activeDocumentId: NodeId | null,
  runtime: AppRuntime,
): OutlinerRow {
  const newSketchAction: OutlinerMenuAction = {
    key: 'draw-doc-new-sketch',
    label: 'New Sketch in Document',
    testId: `outliner-new-sketch-in-doc-${row.id}`,
    disabled: row.locked,
    run: () => {
      createSketchInsideDocument(runtime, row.id);
    },
  };
  return {
    ...row,
    ...(row.id === activeDocumentId ? { isActiveComponent: true } : {}),
    extraButton: {
      label: 'Edit',
      testId: `outliner-doc-settings-${row.id}`,
      onClick: () => {
        openDocumentSettingsPanel(row.id);
      },
    },
    extraMenuActions: [
      ...(row.extraMenuActions ?? []),
      ...documentMenuActions(row, activeDocumentId),
      newSketchAction,
    ],
  };
}

/** Decorates Outliner rows with 2D folder, DrawLayerNode, and SvgDocumentNode controls. */
export function decorateDrawOutlinerRows(
  doc: ProjectDocument,
  rows: readonly OutlinerRow[],
  activeLayerId: NodeId | null,
  runtime: AppRuntime,
  activeDocumentId: NodeId | null = getDrawLayersUiSnapshot().activeDocumentId,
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
      return {
        ...row,
        ...(node?.kind === 'draw-layer' ? { colorDotHex: node.color } : {}),
        ...(row.id === activeLayerId ? { isActiveComponent: true } : {}),
        extraMenuActions: [
          ...(row.extraMenuActions ?? []),
          ...layerMenuActions(row, activeLayerId),
        ],
      };
    }
    if (row.kind === 'svg-document') {
      const node = doc.nodes[row.id];
      if (node?.kind === 'svg-document') {
        return decorateSvgDocRow(node, row, activeDocumentId, runtime);
      }
    }
    if (row.kind === 'sketch') {
      return decorateSketchInLayer(doc, row, runtime);
    }
    return row;
  });
}

/** Deletes a DrawLayerNode or SvgDocumentNode non-destructively (keeps child sketches). */
export function dispatchDrawOutlinerDelete(runtime: AppRuntime, id: NodeId): boolean {
  const node = runtime.store.getDocument().nodes[id];
  if (node?.kind === 'draw-layer') {
    runtime.store.dispatch(removeDrawLayerCommand(id, 'keep-sketches'));
    return true;
  }
  if (node?.kind === 'svg-document') {
    runtime.store.dispatch(removeSvgDocumentCommand(id, 'keep-sketches'));
    if (getDrawLayersUiSnapshot().activeDocumentId === id) {
      setActiveSvgDocumentId(null);
    }
    return true;
  }
  return false;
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
