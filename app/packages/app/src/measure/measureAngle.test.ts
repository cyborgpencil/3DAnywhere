import { describe, expect, it } from 'vitest';
import { buildScreenAngleArcPath, computeEdgeAngle3D, computeLineAngle2D } from './measureAngle';
import { buildSketchMeasureOverlay } from './measureGeometry';

const project = (p: { x: number; y: number }) => ({ x: 100 + p.x * 4, y: 200 - p.y * 4 });

describe('measure line-to-line angle (measure-05-angle)', () => {
  it('computes acute/obtuse angle, apex, and oriented arm vectors for intersecting 2D lines', () => {
    const res = computeLineAngle2D(
      { a: { x: 0, y: 0 }, b: { x: 40, y: 0 } },
      { a: { x: 0, y: 0 }, b: { x: 20, y: 20 } },
    );
    expect(res).not.toBeNull();
    expect(res?.acuteDeg).toBeCloseTo(45, 1);
    expect(res?.obtuseDeg).toBeCloseTo(135, 1);
    expect(res?.parallel).toBe(false);
    expect(res?.apexMm).toEqual({ x: 0, y: 0 });
  });

  it('handles parallel lines cleanly without NaN', () => {
    const res = computeLineAngle2D(
      { a: { x: 0, y: 0 }, b: { x: 30, y: 0 } },
      { a: { x: 0, y: 15 }, b: { x: 30, y: 15 } },
    );
    expect(res?.parallel).toBe(true);
    expect(res?.acuteDeg).toBe(0);
    expect(res?.obtuseDeg).toBe(180);
  });

  it('builds a valid SVG angle arc and readout model for two sketch lines', () => {
    const model = buildSketchMeasureOverlay(
      {
        kind: 'lines',
        line1: { a: { x: 0, y: 0 }, b: { x: 30, y: 0 } },
        line2: { a: { x: 0, y: 0 }, b: { x: 0, y: 30 } },
      },
      null,
      project,
    );
    expect(model?.kind).toBe('angle');
    if (model?.kind === 'angle') {
      expect(model.live).toBe(false);
      expect(model.arcPath).toContain('A 28 28');
      expect(model.readout).toEqual({ acuteText: '90.0°', obtuseText: '90.0°', parallel: false });
    }
    const arc = buildScreenAngleArcPath({ x: 100, y: 100 }, { x: 40, y: 0 }, { x: 0, y: -40 });
    expect(arc?.path).toContain('M ');
  });

  it('computes 3D edge-to-edge angle for Part-mode edges', () => {
    const edgeAngle = computeEdgeAngle3D(
      { a: { x: 0, y: 0, z: 10 }, b: { x: 60, y: 0, z: 10 } },
      { a: { x: 60, y: 0, z: 10 }, b: { x: 60, y: 40, z: 10 } },
    );
    expect(edgeAngle?.acuteDeg).toBeCloseTo(90, 1);
    expect(edgeAngle?.apex3D).toEqual({ x: 60, y: 0, z: 10 });
  });
});
