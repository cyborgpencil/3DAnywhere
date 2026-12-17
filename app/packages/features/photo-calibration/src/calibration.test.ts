import { describe, expect, it } from 'vitest';
import {
  KNOWN_OBJECT_PRESETS,
  calibrationFromFiducials,
  calibrationFromPreset,
  calibrationFromTwoPoints,
  distanceMm,
  imageToMm,
  scaleConfidenceMm,
} from './calibration';
import type { FiducialLayout } from './calibration';
import { applyHomography } from './homography';
import type { DetectedMarker, Homography, Point2 } from './types';
import { mulberry32 } from './util';

/** Plane mm -> image px for a tilted camera roughly 4 px/mm. */
const CAMERA: Homography = [3.9, 0.5, 120, -0.4, 3.7, 90, 0.0004, 0.0007, 1];

function box(x: number, y: number, s: number): [Point2, Point2, Point2, Point2] {
  return [
    { x, y },
    { x: x + s, y },
    { x: x + s, y: y + s },
    { x, y: y + s },
  ];
}

const LAYOUT: FiducialLayout = {
  markers: [
    { id: 0, cornersMm: box(15, 15, 30) },
    { id: 1, cornersMm: box(165, 15, 30) },
    { id: 2, cornersMm: box(165, 252, 30) },
    { id: 3, cornersMm: box(15, 252, 30) },
  ],
};

function observe(ids: readonly number[], noisePx: number, seed: number): DetectedMarker[] {
  const rnd = mulberry32(seed);
  const jitter = (): number => (rnd() - 0.5) * 2 * noisePx;
  return LAYOUT.markers
    .filter((m) => ids.includes(m.id))
    .map((m) => {
      const c = m.cornersMm.map((p) => {
        const q = applyHomography(CAMERA, p);
        return { x: q.x + jitter(), y: q.y + jitter() };
      });
      return { id: m.id, corners: [c[0], c[1], c[2], c[3]] as DetectedMarker['corners'] };
    });
}

describe('two-point and preset calibration', () => {
  it('computes mm per pixel from a known length', () => {
    const cal = calibrationFromTwoPoints({ x: 100, y: 50 }, { x: 500, y: 50 }, 100);
    expect(cal?.kind).toBe('two-point');
    expect(cal?.mmPerPx).toBeCloseTo(0.25, 12);
    expect(cal?.imageToPlane).toBeNull();
    if (cal === null) {
      return;
    }
    expect(imageToMm(cal, { x: 40, y: 80 })).toEqual({ x: 10, y: 20 });
    expect(distanceMm(cal, { x: 0, y: 0 }, { x: 300, y: 400 })).toBeCloseTo(125, 9);
  });

  it('rejects coincident points and bad lengths', () => {
    expect(calibrationFromTwoPoints({ x: 1, y: 1 }, { x: 1, y: 1 }, 50)).toBeNull();
    expect(calibrationFromTwoPoints({ x: 0, y: 0 }, { x: 9, y: 0 }, 0)).toBeNull();
  });

  it('lists the five presets', () => {
    expect(KNOWN_OBJECT_PRESETS.map((p) => p.id)).toEqual([
      'credit-card',
      'us-quarter',
      'a4',
      'letter',
      'ruler-150',
    ]);
  });

  it('uses the chosen side of a preset', () => {
    const len = calibrationFromPreset('credit-card', { x: 0, y: 0 }, { x: 342.4, y: 0 }, 'length');
    expect(len?.kind).toBe('preset');
    expect(len?.mmPerPx).toBeCloseTo(0.25, 9);
    const wid = calibrationFromPreset('credit-card', { x: 0, y: 0 }, { x: 0, y: 215.92 }, 'width');
    expect(wid?.mmPerPx).toBeCloseTo(0.25, 9);
    const a4 = calibrationFromPreset('a4', { x: 0, y: 0 }, { x: 594, y: 0 }, 'length');
    expect(a4?.mmPerPx).toBeCloseTo(0.5, 12);
    expect(calibrationFromPreset('nope', { x: 0, y: 0 }, { x: 1, y: 0 }, 'length')).toBeNull();
  });
});

