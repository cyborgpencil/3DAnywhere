import { useMemo, useSyncExternalStore } from 'react';
import { getScanNodes, type ProjectDocument } from '@3da/core';
import type { WorldScanCloud } from '@3da/render';
import {
  getScanPreviewOverlay,
  getScanRecordForNode,
  getScanRecordsSnapshot,
  subscribeScans,
} from './scanRegistry';

/** Subscribes to ScanRegistry records + preview overlays and returns retained WorldScanClouds. */
export function useScanWorldClouds(
  doc: ProjectDocument,
  inScanMode = true,
): readonly WorldScanCloud[] {
  const records = useSyncExternalStore(subscribeScans, getScanRecordsSnapshot);
  const overlay = useSyncExternalStore(subscribeScans, getScanPreviewOverlay);
  const refVisibleInPart = doc.scanRe?.referenceVisibleInPart ?? true;
  return useMemo(() => {
    const nodes = getScanNodes(doc);
    const clouds: WorldScanCloud[] = [];
    for (const node of nodes) {
      const rec = getScanRecordForNode(node) ?? records[node.id];
      if (!rec) continue;
      const isOverlaid = overlay !== null && overlay.scanId === node.id;
      const visible = node.visible && (inScanMode || refVisibleInPart);
      clouds.push({
        id: node.id,
        revision: rec.revision * 1_000_000 + (isOverlaid ? overlay.revision : 0),
        positions: rec.cloud.displayedPositions,
        colors: rec.cloud.displayedColors,
        visible,
        colorHex: node.colorHex,
        opacity: node.opacity,
        transform: node.transform,
        cropBox: isOverlaid ? (overlay.cropBox ?? node.cropBoxMm) : node.cropBoxMm,
        trimmedPositions: isOverlaid ? overlay.trimmedPositions : null,
        sectionSlice: isOverlaid ? overlay.sectionSlice : null,
        heatmapMesh:
          isOverlaid && (inScanMode || refVisibleInPart) ? (overlay.heatmapMesh ?? null) : null,
        selectedTriangleIndices: isOverlaid
          ? (overlay.selectedTriangleIndices ?? undefined)
          : undefined,
        hiddenTriangleIndices: isOverlaid
          ? (overlay.hiddenTriangleIndices ?? undefined)
          : undefined,
        reconstructedMesh: rec.cloud.mesh
          ? {
              positions: rec.cloud.mesh.positions,
              indices: rec.cloud.mesh.indices,
              normals: rec.cloud.mesh.normals,
            }
          : null,
      });
    }
    return clouds;
  }, [doc, records, overlay, inScanMode, refVisibleInPart]);
}
