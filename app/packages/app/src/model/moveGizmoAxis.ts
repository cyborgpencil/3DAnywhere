import type { Vec3Mm } from '@3da/core';
import type { GizmoAxis, GizmoHandleId } from '@3da/render';

export function axisForHandle(handle: GizmoHandleId | null): GizmoAxis | null {
  if (handle === 'axis-x' || handle === 'plane-xy' || handle === 'rot-x' || handle === 'scale-x') {
    return 'x';
  }
  if (handle === 'axis-y' || handle === 'plane-yz' || handle === 'rot-y' || handle === 'scale-y') {
    return 'y';
  }
  if (handle === 'axis-z' || handle === 'plane-zx' || handle === 'rot-z' || handle === 'scale-z') {
    return 'z';
  }
  return null;
}

export function primaryAxisFromDelta(
  handle: GizmoHandleId | null,
  deltaMm: Vec3Mm,
): GizmoAxis | null {
  const fromHandle = axisForHandle(handle);
  if (fromHandle) return fromHandle;
  if (Math.abs(deltaMm.x) > 1e-6) return 'x';
  if (Math.abs(deltaMm.y) > 1e-6) return 'y';
  if (Math.abs(deltaMm.z) > 1e-6) return 'z';
  return null;
}
