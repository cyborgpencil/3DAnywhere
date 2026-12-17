import { describe, expect, it } from 'vitest';
import { calibrationFromFiducials, distanceMm } from './calibration';
import { detectMarkers } from './detector';
import { applyHomography } from './homography';
import { buildFiducialSheet } from './sheet';
import { renderMarkers } from './testRaster';
import type { Homography, Point2 } from './types';

/** Sheet mm -> photo px: tilted view at roughly 4 px/mm. */
const CAMERA: Homography = [3.9, 0.35, 25, -0.3, 3.8, 18, 0.00015, 0.0002, 1];

describe('buildFiducialSheet', () => {
  it('writes an SVG sized in millimetres with the scale bar and text', () => {
    const a4 = buildFiducialSheet({ paper: 'a4' });
    expect(a4.svg).toContain('width="210mm"');
    expect(a4.svg).toContain('height="297mm"');
    expect(a4.svg).toContain('viewBox="0 0 210 297"');
    expect(a4.svg).toContain('Print at 100% scale. This bar must measure 100 mm.');
    expect(a4.svg).toContain('shape-rendering="crispEdges"');
    expect(a4.svg.match(/width="0\.3"/g)).toHaveLength(11);
    expect(a4.scaleBarMm).toBe(100);
    expect(a4.paperMm).toEqual({ width: 210, height: 297 });
    const letter = buildFiducialSheet({ paper: 'letter', markerMm: 25, marginMm: 10 });
    expect(letter.svg).toContain('width="215.9mm"');
    expect(letter.svg).toContain('height="279.4mm"');
    expect(letter.layout.markers[0]?.cornersMm[2]).toEqual({ x: 35, y: 35 });
  });

  it('lays out four markers inside the paper, clockwise from their own top-left', () => {
    const s = buildFiducialSheet({ paper: 'a4' });
    expect(s.layout.markers.map((m) => m.id)).toEqual([0, 1, 2, 3]);
    for (const m of s.layout.markers) {
      const [tl, tr, br, bl] = m.cornersMm;
      expect(tr.x - tl.x).toBe(30);
      expect(br.y - tr.y).toBe(30);
      expect(bl.x).toBe(tl.x);
      for (const p of m.cornersMm) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(210);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(297);
      }
    }
  });

  it('round-trips through detection and calibration to < 0.2 mm', () => {
    const { layout } = buildFiducialSheet({ paper: 'a4' });
    const markers = layout.markers.map((m) => {
      const c = m.cornersMm.map((p) => applyHomography(CAMERA, p));
      return { id: m.id, corners: [c[0], c[1], c[2], c[3]] as [Point2, Point2, Point2, Point2] };
    });
    const img = renderMarkers({
      width: 1000,
      height: 1150,
      background: 215,
      markers,
      noiseSigma: 2,
      gradient: 0.2,
      seed: 5,
    });
    const detected = detectMarkers(img);
    expect(detected.map((d) => d.id)).toEqual([0, 1, 2, 3]);
    const cal = calibrationFromFiducials(detected, layout);
    expect(cal).not.toBeNull();
    if (cal === null) {
      return;
    }
    const pairs: [Point2, Point2][] = [
      [
        { x: 60, y: 100 },
        { x: 150, y: 200 },
      ],
      [
        { x: 20, y: 20 },
        { x: 190, y: 275 },
      ],
      [
        { x: 105, y: 60 },
        { x: 105, y: 240 },
      ],
    ];
    for (const [a, b] of pairs) {
      const truth = Math.hypot(b.x - a.x, b.y - a.y);
      const got = distanceMm(cal, applyHomography(CAMERA, a), applyHomography(CAMERA, b));
      expect(Math.abs(got - truth)).toBeLessThan(0.2);
    }
  });
});
