import { getScanNodes, type NodeId, type ProjectDocument, type ScanCropBoxMm } from '@3da/core';
import type { ProjectStorage } from '@3da/io';
import type { WorldScanSectionSlice } from '@3da/render';
import type { ScanPointCloudData } from './scanModeFeature';
import { loadScanModeFeature } from './scanModeLoader';

export type ScanRegistryRecord = {
  readonly id: NodeId;
  readonly cloud: ScanPointCloudData;
  readonly binaryBytes: Uint8Array;
  readonly revision: number;
};

export type ScanPreviewOverlay = {
  readonly scanId: NodeId;
  readonly revision: number;
  readonly cropBox?: ScanCropBoxMm | null | undefined;
  readonly trimmedPositions?: Float32Array | null | undefined;
  readonly sectionSlice?: WorldScanSectionSlice | null | undefined;
};

let records: Readonly<Record<NodeId, ScanRegistryRecord>> = {};
let previewOverlay: ScanPreviewOverlay | null = null;
let previewRevision = 0;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of [...listeners]) {
    listener();
  }
}

export function subscribeScans(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getScanRecordsSnapshot(): Readonly<Record<NodeId, ScanRegistryRecord>> {
  return records;
}

export function getScanPreviewOverlay(): ScanPreviewOverlay | null {
  return previewOverlay;
}

export function setScanPreviewOverlay(next: Omit<ScanPreviewOverlay, 'revision'> | null): void {
  previewRevision += 1;
  previewOverlay = next ? { ...next, revision: previewRevision } : null;
  notify();
}

export function scanAttachmentPath(scanId: NodeId): string {
  return `scans/${scanId}.bin`;
}

export function upsertScanRecord(
  id: NodeId,
  cloud: ScanPointCloudData,
  binaryBytes: Uint8Array,
): ScanRegistryRecord {
  const prev = records[id];
  const next: ScanRegistryRecord = {
    id,
    cloud,
    binaryBytes,
    revision: (prev?.revision ?? 0) + 1,
  };
  records = { ...records, [id]: next };
  notify();
  return next;
}

export function clearScanRegistry(): void {
  if (Object.keys(records).length === 0 && previewOverlay === null) return;
  records = {};
  previewOverlay = null;
  notify();
}

export function getLiveScanAttachments(doc: ProjectDocument): Readonly<Record<string, Uint8Array>> {
  const out: Record<string, Uint8Array> = {};
  for (const node of getScanNodes(doc)) {
    const rec = records[node.id];
    if (rec) out[scanAttachmentPath(node.id)] = rec.binaryBytes;
  }
  return out;
}

export async function reloadProjectScans(
  storage: ProjectStorage,
  doc: ProjectDocument,
): Promise<void> {
  const nodes = getScanNodes(doc);
  if (nodes.length === 0) {
    clearScanRegistry();
    return;
  }
  const mod = await loadScanModeFeature();
  const next: Record<NodeId, ScanRegistryRecord> = {};
  for (const node of nodes) {
    const bytes = await storage.readAttachment(doc.id, scanAttachmentPath(node.id));
    if (!bytes) continue;
    try {
      const decoded = mod.decodeScanBinary(bytes);
      const cloud = mod.buildPointCloudData(
        decoded.positions,
        decoded.normals,
        decoded.colors,
        decoded.mesh,
      );
      next[node.id] = {
        id: node.id,
        cloud,
        binaryBytes: bytes,
        revision: (records[node.id]?.revision ?? 0) + 1,
      };
    } catch {
      // Skip corrupt scan payload safely.
    }
  }
  records = next;
  previewOverlay = null;
  notify();
}
