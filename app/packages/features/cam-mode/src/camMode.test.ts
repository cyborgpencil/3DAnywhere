import { describe, expect, it } from 'vitest';
import { createDocument, type CamTool, type ComponentNode } from '@3da/core';
import {
  CAM_FINISHING_JOB_KIND,
  DEFAULT_CAM_SETUP,
  DEFAULT_CAM_TOOLS,
  DEFAULT_FINISHING_OP,
  buildDropTriangles,
  computeBodiesBoundsMm,
  computeStockBox,
  detectPartHoles,
  dropCutterZAt,
  generateCamGcode,
  generateContour3d,
  generateDrillingToolpath,
  generateParallelFinishing,
  generatePocketRoughing,
  generateWaterlineFinishing,
  runCamFinishingComputeJob,
  simulateStockRemoval,
} from './index';

function makeBoxMesh(dx: number, dy: number, dz: number) {
  const hx = dx / 2;
  const hy = dy / 2;
  // Top face triangles + sloped side triangles for waterline testing.
  const positions = new Float32Array([
    -hx,
    -hy,
    0,
    hx,
    -hy,
    0,
    hx,
    hy,
    0,
    -hx,
    hy,
    0,
    -hx,
    -hy,
    dz,
    hx,
    -hy,
    dz,
    hx,
    hy,
    dz,
    -hx,
    hy,
    dz,
  ]);
  const indices = new Uint32Array([
    4,
    5,
    6,
    4,
    6,
    7, // top z = dz
    0,
    1,
    5,
    0,
    5,
    4, // front
    1,
    2,
    6,
    1,
    6,
    5, // right
    2,
    3,
    7,
    2,
    7,
    6, // back
    3,
    0,
    4,
    3,
    4,
    7, // left
  ]);
  return { positions, indices };
}

