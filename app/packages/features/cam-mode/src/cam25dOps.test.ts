import { describe, expect, it } from 'vitest';
import { createDocument, type CamStockBox, type SketchNode } from '@3da/core';
import { DEFAULT_CAM_TOOLS } from './camDefaults';
import { CAM_25D_JOB_KIND, runCam25dComputeJob } from './camEngineJob';
import { extractMeshSilhouetteLoops2d, extractSketchLoops2d } from './cam25dLoops';
import { generateContour25d, generateFacing25d, type Cam25dInput } from './cam25dOps';
import {
  generateCam25dToolpath,
  generateEngrave25d,
  generatePcbIsolation25d,
  generatePocket25d,
  generateVCarve25d,
} from './index';

const STOCK: CamStockBox = {
  min: { x: -20, y: -20, z: 0 },
  max: { x: 20, y: 20, z: 6 },
  wcsOriginMm: { x: 0, y: 0, z: 6 },
};

const SQUARE_GROUP = {
  outer: [
    { x: -12, y: -12 },
    { x: 12, y: -12 },
    { x: 12, y: 12 },
    { x: -12, y: 12 },
  ],
  islands: [
    [
      { x: -4, y: -4 },
      { x: 4, y: -4 },
      { x: 4, y: 4 },
      { x: -4, y: 4 },
    ],
  ],
};

const DEFAULT_TEST_TOOL = DEFAULT_CAM_TOOLS[0] ?? {
  id: 'tool-flat-6',
  name: 'Flat 6',
  kind: 'flat' as const,
  toolNumber: 1,
  diameterMm: 6,
  fluteLengthMm: 18,
  flutes: 2,
  spindleRpm: 12000,
  feedMmMin: 600,
  plungeMmMin: 200,
};

function makeBaseInput(overrides: Partial<Cam25dInput>): Cam25dInput {
  return {
    kind: 'contour-2d',
    loops: { regions: [SQUARE_GROUP], openChains: [] },
    stock: STOCK,
    tool: DEFAULT_TEST_TOOL,
    cutDepthMm: 3,
    stepdownMm: 1.5,
    stepoverMm: 2,
    ...overrides,
  };
}

