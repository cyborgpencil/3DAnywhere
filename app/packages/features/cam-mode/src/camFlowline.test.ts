import { afterEach, describe, expect, it } from 'vitest';
import {
  isFeatureEnabled,
  resetFeatureFlags,
  setFeatureFlagOverride,
  type CamStockBox,
  type CamTool,
} from '@3da/core';
import { DEFAULT_CAM_SETUP } from './camDefaults';
import {
  extractFlowlineOptions,
  pickDefaultFlowlineGuides,
  type FlowlineSourceMesh,
} from './camFlowlineGeometry';
import {
  generateFlowlineFinishing,
  orientGuidePair,
  resamplePolylineByArcLength,
} from './camFlowline';
import { runCamFinishingComputeJob } from './camEngineJob';
import { generateCamGcode } from './gcodePost';
import { lintCamGcode } from './gcodeLinter';
import { isFlowlineGuidePairInvalid, resolveFlowlineGuideIds } from './CamFlowlineFields';

const BALL_TOOL: CamTool = {
  id: 'tool-ball-3',
  name: '3 mm Ball Nose',
  kind: 'ball',
  toolNumber: 2,
  diameterMm: 3,
  fluteLengthMm: 12,
  flutes: 2,
  stickOutMm: 25,
  spindleRpm: 12000,
  feedMmMin: 600,
  plungeMmMin: 200,
};

const FLAT_TOOL: CamTool = {
  ...BALL_TOOL,
  id: 'tool-flat-2',
  name: '2 mm Flat',
  kind: 'flat',
  toolNumber: 1,
  diameterMm: 2,
};

const STOCK: CamStockBox = {
  min: { x: 0, y: 0, z: 0 },
  max: { x: 20, y: 20, z: 12 },
  wcsOriginMm: { x: 0, y: 0, z: 12 },
};

/** Builds a curved saddle/ramp surface z(x, y) = 8 + 3 * sin(pi * x / 20) + 0.05 * y with two faceGroups. */
function makeCurvedSurfaceMesh() {
  const nx = 10;
  const ny = 10;
  const positions = new Float32Array((nx + 1) * (ny + 1) * 3);
  for (let iy = 0; iy <= ny; iy += 1) {
    const y = (iy / ny) * 20;
    for (let ix = 0; ix <= nx; ix += 1) {
      const x = (ix / nx) * 20;
      const z = 8 + 3 * Math.sin((Math.PI * x) / 20) + 0.05 * y;
      const idx = (iy * (nx + 1) + ix) * 3;
      positions[idx] = x;
      positions[idx + 1] = y;
      positions[idx + 2] = z;
    }
  }
  const indicesList: number[] = [];
  let southTriCount = 0;
  let northTriCount = 0;
  for (let iy = 0; iy < ny; iy += 1) {
    for (let ix = 0; ix < nx; ix += 1) {
      const a = iy * (nx + 1) + ix;
      const b = a + 1;
      const c = a + (nx + 1);
      const d = c + 1;
      indicesList.push(a, b, c, b, d, c);
      if (iy < ny / 2) southTriCount += 2;
      else northTriCount += 2;
    }
  }
  return {
    positions,
    indices: new Uint32Array(indicesList),
    faceGroups: [
      { start: 0, count: southTriCount, faceId: 11, role: 'south-half' },
      { start: southTriCount, count: northTriCount, faceId: 12, role: 'north-half' },
    ],
  };
}