function makeRampMesh() {
  // Ramp rising from z=0 at x=0 to z=10 at x=10 across y in [-5, 5].
  const positions = new Float32Array([0, -5, 0, 10, -5, 10, 10, 5, 10, 0, 5, 0]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
  return { positions, indices };
}

describe('cam-mode drop-cutter, slicing, post, and compute job', () => {
  it('computes accurate drop-cutter heights for flat, ball, and V-bit cutters on a ramp', () => {
    const tris = buildDropTriangles([makeRampMesh()]);
    const flat = DEFAULT_CAM_TOOLS[0] as CamTool;
    const ball = DEFAULT_CAM_TOOLS[1] as CamTool;
    const vbit = DEFAULT_CAM_TOOLS[2] as CamTool;

    const zFlat = dropCutterZAt(5, 0, flat, tris, 0, 0);
    const zBall = dropCutterZAt(5, 0, ball, tris, 0, 0);
    const zVbit = dropCutterZAt(5, 0, vbit, tris, 0, 0);

    // Flat end mill touches high side of disk (x=8, z=8); ball/V-bit touch near center z~5.
    expect(zFlat).toBeGreaterThan(7);
    expect(zBall).toBeGreaterThan(4.5);
    expect(zBall).toBeLessThan(6.5);
    expect(zVbit).toBeGreaterThan(4.8);
    expect(zVbit).toBeLessThan(6.2);
  });

  it('generates parallel finishing, waterline slices, and Carvera Air .nc G-code', () => {
    const mesh = makeBoxMesh(20, 20, 10);
    const bounds = computeBodiesBoundsMm([mesh]);
    const stock = computeStockBox(bounds, DEFAULT_CAM_SETUP);
    const tool = DEFAULT_CAM_TOOLS[1] as CamTool;

    const parallel = generateParallelFinishing({
      kind: 'parallel-finishing',
      meshes: [mesh],
      stock,
      tool,
      stepoverMm: 4,
      stepdownMm: 2,
      stockToLeaveMm: 0,
      angleDeg: 0,
      safeZMm: DEFAULT_CAM_SETUP.safeZMm,
    });
    expect(parallel.segments.length).toBeGreaterThan(10);
    expect(parallel.cutLengthMm).toBeGreaterThan(50);

    const waterline = generateWaterlineFinishing({
      kind: 'waterline-finishing',
      meshes: [mesh],
      stock,
      tool,
      stepoverMm: 4,
      stepdownMm: 2.5,
      stockToLeaveMm: 0,
      angleDeg: 0,
      safeZMm: DEFAULT_CAM_SETUP.safeZMm,
    });
    expect(waterline.segments.length).toBeGreaterThan(5);

    const nc = generateCamGcode({
      setup: DEFAULT_CAM_SETUP,
      tool,
      operation: DEFAULT_FINISHING_OP,
      stock,
      segments: parallel.segments.slice(0, 12),
    });
    expect(nc).toContain('G21');
    expect(nc).toContain('G90');
    expect(nc).toContain('G54');
    expect(nc).toContain('T2 M6');
    expect(nc).toContain('M3 S12000');
    expect(nc).toContain('G1 ');
    expect(nc).toContain('M5');
    expect(nc).toContain('M30');
  });

  it('uses no-heading styled buttons in CAM panels', async () => {
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { CamRoughingPanel } = await import('./CamRoughingPanel');
    const html = renderToStaticMarkup(
      createElement(CamRoughingPanel, {
        draft: {
          kind: 'pocket-roughing',
          toolId: 'tool-flat-6',
          stepoverMm: 2.4,
          stepdownMm: 1.5,
          stockToLeaveMm: 0.3,
          climb: true,
          rampLeadIn: true,
        },
        tools: DEFAULT_CAM_TOOLS,
        busy: false,
        result: null,
        ncText: null,
        onChange: () => undefined,
        onGenerate: () => undefined,
        onExportNc: () => undefined,
        onClose: () => undefined,
      }),
    );
    expect(html).not.toContain('<h2');
    expect(html).toContain('dlg-btns');
    expect(html).toContain('dlg-btn--no');
    expect(html).toContain('cam-btn--sec');
    expect(html).toContain('dlg-btn--ok');
  });

  it('runs cam:finishing compute job with progress and honors cancellation', async () => {
    const mesh = makeBoxMesh(12, 12, 6);
    const stock = computeStockBox(computeBodiesBoundsMm([mesh]), DEFAULT_CAM_SETUP);
    let progressCalls = 0;
    expect(CAM_FINISHING_JOB_KIND).toBe('cam:finishing');
    const result = await runCamFinishingComputeJob(
      {
        kind: 'parallel-finishing',
        meshes: [mesh],
        stock,
        tool: DEFAULT_CAM_TOOLS[1] as CamTool,
        stepoverMm: 3,
        stepdownMm: 2,
        stockToLeaveMm: 0,
        angleDeg: 0,
        safeZMm: 5,
      },
      {
        id: 1,
        jobKind: CAM_FINISHING_JOB_KIND,
        isCancelled: () => false,
        onProgress: () => {
          progressCalls += 1;
        },
      },
    );
    expect(progressCalls).toBeGreaterThan(0);
    expect(result.segments.length).toBeGreaterThan(4);

    await expect(
      runCamFinishingComputeJob(
        {
          kind: 'parallel-finishing',
          meshes: [mesh],
          stock,
          tool: DEFAULT_CAM_TOOLS[1] as CamTool,
          stepoverMm: 3,
          stepdownMm: 2,
          stockToLeaveMm: 0,
          angleDeg: 0,
          safeZMm: 5,
        },
        {
          id: 2,
          jobKind: CAM_FINISHING_JOB_KIND,
          isCancelled: () => true,
          onProgress: () => undefined,
        },
      ),
    ).rejects.toThrow('Cancelled');
  });

  it('generates 3D pocket roughing, 3D contour, G81/G83 HoleFeature drilling, and multi-WCS posts', () => {
    const mesh = makeBoxMesh(14, 14, 6);
    const stock = computeStockBox(computeBodiesBoundsMm([mesh]), {
      ...DEFAULT_CAM_SETUP,
      marginXyMm: 4,
      marginZTopMm: 2,
      wcsCode: 'G55',
      machine: 'linuxcnc',
    });
    const flat = DEFAULT_CAM_TOOLS[0] as CamTool;
    const rough = generatePocketRoughing({
      meshes: [mesh],
      stock,
      tool: flat,
      stepoverMm: 3,
      stepdownMm: 2,
      stockToLeaveMm: 0.3,
      climb: true,
      rampLeadIn: true,
      safeZMm: 5,
    });
    expect(rough.passCount).toBeGreaterThanOrEqual(2);
    expect(rough.segments.length).toBeGreaterThan(6);

    const contour = generateContour3d({
      meshes: [mesh],
      stock,
      tool: flat,
      stepoverMm: 3,
      stepdownMm: 3,
      stockToLeaveMm: 0.2,
      climb: true,
      rampLeadIn: false,
      safeZMm: 5,
    });
    expect(contour.segments.length).toBeGreaterThan(6);

    const doc = createDocument({ name: 'DrillDoc' });
    const cmp = doc.nodes[doc.activeComponentId] as ComponentNode;
    const withHoles = {
      ...doc,
      nodes: {
        ...doc.nodes,
        [cmp.id]: {
          ...cmp,
          features: [
            {
              id: 'hole-feat-1',
              kind: 'hole' as const,
              name: 'Hole 1',
              suppressed: false,
              face: { kind: 'face' as const, featureId: 'ex-1', role: 'cap:end' as const },
              pointsMm: [
                { x: 4, y: 4 },
                { x: -4, y: -4 },
              ],
              holeType: 'simple' as const,
              diameterMm: 3,
              depth: 6,
            },
          ],
        },
      },
    };
    const holes = detectPartHoles(withHoles, 8);
    expect(holes).toHaveLength(2);
    const drillTool = DEFAULT_CAM_TOOLS[3] as CamTool;
    const drilled = generateDrillingToolpath({
      stock,
      tool: drillTool,
      holes,
      peckDepthMm: 2.5,
      safeZMm: 5,
    });
    expect(drilled.cycles).toHaveLength(2);
    const nc = generateCamGcode({
      setup: { ...DEFAULT_CAM_SETUP, machine: 'linuxcnc', wcsCode: 'G55' },
      tool: drillTool,
      operation: { ...DEFAULT_FINISHING_OP, kind: 'drilling' },
      stock,
      segments: drilled.segments,
      drillCycles: drilled.cycles,
    });
    expect(nc).toContain('G64 P0.05');
    expect(nc).toContain('G55');
    expect(nc).toContain('G98 G83');
    expect(nc).toContain('G80');
  });

  it('simulates 3D heightfield stock removal and flags rapid collisions and gouges', () => {
    const mesh = makeBoxMesh(20, 20, 8);
    const stock = computeStockBox(computeBodiesBoundsMm([mesh]), {
      ...DEFAULT_CAM_SETUP,
      marginZTopMm: 4,
    });
    const flat = DEFAULT_CAM_TOOLS[0] as CamTool;
    const simOk = simulateStockRemoval({
      stock,
      meshes: [mesh],
      tool: flat,
      segments: [
        { start: { x: 0, y: 0, z: 16 }, end: { x: 0, y: 0, z: 10 }, kind: 'plunge' },
        { start: { x: 0, y: 0, z: 10 }, end: { x: 8, y: 0, z: 10 }, kind: 'feed' },
      ],
      progress01: 1,
      gridSize: 24,
    });
    expect(simOk.removedPct).toBeGreaterThan(1);
    expect(simOk.rapidCollisions).toBe(0);
    expect(simOk.gouges).toBe(0);
    expect(simOk.stockMesh.positions.length).toBe(24 * 24 * 3);
    expect(simOk.stockMesh.indices.length).toBe(23 * 23 * 6);

    const simBad = simulateStockRemoval({
      stock,
      meshes: [mesh],
      tool: flat,
      segments: [
        { start: { x: 0, y: 0, z: 2 }, end: { x: 5, y: 0, z: 2 }, kind: 'rapid' },
        { start: { x: 0, y: 0, z: 2 }, end: { x: 4, y: 0, z: 2 }, kind: 'feed' },
      ],
      progress01: 1,
      gridSize: 24,
    });
    expect(simBad.rapidCollisions).toBeGreaterThan(0);
    expect(simBad.gouges).toBeGreaterThan(0);
  });
});
