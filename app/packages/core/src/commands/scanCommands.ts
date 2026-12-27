import type { Command } from '../commands/types';
import { createCommand } from './createCommand';
import { addNodeCommand, removeNodeCommand } from './treeCommands';
import type { NodeId } from '../document/ids';
import type { ScanNode, ScanReFeatureRecord, ScanSelectionSet } from '../document/scanTypes';

export type ScanUpdatePatch = Partial<
  Pick<
    ScanNode,
    | 'name'
    | 'visible'
    | 'locked'
    | 'sourceUnits'
    | 'scaleFactor'
    | 'colorHex'
    | 'opacity'
    | 'transform'
    | 'pointCount'
    | 'displayedPointCount'
    | 'hasNormals'
    | 'hasColors'
    | 'triangleCount'
    | 'boundsMm'
    | 'cropBoxMm'
    | 'outlierSigma'
    | 'decimationTargetFaces'
    | 'reconstructed'
    | 'byteLength'
    | 'originalPointCount'
    | 'originalTriangleCount'
    | 'originalAttachmentPath'
    | 'workingAutoSimplified'
  >
>;

/** Adds a ScanNode to its parent component/folder in one undoable command. */
export function addScanNodeCommand(node: ScanNode): Command {
  return addNodeCommand(node);
}

/** Updates persisted metadata on an existing ScanNode. */
export function updateScanNodeCommand(
  scanId: NodeId,
  patch: ScanUpdatePatch,
  label = 'Update scan',
): Command {
  return createCommand('scan.update', label, (draft) => {
    const node = draft.nodes[scanId];
    if (node?.kind !== 'scan') return;
    Object.assign(node, patch);
  });
}

/** Removes a ScanNode and detaches it from its parent container. */
export function removeScanNodeCommand(scanId: NodeId): Command {
  return removeNodeCommand(scanId);
}

/** Sets whether reference scans remain visible while working in Parts Mode. */
export function setScanReferenceVisibilityInPartCommand(visible: boolean): Command {
  return createCommand(
    'scanRe.refVisibility',
    visible ? 'Show scans in Parts Mode' : 'Hide scans in Parts Mode',
    (draft) => {
      draft.scanRe = { ...(draft.scanRe ?? {}), referenceVisibleInPart: visible };
    },
  );
}

/** Adds or replaces a saved scan triangle selection set. */
export function upsertScanSelectionCommand(selection: ScanSelectionSet): Command {
  return createCommand('scanRe.selection.upsert', 'Save scan selection', (draft) => {
    const cur = draft.scanRe ?? {};
    const list = [...(cur.selections ?? [])];
    const writable = { ...selection, triangleIndices: [...selection.triangleIndices] };
    const idx = list.findIndex((s) => s.id === selection.id);
    if (idx >= 0) list[idx] = writable;
    else list.push(writable);
    draft.scanRe = { ...cur, selections: list };
  });
}

/** Removes a saved scan triangle selection set by id. */
export function removeScanSelectionCommand(selectionId: string): Command {
  return createCommand('scanRe.selection.remove', 'Remove scan selection', (draft) => {
    if (!draft.scanRe?.selections) return;
    draft.scanRe = {
      ...draft.scanRe,
      selections: draft.scanRe.selections.filter((s) => s.id !== selectionId),
    };
  });
}

/** Adds or replaces a persisted reverse-engineering feature record linked to a scan. */
export function upsertScanReFeatureCommand(feature: ScanReFeatureRecord): Command {
  return createCommand('scanRe.feature.upsert', feature.name, (draft) => {
    const cur = draft.scanRe ?? {};
    const list = [...(cur.features ?? [])];
    const idx = list.findIndex((f) => f.id === feature.id);
    if (idx >= 0) list[idx] = feature;
    else list.push(feature);
    draft.scanRe = { ...cur, features: list };
  });
}
