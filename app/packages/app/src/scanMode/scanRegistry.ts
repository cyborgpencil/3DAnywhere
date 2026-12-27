import {
  getScanNodes,
  type NodeId,
  type ProjectDocument,
  type ScanCropBoxMm,
  type ScanNode,
  type Vec3,
} from '@3da/core';
import type { ProjectStorage } from '@3da/io';
import type { WorldScanMesh, WorldScanSectionSlice } from '@3da/render';
import type { ScanPointCloudData } from './scanModeFeature';
import { loadScanModeFeature } from './scanModeLoader';

export type ScanOverlayMarker = {
  readonly id: number;
  readonly positionMm: Vec3;
  readonly label: string;
  readonly kind?: 'hole' | 'fragment' | undefined;
};

export type ScanRegistryRecord = {
  readonly id: NodeId;
  readonly cloud: ScanPointCloudData;
  readonly binaryBytes: Uint8Array;
  readonly revision: number;
  readonly originalAttachmentPath?: string | undefined;
  readonly originalBytes?: Uint8Array | undefined;
};

export type ScanPreviewOverlay = {
  readonly scanId: NodeId;
  readonly revision: number;
  readonly cropBox?: ScanCropBoxMm | null | undefined;
  readonly trimmedPositions?: Float32Array | null | undefined;
  readonly sectionSlice?: WorldScanSectionSlice | null | undefined;
  readonly heatmapMesh?: WorldScanMesh | null | undefined;
  readonly selectedTriangleIndices?: readonly number[] | null | undefined;
  readonly hiddenTriangleIndices?: readonly number[] | null | undefined;
  readonly markers?: readonly ScanOverlayMarker[] | null | undefined;
};

const MAX_VERSION_RECORDS = 24;
let records: Readonly<Record<NodeId, ScanRegistryRecord>> = {};
const versionRecords = new Map<string, ScanRegistryRecord>();
let previewOverlay: ScanPreviewOverlay | null = null;
let previewRevision = 0;
const listeners = new Set<() => void>();

function scanVersionKey(spec: {
  readonly id: NodeId;
  readonly byteLength: number;
  readonly pointCount: number;
  readonly triangleCount: number;
  readonly reconstructed: boolean;
}): string {
  return `${spec.id}:${String(spec.byteLength)}:${String(spec.pointCount)}:${String(spec.triangleCount)}:${spec.reconstructed ? '1' : '0'}`;
}

function storeVersionRecord(rec: ScanRegistryRecord): void {
  const key = scanVersionKey({
    id: rec.id,
    byteLength: rec.binaryBytes.byteLength,
    pointCount: rec.cloud.pointCount,
    triangleCount: rec.cloud.mesh ? rec.cloud.mesh.indices.length / 3 : 0,
    reconstructed: Boolean(rec.cloud.mesh),
  });
  if (versionRecords.has(key)) versionRecords.delete(key);
  versionRecords.set(key, rec);
  while (versionRecords.size > MAX_VERSION_RECORDS) {
    const oldest = versionRecords.keys().next().value;
    if (oldest === undefined) break;
    versionRecords.delete(oldest);
  }
}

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

export function getScanRecordForNode(
  node: Pick<ScanNode, 'id' | 'byteLength' | 'pointCount' | 'triangleCount' | 'reconstructed'>,
): ScanRegistryRecord | undefined {
  return versionRecords.get(scanVersionKey(node)) ?? records[node.id];
}

export function getScanPreviewOverlay(): ScanPreviewOverlay | null {
  return previewOverlay;
}

export function setScanPreviewOverlay(next: Omit<ScanPreviewOverlay, 'revision'> | null): void {
  if (next === null && previewOverlay === null) return;
  previewRevision += 1;
  previewOverlay = next ? { ...next, revision: previewRevision } : null;
  notify();
}

export function scanAttachmentPath(scanId: NodeId): string {
  return `scans/${scanId}.bin`;
}

export function scanOriginalAttachmentPath(scanId: NodeId, format: string): string {
  return `scans/${scanId}.orig.${format}`;
}

export function upsertScanRecord(
  id: NodeId,
  cloud: ScanPointCloudData,
  binaryBytes: Uint8Array,
  original?: { readonly path: string; readonly bytes: Uint8Array },
): ScanRegistryRecord {
  const prev = records[id];
  const next: ScanRegistryRecord = {
    id,
    cloud,
    binaryBytes,
    revision: (prev?.revision ?? 0) + 1,
    originalAttachmentPath: original?.path ?? prev?.originalAttachmentPath,
    originalBytes: original?.bytes ?? prev?.originalBytes,
  };
  records = { ...records, [id]: next };
  storeVersionRecord(next);
  notify();
  return next;
}

export function clearScanRegistry(): void {
  if (Object.keys(records).length === 0 && versionRecords.size === 0 && previewOverlay === null) {
    return;
  }
  records = {};
  versionRecords.clear();
  previewOverlay = null;
  notify();
}

export function getLiveScanAttachments(doc: ProjectDocument): Readonly<Record<string, Uint8Array>> {
  const out: Record<string, Uint8Array> = {};
  for (const node of getScanNodes(doc)) {
    const rec = getScanRecordForNode(node);
    if (!rec) continue;
    out[scanAttachmentPath(node.id)] = rec.binaryBytes;
    const origPath = rec.originalAttachmentPath ?? node.originalAttachmentPath;
    if (origPath && rec.originalBytes) {
      out[origPath] = rec.originalBytes;
    }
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
  versionRecords.clear();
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
      const origPath = node.originalAttachmentPath;
      const origBytes = origPath ? await storage.readAttachment(doc.id, origPath) : null;
      const rec: ScanRegistryRecord = {
        id: node.id,
        cloud,
        binaryBytes: bytes,
        revision: (records[node.id]?.revision ?? 0) + 1,
        originalAttachmentPath: origPath,
        originalBytes: origBytes ?? undefined,
      };
      next[node.id] = rec;
      storeVersionRecord(rec);
    } catch {
      // Skip corrupt scan payload safely.
    }
  }
  records = next;
  previewOverlay = null;
  notify();
}
