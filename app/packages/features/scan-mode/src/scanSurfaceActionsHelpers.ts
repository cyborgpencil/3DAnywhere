import type { FeatureHostContext, NodeId, Vec3Mm } from '@3da/core';
import type {
  ScanSurfaceChromeProps,
  ScanSurfaceOverlayPin,
  ScanSurfaceRecord,
  ScanSurfaceTrimPlaneAxis,
} from './scanSurfaceTypes';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';

export function read3DSketchPointsFromDoc(
  host: FeatureHostContext,
  sketchId: NodeId | null,
): Vec3Mm[] {
  if (!sketchId) return [];
  const node = host.document.getDocument().nodes[sketchId];
  if (node?.kind !== 'sketch' || node.space !== '3d') return [];
  const spline = Object.values(node.entities).find((e) => e.kind === 'spline');
  if (spline?.kind === 'spline') {
    const ids =
      spline.controlPointIds.length > 2 &&
      spline.controlPointIds[0] === spline.controlPointIds[spline.controlPointIds.length - 1]
        ? spline.controlPointIds.slice(0, -1)
        : spline.controlPointIds;
    return ids.flatMap((id) => {
      const e = node.entities[id];
      return e?.kind === 'point' ? [{ x: e.xMm, y: e.yMm, z: e.zMm ?? 0 }] : [];
    });
  }
  return Object.values(node.entities).flatMap((e) =>
    e.kind === 'point' ? [{ x: e.xMm, y: e.yMm, z: e.zMm ?? 0 }] : [],
  );
}

export function planeSpecFromAxis(axis: ScanSurfaceTrimPlaneAxis, offsetMm: number) {
  if (axis === 'XY') return { origin: { x: 0, y: 0, z: offsetMm }, normal: { x: 0, y: 0, z: 1 } };
  if (axis === 'XZ') return { origin: { x: 0, y: offsetMm, z: 0 }, normal: { x: 0, y: 1, z: 0 } };
  return { origin: { x: offsetMm, y: 0, z: 0 }, normal: { x: 1, y: 0, z: 0 } };
}

export function buildSelfIntPins(
  mesh: ScanSurfaceRecord['fitted']['mesh'],
  indices: readonly number[],
): ScanSurfaceOverlayPin[] {
  return indices.slice(0, 8).map((ti) => {
    const i0 = (mesh.indices[ti * 3] ?? 0) * 3;
    return {
      id: `inv-${String(ti)}`,
      positionMm: {
        x: mesh.positions[i0] ?? 0,
        y: mesh.positions[i0 + 1] ?? 0,
        z: mesh.positions[i0 + 2] ?? 0,
      },
      label: '!',
      kind: 'self-intersection',
    };
  });
}

export function buildSurfaceChromeProps(args: {
  readonly s: ScanSessionUiState;
  readonly bridge: ScanSessionBridge;
  readonly busy: boolean;
  readonly selectionCount: number;
  readonly sketch3dChoices: readonly { readonly id: NodeId; readonly name: string }[];
  readonly activeSurface: ScanSurfaceRecord | null;
  readonly fields: Omit<
    ScanSurfaceChromeProps,
    | 'activeScanId'
    | 'activeScanHasMesh'
    | 'selectionCount'
    | 'sketch3dChoices'
    | 'selectedSurfaceId'
    | 'busy'
    | 'onOpenInParts'
    | 'onClose'
  >;
  readonly onExitToParts: () => void;
}): ScanSurfaceChromeProps {
  const { s, bridge, busy, selectionCount, sketch3dChoices, activeSurface, fields, onExitToParts } =
    args;
  return {
    ...fields,
    activeScanId: s.activeScan?.id ?? null,
    activeScanHasMesh: Boolean(s.activeScan && bridge.getScanRecord(s.activeScan)?.cloud.mesh),
    selectionCount,
    sketch3dChoices,
    selectedSurfaceId: activeSurface?.id ?? null,
    busy,
    onOpenInParts: onExitToParts,
    onClose: () => {
      s.setActiveTool(null);
    },
  };
}
