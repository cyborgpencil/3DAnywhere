import { createDefaultCamera } from '@3da/core';
import { describe, expect, it } from 'vitest';
import { screenToSketch, sketchToScreen } from '@3da/ui';
import { cameraForNamedView } from './views';
import {
  lookAtPlaneFrame,
  panCameraInViewPlane,
  planeFrameFromNode,
  projectPlaneToScreen,
  projectScreenToPlane,
  sketchToWorld,
  worldToSketch,
  XY_PLANE_FRAME,
} from './project';

const VIEW = { width: 752, height: 835 };

describe('plane projection', () => {
  it('matches screenToSketch / sketchToScreen for the default Top · Ortho XY camera', () => {
    const cam = createDefaultCamera();
    const pts = [
      { x: 376, y: 417 },
      { x: 376 + 80, y: 417 },
      { x: 376, y: 417 - 100 },
      { x: 20, y: 800 },
    ];
    for (const pt of pts) {
      const expected = screenToSketch(pt, cam, VIEW);
      const got = projectScreenToPlane(pt, cam, VIEW, XY_PLANE_FRAME);
      expect(got).not.toBeNull();
      expect(got?.x).toBeCloseTo(expected.x, 2);
      expect(got?.y).toBeCloseTo(expected.y, 2);
    }
    const mm = { x: 25, y: 40 };
    const screen = projectPlaneToScreen(mm, cam, VIEW, XY_PLANE_FRAME);
    const expectedScreen = sketchToScreen(mm, cam, VIEW);
    expect(screen.x).toBeCloseTo(expectedScreen.x, 2);
    expect(screen.y).toBeCloseTo(expectedScreen.y, 2);
  });

  it('round-trips sketch coordinates on XY, XZ and YZ, including after an iso orbit', () => {
    const xz = planeFrameFromNode({
      originMm: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 1, z: 0 },
      xAxis: { x: 1, y: 0, z: 0 },
    });
    const yz = planeFrameFromNode({
      originMm: { x: 0, y: 0, z: 0 },
      normal: { x: 1, y: 0, z: 0 },
      xAxis: { x: 0, y: 1, z: 0 },
    });
    const samples = [
      { x: 0, y: 0 },
      { x: 30, y: -12 },
      { x: -8, y: 22.5 },
    ];
    for (const frame of [XY_PLANE_FRAME, xz, yz]) {
      for (const pt of samples) {
        const world = sketchToWorld(pt, frame);
        expect(worldToSketch(world, frame).x).toBeCloseTo(pt.x, 2);
        expect(worldToSketch(world, frame).y).toBeCloseTo(pt.y, 2);
        const iso = cameraForNamedView('iso-ne');
        const screen = projectPlaneToScreen(pt, iso, VIEW, frame);
        const back = projectScreenToPlane(screen, iso, VIEW, frame);
        expect(back).not.toBeNull();
        expect(back?.x).toBeCloseTo(pt.x, 1);
        expect(back?.y).toBeCloseTo(pt.y, 1);
      }
    }
  });

  it('Look at an XZ plane is sketch-normal and maps screen-right to +X', () => {
    const xz = planeFrameFromNode({
      originMm: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 1, z: 0 },
      xAxis: { x: 1, y: 0, z: 0 },
    });
    const cam = lookAtPlaneFrame(createDefaultCamera(), xz);
    const mid = { x: Math.floor(VIEW.width / 2), y: Math.floor(VIEW.height / 2) };
    const right = projectScreenToPlane({ x: mid.x + 40, y: mid.y }, cam, VIEW, xz);
    const up = projectScreenToPlane({ x: mid.x, y: mid.y - 40 }, cam, VIEW, xz);
    expect(right?.x ?? 0).toBeGreaterThan(5);
    expect(Math.abs(right?.y ?? 99)).toBeLessThan(1);
    expect(up?.y ?? 0).toBeGreaterThan(5);
    expect(Math.abs(up?.x ?? 99)).toBeLessThan(1);
  });

  it('view-plane pan on the default camera matches 2D computePanCamera signs', () => {
    const cam = createDefaultCamera();
    const panned = panCameraInViewPlane(cam, { x: 40, y: -20 });
    expect(panned.target.x).toBeLessThan(cam.target.x);
    expect(panned.target.y).toBeLessThan(cam.target.y);
  });
});
