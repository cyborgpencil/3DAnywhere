import { useRef, type ReactElement } from 'react';
import type { CameraState, DisplayUnit, Vec3Mm } from '@3da/core';
import { faceCorners, faceNormal, type PolygonMesh } from '@3da/mesh';
import { useLiveOverlayCamera } from '../camera/useCameraSelectors';
import { LazyExtrudeDepthHandle } from '../panels/LazyPanels';
import { getLoadedWorldView } from '../world/worldViewLoader';

export type MeshExtrudeHandleProps = {
  readonly mesh: PolygonMesh;
  readonly faceIndices: readonly number[];
  readonly distanceMm: number;
  readonly direction: 'normal' | 'z';
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly displayUnit: DisplayUnit;
  readonly onChangeDistance: (distanceMm: number) => void;
};

function computeFaceSelectionAxis(
  mesh: PolygonMesh,
  faceIndices: readonly number[],
  direction: 'normal' | 'z',
): { readonly baseMm: Vec3Mm; readonly dir: Vec3Mm } | null {
  if (faceIndices.length === 0) return null;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let count = 0;
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (const f of faceIndices) {
    const corners = faceCorners(mesh, f);
    for (const v of corners) {
      sx += mesh.positionsMm[v * 3] ?? 0;
      sy += mesh.positionsMm[v * 3 + 1] ?? 0;
      sz += mesh.positionsMm[v * 3 + 2] ?? 0;
      count += 1;
    }
    const n = faceNormal(mesh, f);
    nx += n[0];
    ny += n[1];
    nz += n[2];
  }
  if (count === 0) return null;
  const baseMm: Vec3Mm = { x: sx / count, y: sy / count, z: sz / count };
  if (direction === 'z') return { baseMm, dir: { x: 0, y: 0, z: 1 } };
  const len = Math.hypot(nx, ny, nz);
  return {
    baseMm,
    dir: len < 1e-9 ? { x: 0, y: 0, z: 1 } : { x: nx / len, y: ny / len, z: nz / len },
  };
}

/** Interactive orange canvas arrow for Mesh Extrude Face (`mesh-mode-06`, `mesh-mode-07`). */
export function MeshExtrudeHandleOverlay(props: MeshExtrudeHandleProps): ReactElement | null {
  const offsetRef = useRef(0);
  const camera = useLiveOverlayCamera(props.camera);
  const mod = getLoadedWorldView();
  if (!mod) return null;
  const axis = computeFaceSelectionAxis(props.mesh, props.faceIndices, props.direction);
  if (!axis) return null;
  const tipOffset = props.distanceMm + (props.distanceMm >= 0 ? 10 : -10);
  const tipMm: Vec3Mm = {
    x: axis.baseMm.x + axis.dir.x * tipOffset,
    y: axis.baseMm.y + axis.dir.y * tipOffset,
    z: axis.baseMm.z + axis.dir.z * tipOffset,
  };
  const base = mod.projectWorldToScreen(axis.baseMm, camera, props.viewport);
  const tip = mod.projectWorldToScreen(tipMm, camera, props.viewport);
  if (!base.visible || !tip.visible) return null;
  const reachAt = (point: { x: number; y: number }): number | null =>
    mod.projectRayOntoAxis(mod.screenRayAt(point, camera, props.viewport), axis.baseMm, axis.dir);
  const unitSuffix = props.displayUnit === 'in' ? 'in' : 'mm';
  const displayVal = props.displayUnit === 'in' ? props.distanceMm / 25.4 : props.distanceMm;
  return (
    <LazyExtrudeDepthHandle
      base={base}
      tip={tip}
      viewport={props.viewport}
      valueText={`${displayVal >= 0 ? '+' : ''}${displayVal.toFixed(2)} ${unitSuffix}`}
      onDragStart={(point) => {
        const reach = reachAt(point);
        offsetRef.current = reach === null ? 0 : props.distanceMm - reach;
      }}
      onDragMove={(point) => {
        const reach = reachAt(point);
        if (reach === null) return;
        props.onChangeDistance(Math.round((reach + offsetRef.current) * 100) / 100);
      }}
      onDragEnd={() => {
        offsetRef.current = 0;
      }}
    />
  );
}
