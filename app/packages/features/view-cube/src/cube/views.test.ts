import { createDefaultCamera } from '@3da/core';
import { describe, expect, it } from 'vitest';
import {
  cameraForNamedView,
  classifyNamedView,
  formatViewLabel,
  isSketchNormalView,
  lookAtSketchPlane,
  namedViewFromCubePick,
  rollCamera,
  SKETCH_PLANE_NORMALS,
  toggleProjection,
  viewModeFromCamera,
} from './views';

describe('view cube named views and sketch-normal detection', () => {
  it('maps named views, sketch-normal detection, Look at, 90° rolls, and projection toggle', () => {
    const cam = createDefaultCamera();
    expect(classifyNamedView(cam)).toBe('top');
    expect(formatViewLabel(cam)).toBe('Top · Ortho');
    expect(isSketchNormalView(cam, SKETCH_PLANE_NORMALS.xy)).toBe(true);
    expect(viewModeFromCamera(cam, SKETCH_PLANE_NORMALS.xy)).toBe('sketch');

    expect(namedViewFromCubePick('top', 0.5, 0.5)).toBe('top');
    expect(namedViewFromCubePick('front', 0.5, 0.5)).toBe('front');
    expect(namedViewFromCubePick('top', 0.5, 0.05)).toBe('edge-top-front');
    expect(namedViewFromCubePick('top', 0.95, 0.5)).toBe('edge-top-right');
    expect(namedViewFromCubePick('top', 0.95, 0.95)).toBe('iso-ne');
    expect(namedViewFromCubePick('top', 0.05, 0.95)).toBe('iso-nw');
    expect(namedViewFromCubePick('top', 0.95, 0.05)).toBe('iso-se');
    expect(namedViewFromCubePick('front', 0.95, 0.95)).toBe('iso-se');

    const iso = cameraForNamedView('iso-ne');
    expect(classifyNamedView(iso)).toBe('iso-ne');
    expect(isSketchNormalView(iso, SKETCH_PLANE_NORMALS.xy)).toBe(false);
    expect(viewModeFromCamera(iso, SKETCH_PLANE_NORMALS.xy)).toBe('3d-view');
    expect(formatViewLabel(iso)).toBe('Iso · Ortho');

    const front = cameraForNamedView('front');
    expect(classifyNamedView(front)).toBe('front');
    expect(isSketchNormalView(front, SKETCH_PLANE_NORMALS.xy)).toBe(false);

    const back = lookAtSketchPlane(iso, 'xy');
    expect(isSketchNormalView(back, SKETCH_PLANE_NORMALS.xy)).toBe(true);
    expect(classifyNamedView(back)).toBe('top');
    expect(back.projection).toBe('orthographic');
    expect(viewModeFromCamera(back, SKETCH_PLANE_NORMALS.xy)).toBe('sketch');

    const once = rollCamera(cam, 1);
    expect(once.up.x).not.toBeCloseTo(cam.up.x, 5);
    const full = rollCamera(rollCamera(rollCamera(once, 1), 1), 1);
    expect(full.up.x).toBeCloseTo(cam.up.x, 3);
    expect(full.up.y).toBeCloseTo(cam.up.y, 3);

    const topPersp = toggleProjection(cam);
    expect(topPersp.projection).toBe('perspective');
    expect(isSketchNormalView(topPersp, SKETCH_PLANE_NORMALS.xy)).toBe(false);
    expect(viewModeFromCamera(topPersp, SKETCH_PLANE_NORMALS.xy)).toBe('3d-view');
    expect(toggleProjection(topPersp).projection).toBe('orthographic');
    const persp = toggleProjection(iso);
    expect(persp.projection).toBe('perspective');
    expect(toggleProjection(persp).projection).toBe('orthographic');
  });
});
