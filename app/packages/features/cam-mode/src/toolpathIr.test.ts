import { describe, expect, it } from 'vitest';
import type { CamTool } from '@3da/core';
import { DEFAULT_CAM_SETUP, DEFAULT_CAM_TOOLS, computeStockBox } from './camDefaults';
import {
  CAM_IR_MOVE,
  CamToolpathIrBuilder,
  appendLinkedTransition,
  classifyLinkMove,
  collectIrTransferables,
  createDefaultTsCamEngine,
  segmentsToToolpathIr,
  toolpathIrToSegments,
  validateRapidClearance,
  type CamLinkConfig,
} from './index';

describe('cam-engine-ir: typed-array Toolpath IR, CamComputeEngine, and linking', () => {
  it('packs moves and linearizes CW/CCW arcs with zero-copy transferables', () => {
    const builder = new CamToolpathIrBuilder({
      toolId: 'tool-flat-6',
      operationId: 'op-ir-1',
      setupId: 'setup-1',
      passCount: 2,
      startXyz: { x: 0, y: 0, z: 10 },
    });
    builder.appendRapid({ x: 10, y: 0, z: 10 });
    builder.appendPlunge({ x: 10, y: 0, z: -2 }, 300);
    // 90-deg CCW arc from (10,0) to (0,10) centered at (0,0) -> I=-10, J=0.
    builder.appendArc({ x: 0, y: 10, z: -2 }, -10, 0, false, 800);
    // 90-deg CW arc back from (0,10) to (10,0) centered at (0,0) -> I=0, J=-10.
    builder.appendArc({ x: 10, y: 0, z: -2 }, 0, -10, true, 800);
    builder.appendDwell(0.5);

    const ir = builder.build();
    expect(ir.moveCount).toBe(5);
    expect(ir.moveKinds[2]).toBe(CAM_IR_MOVE.ARC_CCW);
    expect(ir.moveKinds[3]).toBe(CAM_IR_MOVE.ARC_CW);
    expect(ir.moveKinds[4]).toBe(CAM_IR_MOVE.DWELL);
    expect(ir.cutLengthMm).toBeCloseTo(12 + Math.PI * 10, 1);
    expect(ir.estimatedSec).toBeGreaterThan(2);

    const transferables = collectIrTransferables(ir);
    expect(transferables).toHaveLength(5);

    const segments = toolpathIrToSegments(ir, 0.05);
    expect(segments.length).toBeGreaterThan(12);
    expect(segments[0]?.kind).toBe('rapid');
    expect(segments[1]?.kind).toBe('plunge');
    expect(segments[2]?.kind).toBe('feed');
    // Arc midpoint check around 45 deg for CCW arc (~7.071, 7.071)
    const ccwPoints = segments.slice(2, 10);
    expect(ccwPoints.some((s) => s.end.x > 6 && s.end.y > 6)).toBe(true);
  });

  it('round-trips segments through CamComputeEngine contract', () => {
    const engine = createDefaultTsCamEngine();
    expect(engine.engineId).toBe('ts-pure');
    const mesh = {
      positions: new Float32Array([0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0]),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    };
    const stock = computeStockBox(
      { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 10, z: 5 } },
      DEFAULT_CAM_SETUP,
    );
    const tool = DEFAULT_CAM_TOOLS[1] as CamTool;
    const res = engine.computeFinishing({
      kind: 'parallel-finishing',
      meshes: [mesh],
      stock,
      tool,
      stepoverMm: 4,
      stepdownMm: 2,
      stockToLeaveMm: 0,
      angleDeg: 0,
      safeZMm: 5,
    });
    const ir = engine.toToolpathIr(res, {
      toolId: tool.id,
      operationId: 'op-1',
      feedMmMin: tool.feedMmMin,
      plungeMmMin: tool.plungeMmMin,
    });
    expect(ir.moveCount).toBeGreaterThan(0);
    const repacked = segmentsToToolpathIr(toolpathIrToSegments(ir), {
      toolId: tool.id,
      operationId: 'op-1',
      passCount: 1,
      feedMmMin: tool.feedMmMin,
      plungeMmMin: tool.plungeMmMin,
    });
    expect(repacked.moveCount).toBe(ir.moveCount);
  });

  it('selects stay-down vs retract-tier vs clearance linking and validates lateral rapid safety', () => {
    const config: CamLinkConfig = {
      clearanceZMm: 15,
      retractZMm: 10,
      feedZMm: 2,
      stayDownThresholdMm: 5,
      safeRapidOverPartZMm: 8,
    };

    expect(classifyLinkMove({ x: 0, y: 0, z: -2 }, { x: 4, y: 0, z: -2 }, config)).toBe(
      'stay-down',
    );
    expect(classifyLinkMove({ x: 0, y: 0, z: -2 }, { x: 10, y: 0, z: -2 }, config)).toBe('retract');
    expect(classifyLinkMove({ x: 0, y: 0, z: -2 }, { x: 40, y: 0, z: -2 }, config)).toBe(
      'clearance',
    );

    const builder = new CamToolpathIrBuilder({
      toolId: 'tool-flat-6',
      operationId: 'op-link',
      passCount: 1,
      startXyz: { x: 0, y: 0, z: -2 },
    });
    expect(
      appendLinkedTransition(
        builder,
        { x: 0, y: 0, z: -2 },
        { x: 3, y: 0, z: -2 },
        config,
        800,
        300,
      ),
    ).toBe('stay-down');
    expect(
      appendLinkedTransition(
        builder,
        { x: 3, y: 0, z: -2 },
        { x: 12, y: 0, z: -2 },
        config,
        800,
        300,
      ),
    ).toBe('retract');
    expect(
      appendLinkedTransition(
        builder,
        { x: 12, y: 0, z: -2 },
        { x: 50, y: 0, z: -2 },
        config,
        800,
        300,
      ),
    ).toBe('clearance');

    const ir = builder.build();
    expect(validateRapidClearance(ir, 8)).toEqual([]);

    const unsafeBuilder = new CamToolpathIrBuilder({
      toolId: 't1',
      operationId: 'op-unsafe',
      passCount: 1,
      startXyz: { x: 0, y: 0, z: 2 },
    });
    unsafeBuilder.appendRapid({ x: 20, y: 0, z: 2 });
    expect(validateRapidClearance(unsafeBuilder.build(), 8)).toHaveLength(1);
  });
});
