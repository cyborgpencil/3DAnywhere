import { describe, expect, it } from 'vitest';
import type { CamStockBox, CamTool } from '@3da/core';
import {
  DEFAULT_CAM_TOOLS,
  generateParallelFinishing,
  generatePocketRoughing,
  simulateStockRemoval,
  type StockSimulationInput,
} from './index';
import { isVerticalUpwardRetract } from './stockSimGuards';

function makeReliefBlock(dx: number, dy: number, dz: number) {
  const hx = dx / 2;
  const hy = dy / 2;
  return {
    positions: new Float32Array([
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
    ]),
    indices: new Uint32Array([
      0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3,
      0, 4, 3, 4, 7,
    ]),
  };
}

describe('CAM simulation clean relief guards', () => {
  const stock: CamStockBox = {
    min: { x: -10, y: -10, z: 0 },
    max: { x: 10, y: 10, z: 12 },
    wcsOriginMm: { x: 0, y: 0, z: 12 },
  };
  const roughTool = DEFAULT_CAM_TOOLS.find((t) => t.id === 'tool-flat-3175') as CamTool;
  const vbit = DEFAULT_CAM_TOOLS.find((t) => t.id === 'tool-vbit-30-02') as CamTool;

  it('ignores straight upward retracts while flagging horizontal rapids', () => {
    const retract = {
      start: { x: 0, y: 0, z: 7 },
      end: { x: 0, y: 0, z: 12 },
      kind: 'rapid' as const,
    };
    const horiz = {
      start: { x: -4, y: 0, z: 6 },
      end: { x: 4, y: 0, z: 6 },
      kind: 'rapid' as const,
    };
    expect(isVerticalUpwardRetract(retract)).toBe(true);
    expect(isVerticalUpwardRetract(horiz)).toBe(false);

    const mesh = makeReliefBlock(14, 14, 6);
    const retractRes = simulateStockRemoval({
      stock,
      meshes: [mesh],
      tool: vbit,
      gridSize: 20,
      progress01: 1,
      segments: [
        { start: { x: 0, y: 0, z: 12 }, end: { x: 0, y: 0, z: 7 }, kind: 'plunge' },
        retract,
      ],
    });
    expect(retractRes.rapidCollisions).toBe(0);

    const horizRes = simulateStockRemoval({
      stock,
      meshes: [mesh],
      tool: vbit,
      gridSize: 20,
      progress01: 1,
      segments: [horiz],
    });
    expect(horizRes.rapidCollisions).toBeGreaterThan(0);
  });

  it('reports zero gouges and rapids for steep relief roughing and finishing', () => {
    const mesh = makeReliefBlock(12, 12, 8);
    const rough = generatePocketRoughing({
      meshes: [mesh],
      stock,
      tool: roughTool,
      stepoverMm: 2,
      stepdownMm: 2,
      stockToLeaveMm: 0.5,
      climb: true,
      rampLeadIn: true,
      safeZMm: 5,
    });
    const finish = generateParallelFinishing({
      kind: 'parallel-finishing',
      meshes: [mesh],
      stock,
      tool: vbit,
      stepoverMm: 1,
      stepdownMm: 1,
      stockToLeaveMm: 0,
      angleDeg: 0,
      safeZMm: 5,
    });
    const roughSim = simulateStockRemoval({
      stock,
      meshes: [mesh],
      tool: roughTool,
      gridSize: 24,
      progress01: 1,
      segments: rough.segments,
    });
    const finishSim = simulateStockRemoval({
      stock,
      meshes: [mesh],
      tool: vbit,
      gridSize: 24,
      progress01: 1,
      segments: finish.segments,
    });
    expect(roughSim.gouges).toBe(0);
    expect(roughSim.rapidCollisions).toBe(0);
    expect(finishSim.gouges).toBe(0);
    expect(finishSim.rapidCollisions).toBe(0);
  });

  it('still reports real gouges cutting below the relief surface', () => {
    const input: StockSimulationInput = {
      stock,
      meshes: [makeReliefBlock(12, 12, 8)],
      tool: vbit,
      gridSize: 24,
      progress01: 1,
      segments: [{ start: { x: -2, y: 0, z: 2 }, end: { x: 2, y: 0, z: 2 }, kind: 'feed' }],
    };
    expect(simulateStockRemoval(input).gouges).toBeGreaterThan(0);
  });

  it('tracks activeToolId and activeToolTipMm across M6 tool changes in multi-op gcodeText', () => {
    const multiGcode = [
      'G21 G90 G17',
      'T11 M6',
      'G0 Z5.000',
      'G1 X0.000 Y0.000 Z-1.000 F400',
      'T12 M6',
      'G1 X4.000 Y2.000 Z-2.000 F300',
    ].join('\n');
    const mid = simulateStockRemoval({
      stock,
      meshes: [makeReliefBlock(12, 12, 8)],
      tool: roughTool,
      tools: [roughTool, vbit],
      gridSize: 24,
      progress01: 0.4,
      segments: [],
      gcodeText: multiGcode,
    });
    const end = simulateStockRemoval({
      stock,
      meshes: [makeReliefBlock(12, 12, 8)],
      tool: roughTool,
      tools: [roughTool, vbit],
      gridSize: 24,
      progress01: 1,
      segments: [],
      gcodeText: multiGcode,
    });
    expect(mid.activeToolId).toBe(roughTool.id);
    expect(end.activeToolId).toBe(vbit.id);
    expect(end.activeToolTipMm?.x).toBeCloseTo(4, 3);
    expect(end.activeToolTipMm?.y).toBeCloseTo(2, 3);
  });
});
