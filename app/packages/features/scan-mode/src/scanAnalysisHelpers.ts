import { useCallback } from 'react';
import type { Vec3, Vec3Mm } from '@3da/core';
import type {
  ScanAnalysisOverlayState,
  ScanAnalysisPin,
  ScanAnalysisSourceItem,
  ScanSectionCutSpec,
} from './scanAnalysisTypes';
import type { ScanSessionUiState } from './scanSessionBridge';

export function useAnalysisProbeHandler(
  probeActive: boolean,
  setPins: (fn: (cur: readonly ScanAnalysisPin[]) => readonly ScanAnalysisPin[]) => void,
  s: ScanSessionUiState,
  target: ScanAnalysisSourceItem | null,
) {
  return useCallback(
    (worldPt: Vec3Mm): boolean => {
      if (!probeActive || !target || !s.feature?.probeDeviationAtPoint) return false;
      const hit = s.feature.probeDeviationAtPoint(worldPt, target.mesh, {
        targetTransform: target.transform,
      });
      setPins((cur) => [
        ...cur,
        {
          id: `probe-${String(cur.length + 1)}`,
          positionMm: worldPt,
          label: `${hit.valueMm >= 0 ? '+' : ''}${hit.valueMm.toFixed(2)} mm`,
          valueMm: hit.valueMm,
          kind: 'probe',
        },
      ]);
      return true;
    },
    [probeActive, s.feature, setPins, target],
  );
}

export function worldPositionsForSource(src: ScanAnalysisSourceItem): Float32Array {
  const tf = src.transform;
  const p = src.mesh.positions;
  if (!tf) return p;
  const rx = (tf.rotationDeg.x * Math.PI) / 180;
  const ry = (tf.rotationDeg.y * Math.PI) / 180;
  const rz = (tf.rotationDeg.z * Math.PI) / 180;
  const hasRot = Math.abs(rx) > 1e-6 || Math.abs(ry) > 1e-6 || Math.abs(rz) > 1e-6;
  const tx = tf.positionMm.x;
  const ty = tf.positionMm.y;
  const tz = tf.positionMm.z;
  if (!hasRot && Math.abs(tx) < 1e-6 && Math.abs(ty) < 1e-6 && Math.abs(tz) < 1e-6) return p;
  const out = new Float32Array(p.length);
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  for (let i = 0; i < p.length; i += 3) {
    let x = p[i] ?? 0;
    let y = p[i + 1] ?? 0;
    let z = p[i + 2] ?? 0;
    if (hasRot) {
      const y1 = y * cx - z * sx;
      const z1 = y * sx + z * cx;
      const x2 = x * cy + z1 * sy;
      const z2 = -x * sy + z1 * cy;
      x = x2 * cz - y1 * sz;
      y = x2 * sz + y1 * cz;
      z = z2;
    }
    out[i] = x + tx;
    out[i + 1] = y + ty;
    out[i + 2] = z + tz;
  }
  return out;
}

export function buildAnalysisOverlayState(
  activeTool: ScanSessionUiState['activeTool'],
  pins: readonly ScanAnalysisPin[],
  probeActive: boolean,
  sectionCut: ScanSectionCutSpec,
  originMm: Vec3Mm,
): ScanAnalysisOverlayState {
  const normal: Vec3 =
    sectionCut.plane === 'XY'
      ? { x: 0, y: 0, z: 1 }
      : sectionCut.plane === 'XZ'
        ? { x: 0, y: 1, z: 0 }
        : { x: 1, y: 0, z: 0 };
  return {
    pins,
    probeActive: activeTool === 'analyze' && probeActive,
    cutHandle:
      activeTool === 'analyze' && sectionCut.enabled
        ? { originMm, normal, offsetMm: sectionCut.offsetMm, plane: sectionCut.plane }
        : null,
  };
}
