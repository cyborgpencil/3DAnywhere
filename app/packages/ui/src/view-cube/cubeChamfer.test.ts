import { describe, expect, it } from 'vitest';
import type { CameraState } from '@3da/core';
import { projectCubeChamfers } from './cubeChamfer';
import { projectCubeFaces } from './cubeProjection';

const cam = (x: number, y: number, z: number): CameraState => ({
  position: { x, y, z },
  target: { x: 0, y: 0, z: 0 },
  up: { x: 0, y: 0, z: 1 },
  projection: 'orthographic',
  zoom: 1,
});

const brightness = (hex: string): number =>
  [1, 3, 5].reduce((sum, i) => sum + parseInt(hex.slice(i, i + 2), 16), 0);

describe('hard-surface view cube chamfers', () => {
  it('front view shows a thin bevel ring: 4 edge strips and 4 corner facets', () => {
    const facets = projectCubeChamfers(cam(0, -100, 0));
    expect(facets.filter((f) => f.key.startsWith('e-'))).toHaveLength(4);
    expect(facets.filter((f) => f.key.startsWith('c'))).toHaveLength(4);
  });

  it('iso view shows the near corner and not the far one', () => {
    const keys = projectCubeChamfers(cam(100, -100, 100)).map((f) => f.key);
    expect(keys).toContain('c1-11');
    expect(keys).not.toContain('c-11-1');
  });

  it('highlights stay dim: no facet lighter than the toned-down cap', () => {
    for (const facet of projectCubeChamfers(cam(100, -100, 100))) {
      expect(brightness(facet.fill)).toBeLessThanOrEqual(0x66 + 0x6e + 0x76);
    }
  });

  it('faces are inset by the chamfer but keep the full quad for picking', () => {
    const front = projectCubeFaces(cam(0, -100, 0))[0];
    expect(front?.id).toBe('front');
    expect(front?.hitPoints).not.toBe(front?.points);
    expect(front?.quad[0].x).toBeCloseTo(64 - 36, 1);
    expect(Number(front?.points.split(' ')[0]?.split(',')[0])).toBeCloseTo(64 - 36 * 0.93, 1);
  });
});