describe('2.5D CAM toolpaths', () => {
  it('generates zigzag Facing passes across stock XY and stepdowns', () => {
    const res = generateFacing25d(makeBaseInput({ kind: 'facing', cutDepthMm: 2, stepdownMm: 1 }));
    expect(res.passCount).toBe(2);
    expect(res.segments.length).toBeGreaterThan(6);
    const feedZs = res.segments.filter((s) => s.kind === 'feed').map((s) => s.end.z);
    expect(Math.min(...feedZs)).toBeCloseTo(4, 2);
  });

  it('orders island contours before outer loops and lifts Z for holding tabs on last pass', () => {
    const res = generateContour25d(
      makeBaseInput({
        side: 'outside',
        tabsEnabled: true,
        tabCount: 4,
        tabHeightMm: 1.2,
        leadInArcMm: 1.5,
        rampAngleDeg: 5,
      }),
    );
    expect(res.segments.length).toBeGreaterThan(10);
    const firstPlunge = res.segments.find((s) => s.kind === 'plunge');
    expect(firstPlunge).toBeDefined();
    if (firstPlunge) expect(Math.abs(firstPlunge.start.x)).toBeLessThan(6);
    const feedZs = res.segments.filter((s) => s.kind === 'feed').map((s) => s.end.z);
    expect(feedZs.some((z) => z > 3.1 && z < 4.5)).toBe(true);
    expect(Math.min(...feedZs)).toBeCloseTo(3, 2);
  });

  it('supports pocket offset-in, offset-out, and raster clearing around islands', () => {
    const offsetIn = generatePocket25d(
      makeBaseInput({ kind: 'pocket-2d', pocketStrategy: 'offset-in' }),
    );
    const offsetOut = generatePocket25d(
      makeBaseInput({ kind: 'pocket-2d', pocketStrategy: 'offset-out' }),
    );
    const raster = generatePocket25d(
      makeBaseInput({ kind: 'pocket-2d', pocketStrategy: 'raster' }),
    );
    expect(offsetIn.segments.length).toBeGreaterThan(4);
    expect(offsetOut.segments.length).toBeGreaterThan(4);
    expect(raster.segments.length).toBeGreaterThan(4);
    for (const seg of offsetIn.segments.filter((s) => s.kind === 'feed')) {
      const insideIsland = Math.abs(seg.end.x) < 1 && Math.abs(seg.end.y) < 1;
      expect(insideIsland).toBe(false);
    }
  });

  it('generates Engrave passes along open chains and V-Carve scaled by tipAngleDeg', () => {
    const engrave = generateEngrave25d(
      makeBaseInput({
        kind: 'engrave',
        loops: {
          regions: [],
          openChains: [
            [
              { x: 0, y: 0 },
              { x: 15, y: 0 },
              { x: 15, y: 10 },
            ],
          ],
        },
        cutDepthMm: 0.6,
        stepdownMm: 0.6,
      }),
    );
    expect(engrave.cutLengthMm).toBeCloseTo(30.6, 1);

    const vBase = DEFAULT_CAM_TOOLS[3] ?? DEFAULT_TEST_TOOL;
    const vTool90 = { ...vBase, tipAngleDeg: 90 };
    const vTool45 = { ...vBase, tipAngleDeg: 45 };
    const v90 = generateVCarve25d(makeBaseInput({ kind: 'v-carve', tool: vTool90 }));
    const v45 = generateVCarve25d(makeBaseInput({ kind: 'v-carve', tool: vTool45 }));
    expect(v90.passCount).toBeGreaterThan(0);
    expect(v45.passCount).toBeGreaterThanOrEqual(v90.passCount);
  });

  it('extracts sketch closed regions + open chains and mesh silhouette fallback', () => {
    const base = createDocument({ name: 'CamTest' });
    const sketch: SketchNode = {
      id: 'sk-1',
      kind: 'sketch',
      name: 'Sketch 1',
      parentId: base.activeComponentId,
      visible: true,
      locked: false,
      planeId: 'plane-xy',
      constraints: {},
      dimensions: {},
      entities: {
        p1: { id: 'p1', kind: 'point', xMm: 0, yMm: 0, construction: false },
        p2: { id: 'p2', kind: 'point', xMm: 20, yMm: 0, construction: false },
        p3: { id: 'p3', kind: 'point', xMm: 20, yMm: 10, construction: false },
        p4: { id: 'p4', kind: 'point', xMm: 0, yMm: 10, construction: false },
        l1: { id: 'l1', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
        l2: { id: 'l2', kind: 'line', startPointId: 'p2', endPointId: 'p3', construction: false },
        l3: { id: 'l3', kind: 'line', startPointId: 'p3', endPointId: 'p4', construction: false },
        l4: { id: 'l4', kind: 'line', startPointId: 'p4', endPointId: 'p1', construction: false },
        p5: { id: 'p5', kind: 'point', xMm: 2, yMm: 5, construction: false },
        p6: { id: 'p6', kind: 'point', xMm: 10, yMm: 5, construction: false },
        l5: { id: 'l5', kind: 'line', startPointId: 'p5', endPointId: 'p6', construction: false },
      },
    };
    const doc = {
      ...base,
      nodes: { ...base.nodes, [sketch.id]: sketch },
    };
    const skLoops = extractSketchLoops2d(doc);
    expect(skLoops.regions).toHaveLength(1);
    expect(skLoops.openChains).toHaveLength(1);

    const meshLoops = extractMeshSilhouetteLoops2d([
      {
        positions: new Float32Array([0, 0, 0, 30, 0, 0, 30, 15, 0]),
        indices: new Uint32Array([0, 1, 2]),
      },
    ]);
    expect(meshLoops.regions).toHaveLength(1);
    expect(meshLoops.regions[0]?.outer).toHaveLength(4);
  });

  it('dispatches CAM_25D_JOB_KIND with progress and cancellation check', async () => {
    expect(CAM_25D_JOB_KIND).toBe('cam:25d');
    const updates: number[] = [];
    const ok = await runCam25dComputeJob(makeBaseInput({ kind: 'facing' }), {
      id: 1,
      jobKind: CAM_25D_JOB_KIND,
      isCancelled: () => false,
      onProgress: (done) => updates.push(done),
    });
    expect(ok.segments.length).toBeGreaterThan(0);
    expect(updates.length).toBeGreaterThan(0);

    await expect(
      runCam25dComputeJob(makeBaseInput({ kind: 'contour-2d' }), {
        id: 2,
        jobKind: CAM_25D_JOB_KIND,
        isCancelled: () => true,
        onProgress: () => {},
      }),
    ).rejects.toThrow('Cancelled');

    const direct = generateCam25dToolpath(makeBaseInput({ kind: 'custom-gcode' }));
    expect(direct.passCount).toBe(1);
  });

  it('subdivides 4-vertex rectangles for arc-length tabs across every pass below tabZ', () => {
    const res = generateContour25d(
      makeBaseInput({
        side: 'outside',
        cutDepthMm: 4,
        stepdownMm: 1.5,
        tabsEnabled: true,
        tabCount: 4,
        tabWidthMm: 4,
        tabHeightMm: 2,
        leadInArcMm: 0,
        rampAngleDeg: 0,
        loops: {
          regions: [{ outer: SQUARE_GROUP.outer, islands: [] }],
          openChains: [],
        },
      }),
    );
    // tabZ = 4.0; passes at z=4.5 (no tabs), z=3.0 (4 tabs), z=2.0 (4 tabs) -> 8 lifted tab spans.
    const tabFeedSegs = res.segments.filter(
      (s) =>
        s.kind === 'feed' &&
        Math.abs(s.start.z - 4) < 1e-2 &&
        Math.abs(s.end.z - 4) < 1e-2 &&
        Math.hypot(s.end.x - s.start.x, s.end.y - s.start.y) > 0.5,
    );
    expect(tabFeedSegs).toHaveLength(8);
    expect(
      Math.min(...res.segments.filter((s) => s.kind === 'feed').map((s) => s.end.z)),
    ).toBeCloseTo(2, 2);
  });

  it('engraves inner island loops as well as outer loops and open chains', () => {
    const res = generateEngrave25d(
      makeBaseInput({
        kind: 'engrave',
        cutDepthMm: 0.4,
        stepdownMm: 0.4,
      }),
    );
    const hitsIsland = res.segments.some(
      (s) =>
        s.kind === 'feed' &&
        Math.abs(Math.abs(s.end.x) - 4) < 0.1 &&
        Math.abs(Math.abs(s.end.y) - 4) < 0.1,
    );
    expect(hitsIsland).toBe(true);
  });

  it('merges PCB open traces and closed pads into multi-pass V-bit isolation loops', () => {
    const vbit30 = DEFAULT_CAM_TOOLS.find((t) => t.id === 'tool-vbit-30-02') ?? DEFAULT_TEST_TOOL;
    const res = generatePcbIsolation25d(
      makeBaseInput({
        kind: 'pcb-isolation',
        tool: vbit30,
        cutDepthMm: 0.1,
        stepdownMm: 0.1,
        stepoverMm: 0.18,
        pcbTraceWidthMm: 0.8,
        pcbIsolationPasses: 2,
        loops: {
          regions: [
            {
              outer: [
                { x: -10, y: -5 },
                { x: -6, y: -5 },
                { x: -6, y: 5 },
                { x: -10, y: 5 },
              ],
              islands: [],
            },
          ],
          openChains: [
            [
              { x: -8, y: 0 },
              { x: 10, y: 0 },
            ],
          ],
        },
      }),
    );
    expect(res.passCount).toBe(2);
    expect(res.segments.length).toBeGreaterThan(10);
    const minZ = Math.min(...res.segments.filter((s) => s.kind === 'feed').map((s) => s.end.z));
    expect(minZ).toBeCloseTo(STOCK.max.z - 0.1, 2);
  });
});
