import type { Vec3 } from './types';

export type CameraProjection = 'orthographic' | 'perspective';

/** Ephemeral camera/view state kept separate from ProjectDocument and undo history. */
export type CameraState = {
  readonly position: Vec3;
  readonly target: Vec3;
  readonly up: Vec3;
  readonly projection: CameraProjection;
  readonly zoom: number;
};
