import { describe, expect, it } from 'vitest';
import type { CameraState } from '@3da/core';
import { CUBE_GRAB_RAD_PER_PX, cubeGrabOrbit } from './cubeGrab';

const front: CameraState = {
  position: { x: 0, y: -100, z: 0 },
  target: { x: 0, y: 0, z: 0 },
  up: { x: 0, y: 0, z: 1 },
  zoom: 1,
  projection: 'orthographic',
};

describe('cubeGrabOrbit', () => {
  it('turns one radian per 36 px and follows the hand (drag right moves the camera to -x)', () => {
    expect(CUBE_GRAB_RAD_PER_PX).toBeCloseTo(1 / 36, 10);
    const next = cubeGrabOrbit(front, { x: 36, y: 0 });
    expect(next.position.x).toBeCloseTo(-100 * Math.sin(1), 3);
  });
});
