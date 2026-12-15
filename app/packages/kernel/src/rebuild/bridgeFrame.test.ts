import { describe, expect, it } from 'vitest';
import {
  JOIN_END_EXTENSION_MM,
  MIN_BRIDGE_LENGTH_MM,
  centerLoopAtOrigin,
  computeBridgeFrame,
} from './bridgeFrame';

describe('bridgeFrame', () => {
  it('computes orthonormal frame using nodeA normal, fallbacks Z and X, rotation, and Join extension', () => {
    const f = computeBridgeFrame(
      { x: 0, y: 0, z: 0 },
      { x: 20, y: 0, z: 0 },
      { x: 0, y: 0, z: 1 },
      0,
      JOIN_END_EXTENSION_MM,
    );
    expect(f).not.toBeNull();
    expect(f?.axis).toEqual({ x: 1, y: 0, z: 0 });
    expect(f?.up.z).toBeCloseTo(1, 6);
    expect(f?.right.y).toBeCloseTo(1, 6);
    expect(f?.distanceMm).toBeCloseTo(20, 6);
    expect(f?.spanMm).toBeCloseTo(20 + 2 * JOIN_END_EXTENSION_MM, 6);
    expect(f?.startMm.x).toBeCloseTo(-JOIN_END_EXTENSION_MM, 6);
    expect(f?.endMm.x).toBeCloseTo(20 + JOIN_END_EXTENSION_MM, 6);

    const vertical = computeBridgeFrame(
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 10 },
      { x: 0, y: 0, z: 1 },
      90,
      0,
    );
    expect(vertical?.axis).toEqual({ x: 0, y: 0, z: 1 });
    expect(vertical?.spanMm).toBeCloseTo(10, 6);
    expect(Math.hypot(vertical?.up.x ?? 0, vertical?.up.y ?? 0, vertical?.up.z ?? 0)).toBeCloseTo(
      1,
      6,
    );

    expect(
      computeBridgeFrame(
        { x: 0, y: 0, z: 0 },
        { x: MIN_BRIDGE_LENGTH_MM * 0.5, y: 0, z: 0 },
        { x: 0, y: 0, z: 1 },
      ),
    ).toBeNull();
  });

  it('supports asymmetric end extensions when only one endpoint lies on a body', () => {
    const f = computeBridgeFrame(
      { x: 10, y: 20, z: 5 },
      { x: 55, y: 20, z: 5 },
      { x: 0, y: 0, z: 1 },
      0,
      JOIN_END_EXTENSION_MM,
      0,
    );
    expect(f?.startMm.x).toBeCloseTo(10 - JOIN_END_EXTENSION_MM, 6);
    expect(f?.endMm.x).toBeCloseTo(55, 6);
    expect(f?.spanMm).toBeCloseTo(45 + JOIN_END_EXTENSION_MM, 6);
  });

  it('centers closed custom loop points around bounding box origin', () => {
    expect(
      centerLoopAtOrigin([
        { x: 10, y: 20 },
        { x: 20, y: 20 },
        { x: 20, y: 30 },
        { x: 10, y: 30 },
      ]),
    ).toEqual([
      { x: -5, y: -5 },
      { x: 5, y: -5 },
      { x: 5, y: 5 },
      { x: -5, y: 5 },
    ]);
  });
});
