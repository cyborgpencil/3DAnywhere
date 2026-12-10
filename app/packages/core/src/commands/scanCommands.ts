import type { Command } from '../commands/types';
import { createCommand } from './createCommand';
import { addNodeCommand, removeNodeCommand } from './treeCommands';
import type { NodeId } from '../document/ids';
import type { ScanNode } from '../document/scanTypes';

export type ScanUpdatePatch = Partial<
  Pick<
    ScanNode,
    | 'name'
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
