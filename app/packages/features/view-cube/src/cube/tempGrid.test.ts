import { describe, expect, it } from 'vitest';
import {
  ALL_NAMED_VIEWS,
  buildSnapTempGrid,
  cameraForNamedView,
  cameraFromDir,
  isCameraAlignedWithSnap,
  isCubeFace,
  namedViewFromCubePick,
  panCameraInViewPlane,
  zoomCameraAtCursor,
} from '../index';

function dot(
  a: { readonly x: number; readonly y: number; readonly z: number },
  b: { readonly x: number; readonly y: number; readonly z: number },
): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

describe('View Cube snap temp grid geometry', () => {
  it('enumerates all 26 named views (6 faces, 12 edges, 8 corners) and resolves bottom corners', () => {
    expect(ALL_NAMED_VIEWS).toHaveLength(26);
    expect(new Set(ALL_NAMED_VIEWS).size).toBe(26);
    expect(ALL_NAMED_VIEWS.filter((v) => isCubeFace(v))).toHaveLength(6);

    expect(namedViewFromCubePick('front', 0.92, 0.92)).toBe('iso-se');
    expect(namedViewFromCubePick('front', 0.92, 0.08)).toBe('iso-bottom-se');
    expect(namedViewFromCubePick('front', 0.08, 0.08)).toBe('iso-bottom-sw');
    expect(namedViewFromCubePick('back', 0.08, 0.08)).toBe('iso-bottom-ne');
    expect(namedViewFromCubePick('bottom', 0.08, 0.08)).toBe('iso-bottom-nw');
  });

  it('builds orthogonal origin-centered planes for all 6 faces and camera-perpendicular planes for all 20 edge/corner views', () => {
    const target = { x: 25, y: -10, z: 15 };
    for (const view of ALL_NAMED_VIEWS) {
      const cam = cameraForNamedView(view, target, 200, 'orthographic', 1.2);
      const grid = buildSnapTempGrid(view, cam);
      expect(grid.view).toBe(view);

      // Orthonormal frame check.
      expect(Math.hypot(grid.frame.normal.x, grid.frame.normal.y, grid.frame.normal.z)).toBeCloseTo(
        1,
        5,
      );
      expect(Math.hypot(grid.frame.xAxis.x, grid.frame.xAxis.y, grid.frame.xAxis.z)).toBeCloseTo(
        1,
        5,
      );
      expect(Math.hypot(grid.frame.yAxis.x, grid.frame.yAxis.y, grid.frame.yAxis.z)).toBeCloseTo(
        1,
        5,
      );
      expect(dot(grid.frame.normal, grid.frame.xAxis)).toBeCloseTo(0, 5);
      expect(dot(grid.frame.normal, grid.frame.yAxis)).toBeCloseTo(0, 5);
      expect(dot(grid.frame.xAxis, grid.frame.yAxis)).toBeCloseTo(0, 5);

      if (isCubeFace(view)) {
        expect(grid.frame.origin).toEqual({ x: 0, y: 0, z: 0 });
      } else {
        expect(grid.frame.origin).toEqual(target);
        expect(dot(grid.frame.normal, cameraFromDir(cam))).toBeCloseTo(1, 5);
      }
    }
  });

  it('keeps alignment true across pan and zoom, and returns false once orbited', () => {
    const snapped = cameraForNamedView(
      'edge-top-front',
      { x: 0, y: 0, z: 0 },
      200,
      'orthographic',
      1,
    );
    const expectedDir = cameraFromDir(snapped);
    expect(isCameraAlignedWithSnap(snapped, expectedDir)).toBe(true);

    const panned = panCameraInViewPlane(snapped, { x: 120, y: -60 }, 4);
    expect(isCameraAlignedWithSnap(panned, expectedDir)).toBe(true);

    const zoomed = zoomCameraAtCursor(
      panned,
      1.8,
      { x: 420, y: 300 },
      { width: 1280, height: 720 },
      4,
    );
    expect(isCameraAlignedWithSnap(zoomed, expectedDir)).toBe(true);

    const rad1 = (1 * Math.PI) / 180;
    const rotated = {
      ...snapped,
      position: {
        x: Math.sin(rad1) * 200,
        y: snapped.position.y * Math.cos(rad1),
        z: snapped.position.z * Math.cos(rad1),
      },
    };
    expect(isCameraAlignedWithSnap(rotated, expectedDir)).toBe(false);
  });
});
