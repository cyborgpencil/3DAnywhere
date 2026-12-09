import { afterEach, describe, expect, it, vi } from 'vitest';
import { measureVolume, setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import type { BooleanFeature, ExtrudeFeature } from '@3da/core';
import type { KernelProfile2D } from '../protocol/types';
import type { SpikeWorkerRequest, SpikeWorkerResponse } from '../protocol/spikeTypes';
import { createExtrudedSolid } from '../occt-worker/solidGeometry';
import { runTessellateBatch, tessellateStoredShape } from '../occt-worker/solidIo';
import { runRebuild } from '../occt-worker/solidRebuild';
import { createSolidSession, disposeSolidSession } from '../occt-worker/solidSession';
import { createOcctWorkerKernel } from './occtWorkerKernel';

class FakeWorker {
  onmessage: ((event: MessageEvent<SpikeWorkerResponse>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent<unknown>) => void) | null = null;
  readonly posted: SpikeWorkerRequest[] = [];
  terminated = false;

  postMessage(message: SpikeWorkerRequest): void {
    this.posted.push(message);
  }

  emitResponse(response: SpikeWorkerResponse): void {
    this.onmessage?.({ data: response } as MessageEvent<SpikeWorkerResponse>);
  }

  emitError(message: string): void {
    this.onerror?.({ message } as ErrorEvent);
  }

  terminate(): void {
    this.terminated = true;
  }
}

describe('OcctWorkerKernel', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('correlates requests/responses and rejects on payload errors, timeouts, worker errors, and terminate', async () => {
    const fakeWorker = new FakeWorker();
    const kernel = createOcctWorkerKernel({
      createWorker: () => fakeWorker as unknown as Worker,
    });

    const initPromise = kernel.init();
    const req1 = fakeWorker.posted[0];
    expect(req1?.op).toBe('init');
    if (req1) {
      fakeWorker.emitResponse({
        kind: 'result',
        requestId: req1.requestId,
        op: 'init',
        payload: { totalMs: 400, fetchMs: 120, compileMs: 180, initMs: 100, wasmBytes: 12345 },
      });
    }
    await expect(initPromise).resolves.toMatchObject({ totalMs: 400, wasmBytes: 12345 });

    const rebuildPromise = kernel.rebuild10();
    const req2 = fakeWorker.posted[1];
    expect(req2?.op).toBe('rebuild10');
    if (req2) {
      fakeWorker.emitResponse({
        kind: 'result',
        requestId: req2.requestId,
        op: 'rebuild10',
        payload: { ms: 42, volumeMm3: 55000, featureCount: 10 },
      });
    }
    await expect(rebuildPromise).resolves.toEqual({ ms: 42, volumeMm3: 55000, featureCount: 10 });

    const errPromise = kernel.stepRoundTrip();
    const req3 = fakeWorker.posted[2];
    if (req3) {
      fakeWorker.emitResponse({
        kind: 'error',
        requestId: req3.requestId,
        op: 'stepRoundTrip',
        message: 'STEP failed',
      });
    }
    await expect(errPromise).rejects.toThrow('OCCT worker stepRoundTrip failed: STEP failed');

    try {
      vi.useFakeTimers();
      const timeoutWorker = new FakeWorker();
      const timeoutKernel = createOcctWorkerKernel({
        timeoutMs: 250,
        createWorker: () => timeoutWorker as unknown as Worker,
      });
      const promise = timeoutKernel.memory();
      const assertion = expect(promise).rejects.toThrow(
        'OCCT worker memory timed out after 250 ms',
      );
      await vi.advanceTimersByTimeAsync(250);
      await assertion;
    } finally {
      vi.useRealTimers();
    }

    const errWorker = new FakeWorker();
    const errKernel = createOcctWorkerKernel({
      createWorker: () => errWorker as unknown as Worker,
    });
    const p1 = errKernel.init();
    errWorker.emitError('Worker crashed');
    await expect(p1).rejects.toThrow('OCCT worker error: Worker crashed');

    const p2 = errKernel.rebuild10();
    errKernel.terminate();
    expect(errWorker.terminated).toBe(true);
    await expect(p2).rejects.toThrow('OCCT worker terminated');
    await expect(errKernel.memory()).rejects.toThrow(
      'OCCT worker already terminated before memory',
    );

    // Real OCCT WASM: true circle, true rect-with-circle-hole, true 3-point arc D-profile, open arc surface, and legacy 24-gon fallback
    setOC(await initOpenCascade());
    const circlePts = Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2;
      return {
        x: Math.round((15 + 5 * Math.cos(a)) * 100) / 100,
        y: Math.round((10 + 5 * Math.sin(a)) * 100) / 100,
      };
    });
    const rectPts = [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 20 },
      { x: 0, y: 20 },
    ];
    const rectSegments = [
      { kind: 'line' as const, endMm: { x: 30, y: 0 } },
      { kind: 'line' as const, endMm: { x: 30, y: 20 } },
      { kind: 'line' as const, endMm: { x: 0, y: 20 } },
      { kind: 'line' as const, endMm: { x: 0, y: 0 } },
    ];

    // 1. 10 mm true circle extruded 10 mm -> ~785.4 mm3 within 0.1% and 3 faces
    const cylSolid = createExtrudedSolid({
      profile: {
        id: 'occt-true-circle',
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
    const expectedCylVol = Math.PI * 25 * 10;
    expect(Math.abs(measureVolume(cylSolid) - expectedCylVol) / expectedCylVol).toBeLessThan(0.001);
    expect(cylSolid.faces.length).toBe(3);
    expect(cylSolid.boundingBox.bounds).toEqual([
      [10, 5, 0],
      [20, 15, 10],
    ]);

    // 2. 30 x 20 rect with centred 10 mm true circle hole (10 mm deep) -> ~5214.6 mm3 and 7 faces
    const expectedExactVol = (600 - Math.PI * 25) * 10;
    const trueHoledProfile: KernelProfile2D = {
      id: 'occt-true-holed',
      closed: true,
      boundsMm: { minX: 0, minY: 0, maxX: 30, maxY: 20 },
      loopsMm: [
        {
          pointsMm: rectPts,
          startMm: { x: 0, y: 0 },
          segmentsMm: rectSegments,
          holesMm: [
            {
              pointsMm: circlePts,
              segmentsMm: [{ kind: 'circle', centerMm: { x: 15, y: 10 }, radiusMm: 5 }],
            },
          ],
        },
      ],
    };

    const posSolid = createExtrudedSolid({
      profile: trueHoledProfile,
      distanceMm: 10,
      direction: 'positive',
    });
    const posVol = measureVolume(posSolid);
    expect(Math.abs(posVol - expectedExactVol) / expectedExactVol).toBeLessThan(0.001);
    expect(posSolid.faces.length).toBe(7);
    expect(posSolid.boundingBox.bounds).toEqual([
      [0, 0, 0],
      [30, 20, 10],
    ]);

    const symSolid = createExtrudedSolid({
      profile: trueHoledProfile,
      distanceMm: 10,
      direction: 'symmetric',
    });
    expect(Math.abs(measureVolume(symSolid) - expectedExactVol) / expectedExactVol).toBeLessThan(
      0.001,
    );
    expect(symSolid.faces.length).toBe(7);
    expect(symSolid.boundingBox.bounds).toEqual([
      [0, 0, -5],
      [30, 20, 5],
    ]);

    const blockSolid = createExtrudedSolid({
      profile: {
        id: 'occt-block',
        closed: true,
        boundsMm: { minX: -5, minY: -5, maxX: 35, maxY: 25 },
        loopsMm: [
          {
            pointsMm: [
              { x: -5, y: -5 },
              { x: 35, y: -5 },
              { x: 35, y: 25 },
              { x: -5, y: 25 },
            ],
          },
        ],
      },
      distanceMm: 10,
      direction: 'positive',
    });
    const cutSolid = blockSolid.cut(posSolid);
    expect(Math.abs(measureVolume(cutSolid) - (12000 - posVol)) / 12000).toBeLessThan(0.001);

    // 3. D-profile with true 3-point arc -> ~6283.19 mm3 within 0.1% and 4 faces
    const dSolid = createExtrudedSolid({
      profile: {
        id: 'occt-true-d',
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
    const expectedDVol = 0.5 * Math.PI * 400 * 10;
    expect(Math.abs(measureVolume(dSolid) - expectedDVol) / expectedDVol).toBeLessThan(0.001);
    expect(dSolid.faces.length).toBe(4);

    // 4. Open 3-point arc surface (1 cylindrical face)
    const openArcSurface = createExtrudedSolid({
      profile: {
        id: 'occt-open-arc',
        closed: false,
        surface: true,
        boundsMm: { minX: 0, minY: 0, maxX: 40, maxY: 20 },
        openPolylinesMm: [
          {
            pointsMm: [
              { x: 0, y: 0 },
              { x: 40, y: 0 },
            ],
            startMm: { x: 0, y: 0 },
            segmentsMm: [{ kind: 'arc', midMm: { x: 20, y: 20 }, endMm: { x: 40, y: 0 } }],
          },
        ],
      },
      distanceMm: 10,
      direction: 'positive',
    });
    expect(openArcSurface.faces.length).toBe(1);

    // 5. Legacy pointsMm-only fallback (24-gon hole without segmentsMm) still works
    const fallbackSolid = createExtrudedSolid({
      profile: {
        id: 'occt-fallback-holed',
        closed: true,
        boundsMm: { minX: 0, minY: 0, maxX: 30, maxY: 20 },
        loopsMm: [{ pointsMm: rectPts, holesMm: [circlePts] }],
      },
      distanceMm: 10,
      direction: 'positive',
    });
    expect(fallbackSolid.faces.length).toBe(4 + 24 + 2);

    fallbackSolid.delete();
    openArcSurface.delete();
    dSolid.delete();
    cutSolid.delete();
    blockSolid.delete();
    symSolid.delete();
    posSolid.delete();
    cylSolid.delete();
  }, 30_000);

  it('replays a solid Move on a real OCCT shape: same volume and faces, translated bounds, cached', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    const rect: KernelProfile2D = {
      id: 'sk',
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
        },
      ],
    };
    const base = {
      suppressed: false,
      sketchId: 'sk',
      profileId: null,
      distanceMm: 10,
      direction: 'positive' as const,
    };
    const request = {
      profiles: { sk: rect },
      features: [
        { ...base, id: 'ex-1', name: 'Extrude 1', kind: 'extrude' as const },
        {
          id: 'mv-1',
          name: 'Move 1',
          suppressed: false,
          kind: 'move' as const,
          targetKind: 'solid' as const,
          targetIds: ['ex-1'],
          deltaMm: { x: 20, y: -5, z: 3 },
        },
      ],
    };
    const first = runRebuild(session, request);
    expect(first.status).toBe('ok');
    expect(first.shapes.length).toBe(1);
    const moved = first.shapes[0];
    expect(moved?.featureId).toBe('ex-1');
    expect(moved?.volumeMm3).toBeCloseTo(6000, 3);
    expect(moved?.faceCount).toBe(6);
    expect(moved?.boundingBoxMm.min.x).toBeCloseTo(20, 4);
    expect(moved?.boundingBoxMm.min.y).toBeCloseTo(-5, 4);
    expect(moved?.boundingBoxMm.min.z).toBeCloseTo(3, 4);
    expect(moved?.boundingBoxMm.max.x).toBeCloseTo(50, 4);
    const again = runRebuild(session, request);
    expect(again.shapes[0]?.handleId).toBe(moved?.handleId);
    const suppressed = runRebuild(session, {
      ...request,
      features: request.features.map((f) => (f.id === 'mv-1' ? { ...f, suppressed: true } : f)),
    });
    expect(suppressed.shapes[0]?.boundingBoxMm.min.x).toBeCloseTo(0, 4);
    const upstreamHandle = suppressed.shapes[0]?.handleId;
    expect(upstreamHandle).toBeDefined();
    expect(
      tessellateStoredShape(session, upstreamHandle ?? '', 'standard').triangleCount,
    ).toBeGreaterThan(0);
    disposeSolidSession(session);
  }, 30_000);

  it('tags planar cap and side faces on real OCCT Extrude and Cut shapes', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    const boxProfile: KernelProfile2D = {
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
    const cutProfile: KernelProfile2D = {
      id: 'sk-cut',
      closed: true,
      boundsMm: { minX: 10, minY: 10, maxX: 30, maxY: 20 },
      planeOriginMm: { x: 0, y: 0, z: 10 },
      planeNormal: { x: 0, y: 0, z: 1 },
      planeXAxis: { x: 1, y: 0, z: 0 },
      loopsMm: [
        {
          pointsMm: [
            { x: 10, y: 10 },
            { x: 30, y: 10 },
            { x: 30, y: 20 },
            { x: 10, y: 20 },
          ],
          startMm: { x: 10, y: 10 },
          segmentsMm: [
            { kind: 'line', endMm: { x: 30, y: 10 }, entityId: 'c-1' },
            { kind: 'line', endMm: { x: 30, y: 20 }, entityId: 'c-2' },
            { kind: 'line', endMm: { x: 10, y: 20 }, entityId: 'c-3' },
            { kind: 'line', endMm: { x: 10, y: 10 }, entityId: 'c-4' },
          ],
        },
      ],
    };
    const res1 = runRebuild(session, {
      profiles: { 'sk-box': boxProfile },
      features: [
        {
          id: 'ex-1',
          name: 'Extrude 1',
          suppressed: false,
          kind: 'extrude',
          sketchId: 'sk-box',
          profileId: null,
          distanceMm: 10,
          direction: 'positive',
        },
      ],
    });
    expect(res1.status).toBe('ok');
    const roles1 = res1.featureReports[0]?.taggedFaces?.map((f) => f.role) ?? [];
    expect(roles1).toContain('cap:start');
    expect(roles1).toContain('cap:end');
    expect(roles1).toContain('side:e-bottom');
    expect(roles1).toContain('side:e-right');
    expect(roles1).toContain('side:e-top');
    expect(roles1).toContain('side:e-left');

    const handle1 = res1.shapes[0]?.handleId ?? '';
    const mesh1 = tessellateStoredShape(session, handle1, 'standard');
    const endGroup = mesh1.faceGroups?.find((g) => g.role === 'cap:end');
    expect(endGroup?.planar).toBe(true);
    expect(endGroup?.plane?.originMm.z).toBeCloseTo(10, 4);
    expect(endGroup?.plane?.normal).toEqual({ x: 0, y: 0, z: 1 });
    const maxGroupEnd = (mesh1.faceGroups ?? []).reduce(
      (acc, g) => Math.max(acc, g.start + g.count),
      0,
    );
    expect(maxGroupEnd).toBeLessThanOrEqual(mesh1.triangleCount);

    const res2 = runRebuild(session, {
      profiles: { 'sk-box': boxProfile, 'sk-cut': cutProfile },
      features: [
        {
          id: 'ex-1',
          name: 'Extrude 1',
          suppressed: false,
          kind: 'extrude',
          sketchId: 'sk-box',
          profileId: null,
          distanceMm: 10,
          direction: 'positive',
        },
        {
          id: 'cut-1',
          name: 'Cut 1',
          suppressed: false,
          kind: 'cut',
          sketchId: 'sk-cut',
          profileId: null,
          distanceMm: 4,
          direction: 'negative',
          targetBodyIds: ['ex-1'],
        },
      ],
    });
    expect(res2.status).toBe('ok');
    const cutRoles = res2.featureReports[1]?.taggedFaces?.map((f) => f.role) ?? [];
    expect(cutRoles).toContain('cap:end');
    expect(cutRoles).toContain('side:c-1');
    disposeSolidSession(session);
  }, 30_000);

  it('replays Boolean union, subtract, intersect, keepTools, disjoint compound warning, and rollback in OCCT', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    const boxProfile = (id: string, minX: number, maxX: number, maxY = 20): KernelProfile2D => ({
      id,
      closed: true,
      boundsMm: { minX, minY: 0, maxX, maxY },
      loopsMm: [
        {
          pointsMm: [
            { x: minX, y: 0 },
            { x: maxX, y: 0 },
            { x: maxX, y: maxY },
            { x: minX, y: maxY },
          ],
        },
      ],
    });
    const profiles = {
      'sk-a': boxProfile('sk-a', 0, 20),
      'sk-b': boxProfile('sk-b', 10, 30),
      'sk-far': boxProfile('sk-far', 50, 60, 10),
    };
    const mkEx = (id: string, sketchId: string): ExtrudeFeature => ({
      id,
      name: id,
      suppressed: false,
      kind: 'extrude',
      sketchId,
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    });
    const exA = mkEx('ex-1', 'sk-a');
    const exB = mkEx('ex-2', 'sk-b');
    const exFar = mkEx('ex-far', 'sk-far');
    const mkBool = (
      op: BooleanFeature['operation'],
      toolId: string,
      keepTools = false,
    ): BooleanFeature => ({
      id: 'bool-1',
      name: 'Boolean 1',
      suppressed: false,
      kind: 'boolean',
      operation: op,
      targetBodyId: 'ex-1',
      toolBodyIds: [toolId],
      keepTools,
    });

    const unionRes = runRebuild(session, {
      profiles,
      features: [exA, exB, mkBool('union', 'ex-2')],
    });
    expect(unionRes.status).toBe('ok');
    expect(unionRes.shapes).toHaveLength(1);
    expect(unionRes.shapes[0]?.featureId).toBe('ex-1');
    expect(unionRes.shapes[0]?.volumeMm3).toBeCloseTo(6000, 1);

    const subRes = runRebuild(session, {
      profiles,
      features: [exA, exB, mkBool('subtract', 'ex-2')],
    });
    expect(subRes.status).toBe('ok');
    expect(subRes.shapes[0]?.volumeMm3).toBeCloseTo(2000, 1);

    const intRes = runRebuild(session, {
      profiles,
      features: [exA, exB, mkBool('intersect', 'ex-2')],
    });
    expect(intRes.status).toBe('ok');
    expect(intRes.shapes[0]?.volumeMm3).toBeCloseTo(2000, 1);

    const keptRes = runRebuild(session, {
      profiles,
      features: [exA, exB, mkBool('subtract', 'ex-2', true)],
    });
    expect(keptRes.status).toBe('ok');
    expect(keptRes.shapes).toHaveLength(2);
    expect(keptRes.shapes[1]?.volumeMm3).toBeCloseTo(4000, 1);

    const warnRes = runRebuild(session, {
      profiles,
      features: [exA, exFar, mkBool('union', 'ex-far')],
    });
    expect(warnRes.status).toBe('ok');
    expect(warnRes.featureReports[2]).toMatchObject({ featureId: 'bool-1', status: 'warning' });
    expect(warnRes.featureReports[2]?.message).toContain('compound');
    expect(warnRes.shapes[0]?.volumeMm3).toBeCloseTo(5000, 1);

    runRebuild(session, { profiles, features: [exA, exB, mkBool('union', 'ex-2')] });
    const badSub = runRebuild(session, {
      profiles,
      features: [exA, exFar, mkBool('subtract', 'ex-far')],
    });
    expect(badSub.status).toBe('rolled-back');
    expect(badSub.featureReports[2]).toMatchObject({ featureId: 'bool-1', status: 'failed' });
    expect(badSub.shapes[0]?.volumeMm3).toBeCloseTo(6000, 1);
    disposeSolidSession(session);
  }, 30_000);

  it('rolls an Intersect of bodies with no shared volume back with a plain message, in OCCT', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    const boxProfile = (id: string, minX: number, maxX: number): KernelProfile2D => ({
      id,
      closed: true,
      boundsMm: { minX, minY: 0, maxX, maxY: 20 },
      loopsMm: [
        {
          pointsMm: [
            { x: minX, y: 0 },
            { x: maxX, y: 0 },
            { x: maxX, y: 20 },
            { x: minX, y: 20 },
          ],
        },
      ],
    });
    const profiles = { 'sk-a': boxProfile('sk-a', 0, 20), 'sk-far': boxProfile('sk-far', 50, 70) };
    const mkEx = (id: string, sketchId: string): ExtrudeFeature => ({
      id,
      name: id,
      suppressed: false,
      kind: 'extrude',
      sketchId,
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    });
    const bool: BooleanFeature = {
      id: 'bool-1',
      name: 'Boolean 1',
      suppressed: false,
      kind: 'boolean',
      operation: 'intersect',
      targetBodyId: 'ex-1',
      toolBodyIds: ['ex-far'],
      keepTools: false,
    };
    const res = runRebuild(session, {
      profiles,
      features: [mkEx('ex-1', 'sk-a'), mkEx('ex-far', 'sk-far'), bool],
    });
    expect(res.status).toBe('rolled-back');
    expect(res.featureReports[0]).toMatchObject({ featureId: 'bool-1', status: 'failed' });
    expect(res.error?.message).toBe('Intersect produced zero volume.');
    disposeSolidSession(session);
  }, 30_000);

  it('replays simple, counterbore, countersink, and side-face holes in OCCT and keeps last-good on broken ref', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    const boxProfile: KernelProfile2D = {
      id: 'sk-hole-box',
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
    const baseBox = {
      id: 'ex-1',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude' as const,
      sketchId: 'sk-hole-box',
      profileId: null,
      distanceMm: 10,
      direction: 'positive' as const,
    };

    // 1. Two simple through holes (Ø6.40 mm) in one HoleFeature.
    const resSimple = runRebuild(session, {
      profiles: { 'sk-hole-box': boxProfile },
      features: [
        baseBox,
        {
          id: 'hole-1',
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
        },
      ],
    });
    expect(resSimple.status).toBe('ok');
    expect(resSimple.shapes).toHaveLength(1);
    const simpleVol = 12_000 - 2 * Math.PI * 3.2 * 3.2 * 10;
    expect(resSimple.shapes[0]?.volumeMm3).toBeCloseTo(simpleVol, 0);
    const simpleMesh = tessellateStoredShape(
      session,
      resSimple.shapes[0]?.handleId ?? '',
      'standard',
    );
    const topGroup = simpleMesh.faceGroups?.find((g) => g.role === 'cap:end');
    expect(topGroup?.planar).toBe(true);

    // 2. Blind counterbore (Ø6.40 × 8 mm, cb Ø11 × 4 mm).
    const resCb = runRebuild(session, {
      profiles: { 'sk-hole-box': boxProfile },
      features: [
        baseBox,
        {
          id: 'hole-cb',
          name: 'Hole 1',
          suppressed: false,
          kind: 'hole',
          face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
          pointsMm: [{ x: 0, y: 0 }],
          holeType: 'counterbore',
          diameterMm: 6.4,
          depth: 8,
          counterboreDiameterMm: 11,
          counterboreDepthMm: 4,
        },
      ],
    });
    expect(resCb.status).toBe('ok');
    const cbVol = 12_000 - (Math.PI * 5.5 * 5.5 * 4 + Math.PI * 3.2 * 3.2 * 4);
    expect(resCb.shapes[0]?.volumeMm3).toBeCloseTo(cbVol, 0);

    // 3. Through countersink (Ø6.40, cs Ø12 × 90°).
    const resCs = runRebuild(session, {
      profiles: { 'sk-hole-box': boxProfile },
      features: [
        baseBox,
        {
          id: 'hole-cs',
          name: 'Hole 1',
          suppressed: false,
          kind: 'hole',
          face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
          pointsMm: [{ x: 0, y: 0 }],
          holeType: 'countersink',
          diameterMm: 6.4,
          depth: 'through',
          countersinkDiameterMm: 12,
          countersinkAngleDeg: 90,
        },
      ],
    });
    expect(resCs.status).toBe('ok');
    const rBore = 3.2;
    const rCs = 6;
    const csDepth = rCs - rBore; // tan(45°) = 1
    const csRemoved =
      ((Math.PI * csDepth) / 3) * (rCs * rCs + rCs * rBore + rBore * rBore) +
      Math.PI * rBore * rBore * (10 - csDepth);
    expect(resCs.shapes[0]?.volumeMm3).toBeCloseTo(12_000 - csRemoved, 0);

    // 4. Side-face hole on side:e-right (origin at mid-height z=5, mid-y=15).
    const resSide = runRebuild(session, {
      profiles: { 'sk-hole-box': boxProfile },
      features: [
        baseBox,
        {
          id: 'hole-side',
          name: 'Hole 1',
          suppressed: false,
          kind: 'hole',
          face: { kind: 'face', featureId: 'ex-1', role: 'side:e-right' },
          pointsMm: [{ x: 0, y: 0 }],
          holeType: 'simple',
          diameterMm: 4,
          depth: 10,
        },
      ],
    });
    expect(resSide.status).toBe('ok');
    expect(resSide.shapes[0]?.volumeMm3).toBeCloseTo(12_000 - Math.PI * 2 * 2 * 10, 0);

    // 5. Broken face reference rolls back to last good and reports a clear failure.
    const resBroken = runRebuild(session, {
      profiles: { 'sk-hole-box': boxProfile },
      features: [
        baseBox,
        {
          id: 'hole-bad',
          name: 'Hole 1',
          suppressed: false,
          kind: 'hole',
          face: { kind: 'face', featureId: 'ex-1', role: 'side:missing' },
          pointsMm: [{ x: 0, y: 0 }],
          holeType: 'simple',
          diameterMm: 4,
          depth: 5,
        },
      ],
    });
    expect(resBroken.status).toBe('rolled-back');
    expect(resBroken.rolledBackToLastGood).toBe(true);
    expect(resBroken.error?.code).toBe('not-found');
    expect(resBroken.error?.message).toContain('face reference no longer resolves');
    expect(resBroken.shapes[0]?.volumeMm3).toBeCloseTo(12_000 - Math.PI * 2 * 2 * 10, 0);
    expect(resBroken.featureReports.find((r) => r.featureId === 'hole-bad')?.status).toBe('failed');

    const batch = runTessellateBatch(session, {
      items: resSide.shapes.map((s) => ({ handleId: s.handleId, quality: 'preview' })),
    });
    expect(batch.meshes).toHaveLength(resSide.shapes.length);
    expect(batch.meshes[0]?.meshVersion).toBe(`${resSide.shapes[0]?.handleId ?? ''}:preview:0.5`);

    disposeSolidSession(session);
  }, 30_000);
});
