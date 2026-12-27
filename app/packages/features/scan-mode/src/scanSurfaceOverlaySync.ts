import { useEffect } from 'react';
import type { Vec3, Vec3Mm } from '@3da/core';
import type { ScanSurfaceOverlayPin, ScanSurfaceTab } from './scanSurfaceTypes';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';
import type { useSketch3dHandlers } from './useScanSketch3dActions';
import type { useScanSurfaceP1Actions } from './useScanSurfaceP1Actions';

export type ScanSurfaceOverlayPayload = {
  readonly active: boolean;
  readonly pickingActive: boolean;
  readonly curvePoints3D: readonly Vec3Mm[];
  readonly curveClosed: boolean;
  readonly boundaryLoops3D: readonly (readonly Vec3Mm[])[];
  readonly quadEdges?:
    readonly { readonly a: Vec3Mm; readonly b: Vec3Mm; readonly crease: boolean }[] | undefined;
  readonly pins: readonly ScanSurfaceOverlayPin[];
  readonly statusBadge: {
    readonly positionMm: Vec3Mm;
    readonly label: string;
    readonly pass: boolean;
  } | null;
  readonly onPickRay?: ((origin: Vec3, dir: Vec3) => void) | undefined;
};

/** Keeps the viewport-projected 3D sketch, trim loop, and F4.4 quad cage overlay synchronized. */
export function useSurfaceOverlaySync(
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  sk: ReturnType<typeof useSketch3dHandlers>,
  boundaryLoops: readonly (readonly Vec3Mm[])[],
  selfIntPins: readonly ScanSurfaceOverlayPin[],
  p1: ReturnType<typeof useScanSurfaceP1Actions>,
  tab: ScanSurfaceTab,
): void {
  useEffect(() => {
    const active = s.active && (s.activeTool === 'sketch-3d' || s.activeTool === 'surface');
    if (!active) {
      bridge.setSurfaceOverlay?.(null);
      return;
    }
    const isSketch = s.activeTool === 'sketch-3d';
    const isQuad = !isSketch && tab === 'quad';
    const pins: readonly ScanSurfaceOverlayPin[] = isSketch
      ? sk.points.map((p, idx) => ({
          id: p.id,
          positionMm: p.point,
          label: `P${String(idx + 1)}`,
          kind: 'sketch3d-pt',
          pass: p.pass,
        }))
      : isQuad
        ? p1.quadOverlayPins
        : selfIntPins;
    const firstPt = sk.points[0]?.point;
    bridge.setSurfaceOverlay?.({
      active: true,
      pickingActive: isSketch,
      curvePoints3D: isSketch ? sk.curvePts : [],
      curveClosed: sk.closed,
      boundaryLoops3D: isSketch ? [] : tab === 'ops' ? p1.opsLoops : boundaryLoops,
      quadEdges: isQuad ? p1.quadOverlayEdges : [],
      pins,
      statusBadge:
        isSketch && firstPt
          ? {
              positionMm: firstPt,
              label: `Max ${sk.metrics.maxDistMm.toFixed(2)} mm`,
              pass: sk.metrics.withinTolPct >= 95,
            }
          : null,
      onPickRay: isSketch ? sk.onPickRay : undefined,
    });
  }, [
    boundaryLoops,
    bridge,
    p1.opsLoops,
    p1.quadOverlayEdges,
    p1.quadOverlayPins,
    s.active,
    s.activeTool,
    selfIntPins,
    sk.closed,
    sk.curvePts,
    sk.metrics,
    sk.onPickRay,
    sk.points,
    tab,
  ]);
}
