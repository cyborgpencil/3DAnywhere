import { describe, expect, it } from 'vitest';
import {
  SPLIT_TILT_MAX_DEG,
  baseSplitPlaneBasis,
  clampSplitTiltDeg,
  computeBodyMidpointOffsetMm,
  computeSplitPlaneFrame,
  faceSplitPlaneBasis,
  projectPointOntoPlane,
} from './splitPlaneMath';

describe('splitPlaneMath', () => {
  it('returns identity frame at zero offset and zero tilt for XY, XZ, YZ', () => {
    for (const plane of ['XY', 'XZ', 'YZ'] as const) {
      const base = baseSplitPlaneBasis(plane);
      const frame = computeSplitPlaneFrame(base, 0, 0, 0);
      expect(frame.originMm).toEqual({ x: 0, y: 0, z: 0 });
      expect(frame.normal).toEqual(base.normal);
      expect(frame.xAxis).toEqual(base.xAxis);
      expect(frame.yAxis).toEqual(base.yAxis);
    }
  });

  it('offsets along base normal and produces orthonormal axes under single and combined tilts', () => {
    const face = faceSplitPlaneBasis({
      originMm: { x: 10, y: 20, z: 12 },
      normal: { x: 0, y: 0, z: 2 },
      xAxis: { x: 3, y: 0, z: 0 },
    });
    expect(face.normal).toEqual({ x: 0, y: 0, z: 1 });
    expect(face.xAxis).toEqual({ x: 1, y: 0, z: 0 });
    expect(face.yAxis).toEqual({ x: 0, y: 1, z: 0 });

    const tilted = computeSplitPlaneFrame(face, -4, 30, -15);
    expect(tilted.originMm).toEqual({ x: 10, y: 20, z: 8 });
    const lenN = Math.hypot(tilted.normal.x, tilted.normal.y, tilted.normal.z);
    const lenX = Math.hypot(tilted.xAxis.x, tilted.xAxis.y, tilted.xAxis.z);
    const lenY = Math.hypot(tilted.yAxis.x, tilted.yAxis.y, tilted.yAxis.z);
    expect(lenN).toBeCloseTo(1, 6);
    expect(lenX).toBeCloseTo(1, 6);
    expect(lenY).toBeCloseTo(1, 6);
    const dotNX =
      tilted.normal.x * tilted.xAxis.x +
      tilted.normal.y * tilted.xAxis.y +
      tilted.normal.z * tilted.xAxis.z;
    const dotNY =
      tilted.normal.x * tilted.yAxis.x +
      tilted.normal.y * tilted.yAxis.y +
      tilted.normal.z * tilted.yAxis.z;
    const dotXY =
      tilted.xAxis.x * tilted.yAxis.x +
      tilted.xAxis.y * tilted.yAxis.y +
      tilted.xAxis.z * tilted.yAxis.z;
    expect(dotNX).toBeCloseTo(0, 6);
    expect(dotNY).toBeCloseTo(0, 6);
    expect(dotXY).toBeCloseTo(0, 6);
    expect(tilted.normal.y).toBeCloseTo(-Math.sin(Math.PI / 6) * Math.cos((15 * Math.PI) / 180), 5);
  });

  it('clamps tilt angles to [-85, 85] and handles non-finite inputs', () => {
    expect(clampSplitTiltDeg(120)).toBe(SPLIT_TILT_MAX_DEG);
    expect(clampSplitTiltDeg(-99)).toBe(-SPLIT_TILT_MAX_DEG);
    expect(clampSplitTiltDeg(Number.NaN)).toBe(0);
    expect(clampSplitTiltDeg(12.5)).toBe(12.5);
  });

  it('computes body midpoint offset and orthogonal point projection', () => {
    const topFace = faceSplitPlaneBasis({
      originMm: { x: 0, y: 0, z: 20 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    });
    const box = { min: { x: -10, y: -5, z: 0 }, max: { x: 30, y: 15, z: 20 } };
    expect(computeBodyMidpointOffsetMm(box, topFace)).toBe(-10);
    expect(computeBodyMidpointOffsetMm(box, baseSplitPlaneBasis('YZ'))).toBe(10);

    const proj = projectPointOntoPlane(
      { x: 5, y: 6, z: 18 },
      { x: 0, y: 0, z: 7 },
      { x: 0, y: 0, z: 1 },
    );
    expect(proj).toEqual({ x: 5, y: 6, z: 7 });
  });
});
