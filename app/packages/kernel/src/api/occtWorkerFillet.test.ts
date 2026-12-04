import { describe, expect, it } from 'vitest';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import type { KernelProfile2D } from '../protocol/types';
import { tessellateStoredShape } from '../occt-worker/solidIo';
import { runRebuild } from '../occt-worker/solidRebuild';
import { createSolidSession, disposeSolidSession } from '../occt-worker/solidSession';

function makeFilletBoxProfile(): KernelProfile2D {
  return {
    id: 'sk-box',
    closed: true,
    boundsMm: { minX: 0, minY: 0, maxX: 40, maxY: 30 },
    planeOriginMm: { x: 0, y: 0, z: 0 },
    planeNormal: { x: 0, y: 0, z: 1 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    loopsMm: [
      {
        pointsMm: [
          { x: 0, y: 0 },
          { x: 40, y: 0 },
          { x: 40, y: 30 },
          { x: 0, y: 30 },
        ],
        startMm: { x: 0, y: 0 },
        segmentsMm: [
          { kind: 'line', endMm: { x: 40, y: 0 }, entityId: 'e-bottom' },
          { kind: 'line', endMm: { x: 40, y: 30 }, entityId: 'e-right' },
          { kind: 'line', endMm: { x: 0, y: 30 }, entityId: 'e-top' },
          { kind: 'line', endMm: { x: 0, y: 0 }, entityId: 'e-left' },
        ],
      },
    ],
  };
}

function makeSmoothFilletProfile(): KernelProfile2D {
  return {
    id: 'sk-tan',
    closed: true,
    boundsMm: { minX: 0, minY: 0, maxX: 30, maxY: 20 },
    planeOriginMm: { x: 0, y: 0, z: 0 },
    planeNormal: { x: 0, y: 0, z: 1 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    loopsMm: [
      {
        pointsMm: [
          { x: 0, y: 0 },
          { x: 20, y: 0 },
          { x: 30, y: 10 },
          { x: 20, y: 20 },
          { x: 0, y: 20 },
        ],
        startMm: { x: 0, y: 0 },
        segmentsMm: [
          { kind: 'line', endMm: { x: 20, y: 0 }, entityId: 't-bot' },
          { kind: 'arc', midMm: { x: 30, y: 10 }, endMm: { x: 20, y: 20 } },
          { kind: 'line', endMm: { x: 0, y: 20 }, entityId: 't-top' },
          { kind: 'line', endMm: { x: 0, y: 0 }, entityId: 't-left' },
        ],
      },
    ],
  };
}

function makeSimpleExtrude(id: string, sketchId: string) {
  return {
    id,
    name: 'Extrude 1',
    suppressed: false,
    kind: 'extrude' as const,
    sketchId,
    profileId: null,
    distanceMm: 10,
    direction: 'positive' as const,
  };
}

describe('OcctWorkerKernel Fillet and Chamfer', () => {
  it('replays real OCCT fillet and all three chamfer modes from role-tagged edges', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    const boxProfile = makeFilletBoxProfile();
    const extrude = makeSimpleExtrude('ex-1', 'sk-box');
    const base = runRebuild(session, { profiles: { 'sk-box': boxProfile }, features: [extrude] });
    expect(base.shapes[0]?.edges).toHaveLength(12);
    const baseMesh = tessellateStoredShape(session, base.shapes[0]?.handleId ?? '', 'standard');
    const topRightRef = { featureId: 'ex-1', roleA: 'cap:end', roleB: 'side:e-right' };
    expect(baseMesh.edgeGroups?.some((g) => g.ref?.roleB === 'side:e-right')).toBe(true);

    const filleted = runRebuild(session, {
      profiles: { 'sk-box': boxProfile },
      features: [
        extrude,
        {
          id: 'fil-1',
          name: 'Fillet 1',
          suppressed: false,
          kind: 'fillet',
          mode: 'fillet',
          edges: [topRightRef],
          radiusMm: 2,
          tangentChain: true,
        },
      ],
    });
    expect(filleted.status).toBe('ok');
    expect(filleted.shapes[0]?.volumeMm3).toBeLessThan(12_000);
    expect(filleted.shapes[0]?.faceCount).toBeGreaterThan(6);

    for (const chamferType of ['equal', 'two-distances', 'distance-angle'] as const) {
      const chamfered = runRebuild(session, {
        profiles: { 'sk-box': boxProfile },
        features: [
          extrude,
          {
            id: `chm-${chamferType}`,
            name: 'Chamfer 1',
            suppressed: false,
            kind: 'fillet',
            mode: 'chamfer',
            edges: [topRightRef],
            radiusMm: 2,
            chamferType,
            distanceMm: 2,
            distance2Mm: 1.5,
            angleDeg: 35,
            tangentChain: false,
          },
        ],
      });
      expect(chamfered.status).toBe('ok');
      expect(chamfered.shapes[0]?.volumeMm3).toBeLessThan(12_000);
    }
    disposeSolidSession(session);
  }, 30_000);

  it('chains G1 tangent edges and keeps last good solid on oversized or missing-edge failure', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    const smoothProfile = makeSmoothFilletProfile();
    const extrude = makeSimpleExtrude('ex-tan', 'sk-tan');
    const good = runRebuild(session, {
      profiles: { 'sk-tan': smoothProfile },
      features: [
        extrude,
        {
          id: 'fil-tan',
          name: 'Fillet 1',
          suppressed: false,
          kind: 'fillet',
          mode: 'fillet',
          edges: [{ featureId: 'ex-tan', roleA: 'cap:end', roleB: 'side:t-bot' }],
          radiusMm: 2,
          tangentChain: true,
        },
      ],
    });
    expect(good.status).toBe('ok');
    expect(good.shapes[0]?.faceCount).toBeGreaterThan(7);

    const oversized = runRebuild(session, {
      profiles: { 'sk-tan': smoothProfile },
      features: [
        extrude,
        {
          id: 'fil-big',
          name: 'Fillet 2',
          suppressed: false,
          kind: 'fillet',
          mode: 'fillet',
          edges: [{ featureId: 'ex-tan', roleA: 'cap:end', roleB: 'side:t-left' }],
          radiusMm: 50,
          tangentChain: false,
        },
      ],
    });
    expect(oversized.status).toBe('rolled-back');
    expect(oversized.shapes[0]?.volumeMm3).toBeCloseTo(good.shapes[0]?.volumeMm3 ?? 0, 3);
    expect(oversized.featureReports.find((r) => r.featureId === 'fil-big')?.status).toBe('failed');

    const missing = runRebuild(session, {
      profiles: { 'sk-tan': smoothProfile },
      features: [
        extrude,
        {
          id: 'fil-miss',
          name: 'Fillet 3',
          suppressed: false,
          kind: 'fillet',
          mode: 'fillet',
          edges: [{ featureId: 'ex-tan', roleA: 'cap:end', roleB: 'side:deleted' }],
          radiusMm: 2,
          tangentChain: false,
        },
      ],
    });
    expect(missing.status).toBe('rolled-back');
    expect(missing.error?.message).toContain('no longer exists');
    disposeSolidSession(session);
  }, 30_000);
});
