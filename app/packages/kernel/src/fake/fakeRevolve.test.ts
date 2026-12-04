import type { RevolveFeature } from '@3da/core';
import { describe, expect, it } from 'vitest';
import type { KernelProfile2D } from '../protocol/types';
import { createFakeKernel } from './fakeKernel';

describe('FakeKernel Revolve', () => {
  it('replays Revolve features (full, partial caps, join, cut) and rolls back on crossing axis', async () => {
    const kernel = createFakeKernel();
    const xzOffAxis: KernelProfile2D = {
      id: 'sk-xz',
      closed: true,
      boundsMm: { minX: 10, minY: 0, maxX: 30, maxY: 20 },
      areaMm2: 400,
      planeOriginMm: { x: 0, y: 0, z: 0 },
      planeNormal: { x: 0, y: -1, z: 0 },
      planeXAxis: { x: 1, y: 0, z: 0 },
      loopsMm: [
        {
          pointsMm: [
            { x: 10, y: 0 },
            { x: 30, y: 0 },
            { x: 30, y: 20 },
            { x: 10, y: 20 },
          ],
        },
      ],
    };
    const fullRev: RevolveFeature = {
      id: 'rev-1',
      name: 'Revolve 1',
      suppressed: false,
      kind: 'revolve',
      sketchId: 'sk-xz',
      profileId: null,
      axis: { kind: 'base', axis: 'z' },
      angleMode: 'full',
      angleDeg: 360,
      flip: false,
      operation: 'new-body',
    };
    const fullRes = await kernel.rebuild({
      profiles: { 'sk-xz': xzOffAxis },
      features: [fullRev],
    });
    expect(fullRes.status).toBe('ok');
    expect(fullRes.shapes[0]?.volumeMm3).toBeCloseTo(2 * Math.PI * 20 * 400, 3);
    expect(fullRes.featureReports[0]?.taggedFaces).toBeUndefined();

    const halfRev: RevolveFeature = {
      ...fullRev,
      id: 'rev-2',
      angleMode: 'one-side',
      angleDeg: 180,
    };
    const halfRes = await kernel.rebuild({
      profiles: { 'sk-xz': xzOffAxis },
      features: [halfRev],
    });
    expect(halfRes.status).toBe('ok');
    expect(halfRes.shapes[0]?.volumeMm3).toBeCloseTo(Math.PI * 20 * 400, 3);
    const capRoles = halfRes.featureReports[0]?.taggedFaces?.map((f) => f.role) ?? [];
    expect(capRoles).toEqual(['cap:start', 'cap:end']);

    // Join + Cut onto an existing solid
    const cutRev: RevolveFeature = {
      ...fullRev,
      id: 'rev-cut',
      angleMode: 'two-sides',
      angleDeg: 45,
      angle2Deg: 45,
      operation: 'cut',
      targetBodyIds: ['rev-1'],
    };
    const cutRes = await kernel.rebuild({
      profiles: { 'sk-xz': xzOffAxis },
      features: [fullRev, cutRev],
    });
    expect(cutRes.status).toBe('ok');
    expect(cutRes.shapes).toHaveLength(1);
    expect(cutRes.shapes[0]?.volumeMm3).toBeLessThan(fullRes.shapes[0]?.volumeMm3 ?? Infinity);

    // Axis crossing fails and keeps last good solid
    const crossingProfile: KernelProfile2D = {
      ...xzOffAxis,
      id: 'sk-cross',
      boundsMm: { minX: -10, minY: 0, maxX: 10, maxY: 20 },
      loopsMm: [
        {
          pointsMm: [
            { x: -10, y: 0 },
            { x: 10, y: 0 },
            { x: 10, y: 20 },
            { x: -10, y: 20 },
          ],
        },
      ],
    };
    const bad = await kernel.rebuild({
      profiles: { 'sk-xz': xzOffAxis, 'sk-cross': crossingProfile },
      features: [
        {
          ...fullRev,
          sketchId: 'sk-cross',
        },
      ],
    });
    expect(bad.status).toBe('rolled-back');
    expect(bad.rolledBackToLastGood).toBe(true);
    expect(bad.error?.message).toContain('cross');
  });
});