describe('scaleConfidenceMm', () => {
  it('follows the documented formula and shrinks with resolution', () => {
    const lo = scaleConfidenceMm({ pixelsPerMm: 2, pickErrorPx: 1.5 });
    const hi = scaleConfidenceMm({ pixelsPerMm: 8, pickErrorPx: 1.5 });
    expect(lo).toBeCloseTo((1.5 / 2) * Math.SQRT2, 12);
    expect(hi).toBeCloseTo(lo / 4, 12);
    expect(scaleConfidenceMm({ pixelsPerMm: 4, pickErrorPx: 3, residualRmsPx: 4 })).toBeCloseTo(
      (5 / 4) * Math.SQRT2,
      12,
    );
  });

  it('is smaller for a higher-resolution two-point photo', () => {
    const coarse = calibrationFromTwoPoints({ x: 0, y: 0 }, { x: 200, y: 0 }, 100);
    const fine = calibrationFromTwoPoints({ x: 0, y: 0 }, { x: 800, y: 0 }, 100);
    expect((fine?.confidenceMm ?? 1e9) < (coarse?.confidenceMm ?? 0)).toBe(true);
  });
});

describe('calibrationFromFiducials', () => {
  it('recovers a perspective view of a 4-marker layout to < 0.05 mm', () => {
    const cal = calibrationFromFiducials(observe([0, 1, 2, 3], 0, 1), LAYOUT);
    expect(cal?.kind).toBe('fiducial');
    expect(cal?.imageToPlane).not.toBeNull();
    if (cal === null) {
      return;
    }
    for (const mm of [
      { x: 105, y: 148 },
      { x: 20, y: 270 },
      { x: 190, y: 40 },
    ]) {
      const back = imageToMm(cal, applyHomography(CAMERA, mm));
      expect(Math.hypot(back.x - mm.x, back.y - mm.y)).toBeLessThan(0.05);
    }
    const a = applyHomography(CAMERA, { x: 30, y: 30 });
    const b = applyHomography(CAMERA, { x: 180, y: 267 });
    expect(distanceMm(cal, a, b)).toBeCloseTo(Math.hypot(150, 237), 6);
    // local scale at the plane centre of the marker bounding box (105, 148.5), via the true camera
    const c = { x: 105, y: 148.5 };
    const px = applyHomography(CAMERA, { x: c.x + 0.5, y: c.y });
    const mx = applyHomography(CAMERA, { x: c.x - 0.5, y: c.y });
    const py = applyHomography(CAMERA, { x: c.x, y: c.y + 0.5 });
    const my = applyHomography(CAMERA, { x: c.x, y: c.y - 0.5 });
    const det = (px.x - mx.x) * (py.y - my.y) - (px.y - mx.y) * (py.x - my.x);
    expect(cal.mmPerPx).toBeCloseTo(1 / Math.sqrt(Math.abs(det)), 3);
  });

  it('works from one marker and reports noise in the confidence', () => {
    const clean = calibrationFromFiducials(observe([1], 0, 2), LAYOUT);
    const noisy = calibrationFromFiducials(observe([0, 1, 2, 3], 1.2, 2), LAYOUT);
    expect(clean).not.toBeNull();
    expect(noisy).not.toBeNull();
    expect((noisy?.confidenceMm ?? 0) > (clean?.confidenceMm ?? 1e9)).toBe(true);
  });

  it('needs four correspondences and ignores unknown ids', () => {
    expect(calibrationFromFiducials([], LAYOUT)).toBeNull();
    const stray: DetectedMarker[] = observe([2], 0, 3).map((m) => ({ ...m, id: 9 }));
    expect(calibrationFromFiducials(stray, LAYOUT)).toBeNull();
  });
});
