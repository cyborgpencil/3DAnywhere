import type { BridgeSupportDirection, Vec3 } from '@3da/core';

const DIR_VECTORS: Readonly<Record<BridgeSupportDirection, Vec3>> = {
  '-z': { x: 0, y: 0, z: -1 },
  '+z': { x: 0, y: 0, z: 1 },
  '-x': { x: -1, y: 0, z: 0 },
  '+x': { x: 1, y: 0, z: 0 },
  '-y': { x: 0, y: -1, z: 0 },
  '+y': { x: 0, y: 1, z: 0 },
};

const FLIP_DIRS: Readonly<Record<BridgeSupportDirection, BridgeSupportDirection>> = {
  '-z': '+z',
  '+z': '-z',
  '-x': '+x',
  '+x': '-x',
  '-y': '+y',
  '+y': '-y',
};

/** Unit vector for a Support direction token (`'-z'` default). */
export function supportDirectionVector(dir: BridgeSupportDirection = '-z'): Vec3 {
  return DIR_VECTORS[dir];
}

/** Opposite Support direction token (for `Flip direction` recovery). */
export function flipSupportDirection(dir: BridgeSupportDirection = '-z'): BridgeSupportDirection {
  return FLIP_DIRS[dir];
}
