import { describe, expect, it } from 'vitest';
import type { CameraState } from '@3da/core';
import {
  blueprintViewFromCamera,
  blueprintViewsEqual,
  cameraFromBlueprintView,
} from './blueprintViewMath';

const camera: CameraState = {
  position: { x: 100, y: 0, z: 0 },
  target: { x: 0, y: 0, z: 0 },
  up: { x: 0, y: 0, z: 1 },
  projection: 'orthographic',
  zoom: 1.5,
};

describe('blueprint view math', () => {
  it('reads the box view from the camera direction, up and zoom', () => {
    const view = blueprintViewFromCamera(camera);
    expect(view.dir).toEqual({ x: 1, y: 0, z: 0 });
    expect(view.up).toEqual({ x: 0, y: 0, z: 1 });
    expect(view.zoom).toBe(1.5);
  });

  it('snaps the camera to a box view while keeping target and distance', () => {
    const snapped = cameraFromBlueprintView(camera, {
      dir: { x: 0, y: 1, z: 0 },
      up: { x: 0, y: 0, z: 1 },
      zoom: 3,
    });
    expect(snapped.position.x).toBeCloseTo(0, 6);
    expect(snapped.position.y).toBeCloseTo(100, 6);
    expect(snapped.target).toEqual(camera.target);
    expect(snapped.zoom).toBe(3);
    expect(snapped.projection).toBe('orthographic');
  });

  it('round-trips a view through the camera', () => {
    const view = { dir: { x: 0, y: -1, z: 0 }, up: { x: 0, y: 0, z: 1 }, zoom: 2 };
    expect(
      blueprintViewsEqual(blueprintViewFromCamera(cameraFromBlueprintView(camera, view)), view),
    ).toBe(true);
    expect(blueprintViewsEqual(view, { ...view, zoom: 2.5 })).toBe(false);
  });

  it('falls back to a safe view for a degenerate camera', () => {
    const view = blueprintViewFromCamera({ ...camera, position: camera.target, zoom: -1 });
    expect(view.dir).toEqual({ x: 0, y: 0, z: 1 });
    expect(view.zoom).toBe(1);
  });
});
