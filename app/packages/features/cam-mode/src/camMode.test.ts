import { describe, expect, it } from 'vitest';
import type { CamTool } from '@3da/core';
import {
  CAM_FINISHING_JOB_KIND,
  DEFAULT_CAM_SETUP,
  DEFAULT_CAM_TOOLS,
  DEFAULT_FINISHING_OP,
  buildDropTriangles,
  computeBodiesBoundsMm,
  computeStockBox,
  dropCutterZAt,
  generateCamGcode,
  generateParallelFinishing,
  generateWaterlineFinishing,
  runCamFinishingComputeJob,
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
});