describe('camFlowline', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('defaults camFlowline to ON and honors explicit false and test overrides', () => {
    expect(isFeatureEnabled('camFlowline')).toBe(true);
    setFeatureFlagOverride('camFlowline', false);
    expect(isFeatureEnabled('camFlowline')).toBe(false);
    setFeatureFlagOverride('camFlowline', true);
    expect(isFeatureEnabled('camFlowline')).toBe(true);
  });

  it('defaults Flowline guide selects to opposite boundaries and flags duplicate guide IDs', () => {
    const guides = extractFlowlineOptions([
      {
        handleId: 'body-1',
        positionsMm: new Float32Array([0, 0, 0, 20, 0, 0, 20, 20, 0]),
        indices: new Uint32Array([0, 1, 2]),
        edgePositionsMm: new Float32Array([
          0, 0, 10, 20, 0, 10, 0, 20, 10, 20, 20, 10, 0, 0, 10, 0, 20, 10,
        ]),
        edgeGroups: [
          { start: 0, count: 2, edgeId: 101 },
          { start: 2, count: 2, edgeId: 102 },
          { start: 4, count: 2, edgeId: 103 },
        ],
      },
    ]).guides;
    const [defA, defB] = resolveFlowlineGuideIds({}, guides);
    expect(defA).toBe('body-1:edge:101');
    expect(defB).toBe('body-1:edge:102');
    expect(isFlowlineGuidePairInvalid({}, guides)).toBe(false);
    expect(
      isFlowlineGuidePairInvalid({ flowlineGuideAId: defA, flowlineGuideBId: defA }, guides),
    ).toBe(true);
  });

  it('resamples polylines uniformly by arc length and prevents inverted guide twist', () => {
    const line = [
      { x: 0, y: 0, z: 5 },
      { x: 2, y: 0, z: 5 },
      { x: 10, y: 0, z: 5 },
    ];
    const resampled = resamplePolylineByArcLength(line, 6);
    expect(resampled).toHaveLength(6);
    expect(resampled[0]?.x).toBeCloseTo(0, 5);
    expect(resampled[2]?.x).toBeCloseTo(4, 5);
    expect(resampled[5]?.x).toBeCloseTo(10, 5);

    const a = [
      { x: 0, y: 0, z: 10 },
      { x: 20, y: 0, z: 10 },
    ];
    const reversedB = [
      { x: 20, y: 20, z: 10 },
      { x: 0, y: 20, z: 10 },
    ];
    const [outA, outB] = orientGuidePair(a, reversedB);
    expect(outA[0]?.x).toBe(0);
    expect(outB[0]?.x).toBe(0);
    expect(outB[1]?.x).toBe(20);
  });

  it('extracts face sets, B-Rep edge polylines, and bounding-box fallback guides', () => {
    const withEdges: FlowlineSourceMesh = {
      handleId: 'body-1',
      positionsMm: new Float32Array([0, 0, 0, 10, 0, 0, 10, 10, 0]),
      indices: new Uint32Array([0, 1, 2]),
      faceGroups: [{ start: 0, count: 1, faceId: 4, role: 'top' }],
      edgePositionsMm: new Float32Array([0, 0, 10, 20, 0, 10, 0, 20, 10, 20, 20, 10]),
      edgeGroups: [
        { start: 0, count: 2, edgeId: 101 },
        { start: 2, count: 2, edgeId: 102 },
      ],
    };
    const opts = extractFlowlineOptions([withEdges]);
    expect(opts.faces).toHaveLength(1);
    expect(opts.faces[0]?.label).toContain('Face 4 (top)');
    expect(opts.guides).toHaveLength(2);
    expect(opts.guides[0]?.lengthMm).toBeCloseTo(20, 4);
    const [gA, gB] = pickDefaultFlowlineGuides(opts.guides);
    expect(gA?.edgeId).toBe(101);
    expect(gB?.edgeId).toBe(102);

    const withoutEdges: FlowlineSourceMesh = {
      handleId: 'stl-1',
      positionsMm: new Float32Array([0, 0, 0, 15, 0, 0, 15, 10, 8]),
      indices: new Uint32Array([0, 1, 2]),
    };
    const fallbackOpts = extractFlowlineOptions([withoutEdges]);
    expect(fallbackOpts.guides).toHaveLength(4);
    expect(fallbackOpts.guides[0]?.points[0]?.z).toBeCloseTo(8, 5);
  });

  it('generates surface-following morphed passes with Along/Across, Climb/Conv, and Face filtering', () => {
    const curved = makeCurvedSurfaceMesh();
    const guideA = [
      { x: 0, y: 0, z: 8 },
      { x: 10, y: 0, z: 11 },
      { x: 20, y: 0, z: 8 },
    ];
    const guideB = [
      { x: 0, y: 20, z: 9 },
      { x: 10, y: 20, z: 12 },
      { x: 20, y: 20, z: 9 },
    ];

    const alongClimb = generateFlowlineFinishing({
      meshes: [{ positions: curved.positions, indices: curved.indices }],
      meshesWithFaces: [curved],
      stock: STOCK,
      tool: BALL_TOOL,
      stepoverMm: 4,
      stockToLeaveMm: 0.1,
      safeZMm: 5,
      guideA,
      guideB,
      direction: 'along',
      climb: true,
    });
    expect(alongClimb.passCount).toBe(7);
    const feedSegs = alongClimb.segments.filter((s) => s.kind === 'feed');
    expect(feedSegs.length).toBeGreaterThan(20);
    // Surface rises in the middle (x=10) compared to edges (x=0 or 20)
    const cutPts = feedSegs.flatMap((s) => [s.start, s.end]);
    const midHeights = cutPts.filter((p) => Math.abs(p.x - 10) < 1.5).map((p) => p.z);
    const sideHeights = cutPts.filter((p) => p.x < 1.5 || p.x > 18.5).map((p) => p.z);
    expect(midHeights.length).toBeGreaterThan(0);
    expect(sideHeights.length).toBeGreaterThan(0);
    expect(Math.max(...midHeights)).toBeGreaterThan(Math.min(...sideHeights) + 1.5);

    // Conventional reverses cut direction relative to climb
    const alongConv = generateFlowlineFinishing({
      meshes: [{ positions: curved.positions, indices: curved.indices }],
      meshesWithFaces: [curved],
      stock: STOCK,
      tool: BALL_TOOL,
      stepoverMm: 4,
      stockToLeaveMm: 0.1,
      safeZMm: 5,
      guideA,
      guideB,
      direction: 'along',
      climb: false,
    });
    const firstFeedClimb = alongClimb.segments.find((s) => s.kind === 'feed');
    const firstFeedConv = alongConv.segments.find((s) => s.kind === 'feed');
    expect(firstFeedClimb).toBeDefined();
    expect(firstFeedConv).toBeDefined();
    expect(Math.sign((firstFeedClimb?.end.x ?? 0) - (firstFeedClimb?.start.x ?? 0))).toBe(
      -Math.sign((firstFeedConv?.end.x ?? 0) - (firstFeedConv?.start.x ?? 0)),
    );

    // Across direction marches along Y (between guides) instead of X
    const acrossRes = generateFlowlineFinishing({
      meshes: [{ positions: curved.positions, indices: curved.indices }],
      meshesWithFaces: [curved],
      stock: STOCK,
      tool: FLAT_TOOL,
      stepoverMm: 5,
      stockToLeaveMm: 0,
      safeZMm: 5,
      guideA,
      guideB,
      direction: 'across',
      climb: true,
    });
    const acrossFirstFeed = acrossRes.segments.find((s) => s.kind === 'feed');
    expect(
      Math.abs((acrossFirstFeed?.end.y ?? 0) - (acrossFirstFeed?.start.y ?? 0)),
    ).toBeGreaterThan(Math.abs((acrossFirstFeed?.end.x ?? 0) - (acrossFirstFeed?.start.x ?? 0)));

    // Face-set filtering works cleanly in BVH drop-cutter
    const filteredFaceOnly = generateFlowlineFinishing({
      meshes: [{ positions: curved.positions, indices: curved.indices }],
      meshesWithFaces: [curved],
      stock: STOCK,
      tool: BALL_TOOL,
      stepoverMm: 5,
      stockToLeaveMm: 0,
      safeZMm: 5,
      guideA,
      guideB,
      faceIds: [11],
      direction: 'along',
      climb: true,
    });
    expect(filteredFaceOnly.segments.length).toBeGreaterThan(10);
  });

  it('dispatches through runCamFinishingComputeJob and emits valid Carvera Air G-code', async () => {
    const curved = makeCurvedSurfaceMesh();
    const res = await runCamFinishingComputeJob(
      {
        kind: 'flowline-finishing',
        meshes: [{ positions: curved.positions, indices: curved.indices }],
        meshesWithFaces: [curved],
        stock: STOCK,
        tool: BALL_TOOL,
        stepoverMm: 5,
        stepdownMm: 1,
        stockToLeaveMm: 0.05,
        angleDeg: 0,
        safeZMm: 5,
        flowlineFaceIds: [11, 12],
        flowlineDirection: 'along',
        climb: true,
      },
      {
        id: 1,
        jobKind: 'cam:finishing',
        isCancelled: () => false,
        onProgress: () => undefined,
      },
    );
    expect(res.passCount).toBeGreaterThanOrEqual(4);
    const nc = generateCamGcode({
      setup: { ...DEFAULT_CAM_SETUP, machine: 'carvera-air' },
      tool: BALL_TOOL,
      operation: {
        id: 'op-flowline-1',
        name: '3D Flowline Finishing',
        suppressed: false,
        kind: 'flowline-finishing',
        toolId: BALL_TOOL.id,
        targetBodyIds: ['body-1'],
        stepoverMm: 5,
        stepdownMm: 1,
        stockToLeaveMm: 0.05,
        climb: true,
        rampLeadIn: false,
        flowlineFaceIds: [11, 12],
        flowlineDirection: 'along',
      },
      stock: STOCK,
      segments: res.segments,
    });
    expect(nc).toContain('(3DAnywhere CAM - 3D Flowline Finishing)');
    expect(nc).toContain('G54');
    expect(nc).toContain('M3 S12000');
    expect(nc).toMatch(/G1 X[-0-9.]+ Y[-0-9.]+ Z[-0-9.]+/);
    const lint = lintCamGcode(nc, { dialect: 'carvera-air' });
    expect(lint.ok).toBe(true);
    expect(lint.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  });
});
