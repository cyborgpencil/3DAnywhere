import { describe, expect, it } from 'vitest';
import { createDefaultCamera } from '@3da/core';
import {
  buildArcSvgPath,
  computeGridLines,
  computeLoupePosition,
  computePanCamera,
  computeZoomAtCursor,
  screenToSketch,
  sketchToScreen,
} from './canvasGeometry';

describe('canvasGeometry pure projection and overlay helpers', () => {
  const viewport = { width: 752, height: 835 };

  it('round-trips sketch <-> screen coordinates at default camera', () => {
    const camera = createDefaultCamera();
    const screen = sketchToScreen({ x: 25, y: 85 }, camera, viewport);
    expect(screen).toEqual({ x: 376 + 100, y: 417 - 340 });
    expect(screenToSketch(screen, camera, viewport)).toEqual({ x: 25, y: 85 });
  });

  it.each([
    { vp: { width: 752, height: 835 }, cursor: { x: 450, y: 300 }, factor: 2 },
    { vp: { width: 1024, height: 640 }, cursor: { x: 320, y: 210 }, factor: 1.4 },
    { vp: { width: 1280, height: 720 }, cursor: { x: 800, y: 400 }, factor: 0.7 },
    { vp: { width: 2560, height: 1600 }, cursor: { x: 1500, y: 900 }, factor: 1.62 },
  ])(
    'keeps world point under cursor fixed during zoom-at-cursor at $vp.width x $vp.height (factor=$factor)',
    ({ vp, cursor, factor }) => {
      const camera = createDefaultCamera();
      const worldBefore = screenToSketch(cursor, camera, vp);
      const zoomed = computeZoomAtCursor(camera, factor, cursor, vp);
      const worldAfter = screenToSketch(cursor, zoomed, vp);
      expect(worldAfter.x).toBeCloseTo(worldBefore.x, 1);
      expect(worldAfter.y).toBeCloseTo(worldBefore.y, 1);
    },
  );

  it('pans cleanly from drag deltas', () => {
    const panned = computePanCamera(createDefaultCamera(), { x: 40, y: -20 });
    expect(panned.target.x).toBeCloseTo(-10, 4);
    expect(panned.target.y).toBeCloseTo(-5, 4);
  });

  it('generates 5 mm grid lines, SVG arc paths, and bounded loupe positions', () => {
    const lines = computeGridLines(createDefaultCamera(), viewport, 5);
    expect(lines.some((l) => l.axis === 'x' && l.major)).toBe(true);
    expect(lines.some((l) => l.axis === 'y' && l.major)).toBe(true);

    expect(buildArcSvgPath({ x: 10, y: 20 }, { x: 50, y: 20 }, 24.25, 120, false)).toBe(
      'M10.00 20.00 A24.25 24.25 0 0 1 50.00 20.00',
    );
    expect(buildArcSvgPath({ x: 50, y: 20 }, { x: 10, y: 20 }, 24.25, 220, true)).toBe(
      'M50.00 20.00 A24.25 24.25 0 1 0 10.00 20.00',
    );

    const loupe = computeLoupePosition({ x: 300, y: 300 }, viewport);
    expect(loupe.y).toBeLessThan(300);
    const topEdgeLoupe = computeLoupePosition({ x: 300, y: 40 }, viewport);
    expect(topEdgeLoupe.y).toBeGreaterThan(40);
  });
});
