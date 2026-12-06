import type {
  BooleanFeature,
  CutFeature,
  ExtrudeFeature,
  HoleFeature,
  MoveFeature,
} from '@3da/core';
import { describe, expect, it, vi } from 'vitest';
import type { KernelProfile2D } from '../protocol/types';
import { filterActiveFeatures } from '../rebuild/helpers';
import { createFakeKernel } from './fakeKernel';

function makeRectProfile(
  id: string,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  closed = true,
): KernelProfile2D {
  return {
    id,
    closed,
    boundsMm: { minX, minY, maxX, maxY },
    areaMm2: (maxX - minX) * (maxY - minY),
  };
}

describe('createFakeKernel', () => {
  it('extrudes closed profiles and runs boolean ops with volume sanity checks', async () => {
    const kernel = createFakeKernel();
    const profile = makeRectProfile('sketch-1', 0, 0, 20, 10);

    const pos = await kernel.extrude({
      profile,
      distanceMm: 15,
      direction: 'positive',
      featureId: 'ext-1',
    });
    expect(pos.shape.volumeMm3).toBe(3000);
    expect(pos.shape.boundingBoxMm).toEqual({
      min: { x: 0, y: 0, z: 0 },
      max: { x: 20, y: 10, z: 15 },
    });

    const sym = await kernel.extrude({
      profile,
      distanceMm: 10,
      direction: 'symmetric',
    });
    expect(sym.shape.volumeMm3).toBe(2000);
    expect(sym.shape.boundingBoxMm).toEqual({
      min: { x: 0, y: 0, z: -5 },
      max: { x: 20, y: 10, z: 5 },
    });

    await expect(
      kernel.extrude({
        profile: makeRectProfile('open', 0, 0, 10, 10, false),
        distanceMm: 10,
        direction: 'positive',
      }),
    ).rejects.toMatchObject({ code: 'invalid-input' });

    await expect(
      kernel.extrude({
        profile,
        distanceMm: 0,
        direction: 'positive',
      }),
    ).rejects.toMatchObject({ code: 'invalid-input' });

    const base = await kernel.extrude({
      profile: makeRectProfile('p1', 0, 0, 20, 20),
      distanceMm: 10,
      direction: 'positive',
    });
    const overlappingTool = await kernel.extrude({
      profile: makeRectProfile('p2', 5, 5, 15, 15),
      distanceMm: 10,
      direction: 'positive',
    });
    const disjointTool = await kernel.extrude({
      profile: makeRectProfile('p3', 100, 100, 110, 110),
      distanceMm: 10,
      direction: 'positive',
    });

    const cut = await kernel.boolean({
      op: 'cut',
      targetHandleId: base.shape.handleId,
      toolHandleId: overlappingTool.shape.handleId,
    });
    expect(cut.volumeBeforeMm3).toBe(4000);
    expect(cut.volumeAfterMm3).toBe(3000);

    await expect(
      kernel.boolean({
        op: 'cut',
        targetHandleId: base.shape.handleId,
        toolHandleId: disjointTool.shape.handleId,
      }),
    ).rejects.toMatchObject({ code: 'volume-check-failed' });

    const union = await kernel.boolean({
      op: 'union',
      targetHandleId: base.shape.handleId,
      toolHandleId: disjointTool.shape.handleId,
    });
    expect(union.volumeAfterMm3).toBe(5000);

    const checkSpy = vi.fn(() => ({ ok: false as const, reason: 'Custom volume guard failed' }));
    const guarded = createFakeKernel({ volumeSanityCheck: checkSpy });
    await expect(
      guarded.extrude({
        profile: makeRectProfile('p1', 0, 0, 10, 10),
        distanceMm: 5,
        direction: 'positive',
      }),
    ).rejects.toMatchObject({
      code: 'volume-check-failed',
      message: 'Custom volume guard failed',
    });
    expect(checkSpy).toHaveBeenCalledTimes(1);

    // Holed profile: FakeKernel volume follows net area (from loopsMm/holesMm and areaMm2) and ring Cut
    const circlePts = Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2;
      return {
        x: Math.round((15 + 5 * Math.cos(a)) * 100) / 100,
        y: Math.round((10 + 5 * Math.sin(a)) * 100) / 100,
      };
    });
    const holedProfile: KernelProfile2D = {
      id: 'holed-loops-only',
      closed: true,
      boundsMm: { minX: 0, minY: 0, maxX: 30, maxY: 20 },
      loopsMm: [
        {
          pointsMm: [
            { x: 0, y: 0 },
            { x: 30, y: 0 },
            { x: 30, y: 20 },
            { x: 0, y: 20 },
          ],
          holesMm: [circlePts],
        },
      ],
    };
    const holedExtrude = await kernel.extrude({
      profile: holedProfile,
      distanceMm: 10,
      direction: 'positive',
    });
    expect(holedExtrude.shape.volumeMm3).toBeCloseTo(5223.3, 1);

    const block40x30 = await kernel.extrude({
      profile: makeRectProfile('block', -5, -5, 35, 25),
      distanceMm: 10,
      direction: 'positive',
    });
    const ringCut = await kernel.boolean({
      op: 'cut',
      targetHandleId: block40x30.shape.handleId,
      toolHandleId: holedExtrude.shape.handleId,
    });
    expect(ringCut.volumeAfterMm3).toBeCloseTo(12000 - holedExtrude.shape.volumeMm3, 1);

    // Analytic segmentsMm rows (no areaMm2): circle, holed rect, D-profile
    const trueCircleExtrude = await kernel.extrude({
      profile: {
        id: 'true-circle',
        closed: true,
        boundsMm: { minX: 10, minY: 5, maxX: 20, maxY: 15 },
        loopsMm: [
          {
            pointsMm: circlePts,
            segmentsMm: [{ kind: 'circle', centerMm: { x: 15, y: 10 }, radiusMm: 5 }],
          },
        ],
      },
      distanceMm: 10,
      direction: 'positive',
    });
    expect(trueCircleExtrude.shape.volumeMm3).toBeCloseTo(Math.PI * 25 * 10, 2);
    expect(trueCircleExtrude.shape.faceCount).toBe(3);

    const trueHoledExtrude = await kernel.extrude({
      profile: {
        id: 'true-holed',
        closed: true,
        boundsMm: { minX: 0, minY: 0, maxX: 30, maxY: 20 },
        loopsMm: [
          {
            pointsMm: [
              { x: 0, y: 0 },
              { x: 30, y: 0 },
              { x: 30, y: 20 },
              { x: 0, y: 20 },
            ],
            startMm: { x: 0, y: 0 },
            segmentsMm: [
              { kind: 'line', endMm: { x: 30, y: 0 } },
              { kind: 'line', endMm: { x: 30, y: 20 } },
              { kind: 'line', endMm: { x: 0, y: 20 } },
              { kind: 'line', endMm: { x: 0, y: 0 } },
            ],
            holesMm: [
              {
                pointsMm: circlePts,
                segmentsMm: [{ kind: 'circle', centerMm: { x: 15, y: 10 }, radiusMm: 5 }],
              },
            ],
          },
        ],
      },
      distanceMm: 10,
      direction: 'positive',
    });
    expect(trueHoledExtrude.shape.volumeMm3).toBeCloseTo((600 - Math.PI * 25) * 10, 2);
    expect(trueHoledExtrude.shape.faceCount).toBe(7);

    const dProfileExtrude = await kernel.extrude({
      profile: {
        id: 'true-d-profile',
        closed: true,
        boundsMm: { minX: 0, minY: 0, maxX: 40, maxY: 20 },
        loopsMm: [
          {
            pointsMm: [
              { x: 0, y: 0 },
              { x: 40, y: 0 },
              { x: 20, y: 20 },
            ],
            startMm: { x: 0, y: 0 },
            segmentsMm: [
              { kind: 'line', endMm: { x: 40, y: 0 } },
              { kind: 'arc', midMm: { x: 20, y: 20 }, endMm: { x: 0, y: 0 } },
            ],
          },
        ],
      },
      distanceMm: 10,
      direction: 'positive',
    });
    expect(dProfileExtrude.shape.volumeMm3).toBeCloseTo(0.5 * Math.PI * 400 * 10, 2);
    expect(dProfileExtrude.shape.faceCount).toBe(4);
    kernel.dispose();
  });

  it('rebuilds feature lists with caching, suppression, rollback, and keep-last-good', async () => {
    const kernel = createFakeKernel();
    const baseSketch = makeRectProfile('sk-base', 0, 0, 20, 20);
    const holeSketch = makeRectProfile('sk-hole', 5, 5, 15, 15);
    const missSketch = makeRectProfile('sk-miss', 50, 50, 60, 60);

    const f1: ExtrudeFeature = {
      id: 'feat-1',
      name: 'Base',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-base',
      profileId: 'sk-base',
      distanceMm: 10,
      direction: 'positive',
    };
    const f2: CutFeature = {
      id: 'feat-2',
      name: 'Pocket',
      suppressed: false,
      kind: 'cut',
      sketchId: 'sk-hole',
      profileId: 'sk-hole',
      distanceMm: 10,
      direction: 'positive',
      targetBodyIds: ['feat-1'],
    };

    const first = await kernel.rebuild({
      features: [f1, f2],
      profiles: { 'sk-base': baseSketch, 'sk-hole': holeSketch },
    });
    expect(first.status).toBe('ok');
    expect(first.rolledBackToLastGood).toBe(false);
    expect(first.shapes).toHaveLength(1);
    expect(first.shapes[0]?.volumeMm3).toBe(3000);
    expect(first.featureReports.map((r) => r.cached)).toEqual([false, false]);
    expect(kernel.getLastGoodRebuild()).toEqual(first);

    const second = await kernel.rebuild({
      features: [f1, f2],
      profiles: { 'sk-base': baseSketch, 'sk-hole': holeSketch },
    });
    expect(second.featureReports.map((r) => r.cached)).toEqual([true, true]);

    const rolledTo1 = await kernel.rebuild({
      features: [f1, f2],
      profiles: { 'sk-base': baseSketch, 'sk-hole': holeSketch },
      rollback: { mode: 'after', featureId: 'feat-1' },
    });
    expect(rolledTo1.shapes[0]?.volumeMm3).toBe(4000);
    expect(rolledTo1.featureReports[1]).toMatchObject({ featureId: 'feat-2', skipped: true });

    await kernel.rebuild({
      features: [f1, f2],
      profiles: { 'sk-base': baseSketch, 'sk-hole': holeSketch },
    });

    const badCut: CutFeature = { ...f2, sketchId: 'sk-miss', profileId: 'sk-miss' };
    const failed = await kernel.rebuild({
      features: [f1, badCut],
      profiles: { 'sk-base': baseSketch, 'sk-miss': missSketch },
    });
    expect(failed.status).toBe('rolled-back');
    expect(failed.rolledBackToLastGood).toBe(true);
    expect(failed.error?.code).toBe('volume-check-failed');
    expect(failed.error?.featureId).toBe('feat-2');
    expect(failed.shapes[0]?.volumeMm3).toBe(3000);
    expect(kernel.getLastGoodRebuild()?.shapes[0]?.volumeMm3).toBe(3000);

    const suppressedCut = await kernel.rebuild({
      features: [f1, { ...f2, suppressed: true }],
      profiles: { 'sk-base': baseSketch, 'sk-hole': holeSketch },
    });
    expect(suppressedCut.status).toBe('ok');
    expect(suppressedCut.shapes[0]?.volumeMm3).toBe(4000);
    expect(suppressedCut.featureReports[1]).toMatchObject({ skipped: true, handleId: null });

    expect(filterActiveFeatures([f1, f2], { mode: 'start' })).toEqual({
      active: [],
      skippedAfterRollback: [f1, f2],
    });
    expect(filterActiveFeatures([f1, f2], { mode: 'after', featureId: 'feat-1' })).toEqual({
      active: [f1],
      skippedAfterRollback: [f2],
    });
    expect(filterActiveFeatures([f1, f2], { mode: 'end' })).toEqual({
      active: [f1, f2],
      skippedAfterRollback: [],
    });
  });

  it('replays solid Moves in timeline order and leaves record-only Moves alone', async () => {
    const kernel = createFakeKernel();
    const profiles = { sk: makeRectProfile('sk', 0, 0, 30, 20) };
    const extrude: ExtrudeFeature = {
      id: 'ex-1',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    };
    const move = (id: string, targetKind: 'solid' | 'sketch', x: number): MoveFeature => ({
      id,
      name: id,
      suppressed: false,
      kind: 'move',
      targetKind,
      targetIds: targetKind === 'solid' ? ['ex-1'] : ['sk'],
      deltaMm: { x, y: 0, z: 0 },
    });
    const result = await kernel.rebuild({
      profiles,
      features: [
        extrude,
        move('mv-1', 'solid', 20),
        move('mv-2', 'sketch', 99),
        move('mv-3', 'solid', 5),
      ],
    });
    expect(result.status).toBe('ok');
    expect(result.shapes.length).toBe(1);
    expect(result.shapes[0]?.featureId).toBe('ex-1');
    expect(result.shapes[0]?.volumeMm3).toBe(6000);
    expect(result.shapes[0]?.boundingBoxMm.min.x).toBe(25);
    expect(result.featureReports.map((r) => r.skipped)).toEqual([false, false, true, false]);
    const suppressed = await kernel.rebuild({
      profiles,
      features: [extrude, { ...move('mv-1', 'solid', 20), suppressed: true }],
    });
    expect(suppressed.shapes[0]?.boundingBoxMm.min.x).toBe(0);
    const rolled = await kernel.rebuild({
      profiles,
      features: [extrude, move('mv-1', 'solid', 20)],
      rollback: { mode: 'after', featureId: 'ex-1' },
    });
    expect(rolled.shapes[0]?.boundingBoxMm.min.x).toBe(0);
  });

  it('tags cap and side planar faces for box extrude and marks curved cylinder faces non-planar', async () => {
    const kernel = createFakeKernel();
    const boxProfile: KernelProfile2D = {
      id: 'sk-box',
      closed: true,
      boundsMm: { minX: 0, minY: 0, maxX: 20, maxY: 10 },
      areaMm2: 200,
      planeOriginMm: { x: 0, y: 0, z: 0 },
      planeNormal: { x: 0, y: 0, z: 1 },
      planeXAxis: { x: 1, y: 0, z: 0 },
      loopsMm: [
        {
          pointsMm: [
            { x: 0, y: 0 },
            { x: 20, y: 0 },
            { x: 20, y: 10 },
            { x: 0, y: 10 },
          ],
          startMm: { x: 0, y: 0 },
          segmentsMm: [
            { kind: 'line', endMm: { x: 20, y: 0 }, entityId: 'l-1' },
            { kind: 'line', endMm: { x: 20, y: 10 }, entityId: 'l-2' },
            { kind: 'line', endMm: { x: 0, y: 10 }, entityId: 'l-3' },
            { kind: 'line', endMm: { x: 0, y: 0 }, entityId: 'l-4' },
          ],
        },
      ],
    };
    const circleProfile: KernelProfile2D = {
      id: 'sk-cyl',
      closed: true,
      boundsMm: { minX: 0, minY: 0, maxX: 20, maxY: 20 },
      areaMm2: 314,
      planeOriginMm: { x: 0, y: 0, z: 0 },
      planeNormal: { x: 0, y: 0, z: 1 },
      planeXAxis: { x: 1, y: 0, z: 0 },
      loopsMm: [
        {
          pointsMm: [
            { x: 20, y: 10 },
            { x: 10, y: 20 },
            { x: 0, y: 10 },
            { x: 10, y: 0 },
          ],
          startMm: { x: 20, y: 10 },
          segmentsMm: [{ kind: 'circle', centerMm: { x: 10, y: 10 }, radiusMm: 10 }],
        },
      ],
    };
    const res = await kernel.rebuild({
      profiles: { 'sk-box': boxProfile, 'sk-cyl': circleProfile },
      features: [
        {
          id: 'ex-box',
          name: 'Extrude 1',
          suppressed: false,
          kind: 'extrude',
          sketchId: 'sk-box',
          profileId: null,
          distanceMm: 10,
          direction: 'positive',
        },
        {
          id: 'ex-cyl',
          name: 'Extrude 2',
          suppressed: false,
          kind: 'extrude',
          sketchId: 'sk-cyl',
          profileId: null,
          distanceMm: 10,
          direction: 'positive',
        },
      ],
    });
    const boxRoles = res.featureReports[0]?.taggedFaces?.map((f) => f.role) ?? [];
    expect([...boxRoles].sort()).toEqual([
      'cap:end',
      'cap:start',
      'side:l-1',
      'side:l-2',
      'side:l-3',
      'side:l-4',
    ]);
    const cylRoles = res.featureReports[1]?.taggedFaces?.map((f) => f.role) ?? [];
    expect(cylRoles).toEqual(['cap:start', 'cap:end']);

    const cylHandle = res.shapes[1]?.handleId ?? '';
    const cylMesh = await kernel.tessellate({ handleId: cylHandle, quality: 'standard' });
    expect(cylMesh.mesh.faceGroups?.some((g) => g.planar === false)).toBe(true);
    expect(cylMesh.mesh.faceGroups?.find((g) => g.role === 'cap:end')?.planar).toBe(true);
  });

  it('replays Boolean union, subtract, intersect, keepTools, disjoint compound warning, and rollback', async () => {
    const kernel = createFakeKernel();
    const profiles = {
      'sk-a': makeRectProfile('sk-a', 0, 0, 20, 20),
      'sk-b': makeRectProfile('sk-b', 10, 0, 30, 20),
      'sk-far': makeRectProfile('sk-far', 50, 0, 60, 10),
    };
    const makeExtrude = (id: string, sketchId: string): ExtrudeFeature => ({
      id,
      name: id,
      suppressed: false,
      kind: 'extrude',
      sketchId,
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    });
    const exA = makeExtrude('ex-1', 'sk-a');
    const exB = makeExtrude('ex-2', 'sk-b');
    const exFar = makeExtrude('ex-far', 'sk-far');
    const makeBool = (
      operation: BooleanFeature['operation'],
      toolId: string,
      keepTools = false,
    ): BooleanFeature => ({
      id: 'bool-1',
      name: 'Boolean 1',
      suppressed: false,
      kind: 'boolean',
      operation,
      targetBodyId: 'ex-1',
      toolBodyIds: [toolId],
      keepTools,
    });

    const unionRes = await kernel.rebuild({
      profiles,
      features: [exA, exB, makeBool('union', 'ex-2')],
    });
    expect(unionRes.status).toBe('ok');
    expect(unionRes.shapes).toHaveLength(1);
    expect(unionRes.shapes[0]?.featureId).toBe('ex-1');
    expect(unionRes.shapes[0]?.volumeMm3).toBe(6000);

    const subRes = await kernel.rebuild({
      profiles,
      features: [exA, exB, makeBool('subtract', 'ex-2')],
    });
    expect(subRes.status).toBe('ok');
    expect(subRes.shapes).toHaveLength(1);
    expect(subRes.shapes[0]?.volumeMm3).toBe(2000);

    const intRes = await kernel.rebuild({
      profiles,
      features: [exA, exB, makeBool('intersect', 'ex-2')],
    });
    expect(intRes.status).toBe('ok');
    expect(intRes.shapes).toHaveLength(1);
    expect(intRes.shapes[0]?.volumeMm3).toBe(2000);

    const keptRes = await kernel.rebuild({
      profiles,
      features: [exA, exB, makeBool('subtract', 'ex-2', true)],
    });
    expect(keptRes.status).toBe('ok');
    expect(keptRes.shapes).toHaveLength(2);
    expect(keptRes.shapes[0]?.volumeMm3).toBe(2000);
    expect(keptRes.shapes[1]?.volumeMm3).toBe(4000);

    const compoundRes = await kernel.rebuild({
      profiles,
      features: [exA, exFar, makeBool('union', 'ex-far')],
    });
    expect(compoundRes.status).toBe('ok');
    expect(compoundRes.shapes).toHaveLength(1);
    expect(compoundRes.shapes[0]?.volumeMm3).toBe(5000);
    expect(compoundRes.featureReports[2]).toMatchObject({ featureId: 'bool-1', status: 'warning' });
    expect(compoundRes.featureReports[2]?.message).toContain('compound');

    await kernel.rebuild({ profiles, features: [exA, exB, makeBool('union', 'ex-2')] });
    for (const badOp of ['subtract', 'intersect'] as const) {
      const failed = await kernel.rebuild({
        profiles,
        features: [exA, exFar, makeBool(badOp, 'ex-far')],
      });
      expect(failed.status).toBe('rolled-back');
      expect(failed.rolledBackToLastGood).toBe(true);
      expect(failed.featureReports[2]).toMatchObject({ featureId: 'bool-1', status: 'failed' });
      expect(failed.shapes).toHaveLength(1);
      expect(failed.shapes[0]?.volumeMm3).toBe(6000);
    }
  });

  it('replays simple, counterbore, countersink holes and rolls back on broken face ref in FakeKernel', async () => {
    const kernel = createFakeKernel();
    const boxProfile: KernelProfile2D = {
      id: 'sk-hole',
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
            { kind: 'line', endMm: { x: 40, y: 0 }, entityId: 'l-1' },
            { kind: 'line', endMm: { x: 40, y: 30 }, entityId: 'l-2' },
            { kind: 'line', endMm: { x: 0, y: 30 }, entityId: 'l-3' },
            { kind: 'line', endMm: { x: 0, y: 0 }, entityId: 'l-4' },
          ],
        },
      ],
    };
    const base: ExtrudeFeature = {
      id: 'ex-1',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-hole',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    };
    const simpleHole: HoleFeature = {
      id: 'h-1',
      name: 'Hole 1',
      suppressed: false,
      kind: 'hole',
      face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
      pointsMm: [
        { x: -10, y: 0 },
        { x: 10, y: 0 },
      ],
      holeType: 'simple',
      diameterMm: 6.4,
      depth: 'through',
    };

    const r1 = await kernel.rebuild({
      profiles: { 'sk-hole': boxProfile },
      features: [base, simpleHole],
    });
    expect(r1.status).toBe('ok');
    expect(r1.shapes).toHaveLength(1);
    expect(r1.shapes[0]?.featureId).toBe('ex-1');
    expect(r1.shapes[0]?.volumeMm3).toBeCloseTo(12_000 - 2 * Math.PI * 3.2 * 3.2 * 10, 3);

    const cbHole: HoleFeature = {
      ...simpleHole,
      holeType: 'counterbore',
      depth: 8,
      counterboreDiameterMm: 11,
      counterboreDepthMm: 4,
      pointsMm: [{ x: 0, y: 0 }],
    };
    const rCb = await kernel.rebuild({
      profiles: { 'sk-hole': boxProfile },
      features: [base, cbHole],
    });
    expect(rCb.status).toBe('ok');
    expect(rCb.shapes[0]?.volumeMm3).toBeCloseTo(
      12_000 - (Math.PI * 5.5 * 5.5 * 4 + Math.PI * 3.2 * 3.2 * 4),
      3,
    );

    const csHole: HoleFeature = {
      ...simpleHole,
      holeType: 'countersink',
      depth: 'through',
      countersinkDiameterMm: 12,
      countersinkAngleDeg: 90,
      pointsMm: [{ x: 0, y: 0 }],
    };
    const rCs = await kernel.rebuild({
      profiles: { 'sk-hole': boxProfile },
      features: [base, csHole],
    });
    expect(rCs.status).toBe('ok');
    expect(rCs.shapes[0]?.volumeMm3).toBeLessThan(12_000 - Math.PI * 3.2 * 3.2 * 10);

    const suppressed = await kernel.rebuild({
      profiles: { 'sk-hole': boxProfile },
      features: [base, { ...simpleHole, suppressed: true }],
    });
    expect(suppressed.shapes[0]?.volumeMm3).toBe(12_000);

    const broken = await kernel.rebuild({
      profiles: { 'sk-hole': boxProfile },
      features: [
        base,
        { ...simpleHole, face: { kind: 'face', featureId: 'ex-1', role: 'side:missing' } },
      ],
    });
    expect(broken.status).toBe('rolled-back');
    expect(broken.rolledBackToLastGood).toBe(true);
    expect(broken.error?.code).toBe('not-found');
    expect(broken.featureReports.find((r) => r.featureId === 'h-1')?.status).toBe('failed');
    expect(broken.shapes[0]?.volumeMm3).toBe(12_000);
  });

  function makeFakeFilletFeature(
    id: string,
    mode: 'fillet' | 'chamfer',
    edgeRef: { readonly featureId: string; readonly roleA: string; readonly roleB: string },
    radiusMm: number,
  ) {
    return {
      id,
      name: mode === 'chamfer' ? 'Chamfer 1' : 'Fillet 1',
      suppressed: false,
      kind: 'fillet' as const,
      mode,
      edges: [edgeRef],
      radiusMm,
      ...(mode === 'chamfer'
        ? { chamferType: 'distance-angle' as const, distanceMm: radiusMm, angleDeg: 30 }
        : {}),
      tangentChain: mode === 'fillet',
    };
  }

  it('tags box edges, replays fillet/chamfer volume reduction, and rolls back oversized sizes', async () => {
    const kernel = createFakeKernel();
    const box = makeRectProfile('sk-box', 0, 0, 20, 20);
    const ex = {
      id: 'ex-1',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude' as const,
      sketchId: 'sk-box',
      profileId: null,
      distanceMm: 10,
      direction: 'positive' as const,
    };
    const base = await kernel.rebuild({ profiles: { 'sk-box': box }, features: [ex] });
    expect(base.shapes[0]?.edges).toHaveLength(12);
    const mesh = await kernel.tessellate({
      handleId: base.shapes[0]?.handleId ?? '',
      quality: 'standard',
    });
    const edgeRef = mesh.mesh.edgeGroups?.[0]?.ref;
    if (!edgeRef) throw new Error('expected fake box edge ref');

    const filleted = await kernel.rebuild({
      profiles: { 'sk-box': box },
      features: [ex, makeFakeFilletFeature('fil-1', 'fillet', edgeRef, 2)],
    });
    expect(filleted.status).toBe('ok');
    expect(filleted.shapes[0]?.volumeMm3).toBeLessThan(base.shapes[0]?.volumeMm3 ?? 0);

    const chamfered = await kernel.rebuild({
      profiles: { 'sk-box': box },
      features: [ex, makeFakeFilletFeature('chm-1', 'chamfer', edgeRef, 2)],
    });
    expect(chamfered.status).toBe('ok');
    expect(chamfered.shapes[0]?.volumeMm3).toBeLessThan(base.shapes[0]?.volumeMm3 ?? 0);

    const tooBig = await kernel.rebuild({
      profiles: { 'sk-box': box },
      features: [ex, makeFakeFilletFeature('fil-bad', 'fillet', edgeRef, 50)],
    });
    expect(tooBig.status).toBe('rolled-back');
    expect(tooBig.error?.featureId).toBe('fil-bad');
    expect(tooBig.shapes[0]?.volumeMm3).toBe(chamfered.shapes[0]?.volumeMm3);
  });

  it('measures edge length and face area/perimeter on the job lane', async () => {
    const kernel = createFakeKernel();
    const box = makeRectProfile('sk-measure', 0, 0, 60, 40);
    const rebuild = await kernel.rebuild({
      profiles: { 'sk-measure': box },
      features: [
        {
          id: 'ex-1',
          name: 'Extrude 1',
          suppressed: false,
          kind: 'extrude',
          sketchId: 'sk-measure',
          profileId: null,
          distanceMm: 10,
          direction: 'positive',
        },
      ],
    });
    const handleId = rebuild.shapes[0]?.handleId ?? '';
    const mesh = await kernel.tessellate({ handleId, quality: 'standard' });
    const edgeId = mesh.mesh.edgeGroups?.[0]?.edgeId;
    const capFace = mesh.mesh.faceGroups?.find((g) => g.role === 'cap:end');
    expect(edgeId).toBeDefined();
    expect(capFace).toBeDefined();

    const edgeRes = await kernel.measureElement(
      { handleId, kind: 'edge', edgeId },
      { lane: 'job' },
    );
    expect(edgeRes.kind).toBe('edge');
    expect(edgeRes.approximate).toBe(false);
    expect([10, 40, 60]).toContain(Math.round(edgeRes.lengthMm ?? 0));

    const faceRes = await kernel.measureElement(
      { handleId, kind: 'face', faceId: capFace?.faceId },
      { lane: 'job' },
    );
    expect(faceRes).toEqual({
      kind: 'face',
      approximate: false,
      areaMm2: 2400,
      perimeterMm: 200,
    });

    await expect(
      kernel.measureElement({ handleId: 'missing', kind: 'edge', edgeId: 0 }, { lane: 'job' }),
    ).rejects.toThrow(/not found/i);
    await expect(
      kernel.measureElement({ handleId, kind: 'face', faceId: 999999 }, { lane: 'job' }),
    ).rejects.toThrow(/not found/i);
  });
});
