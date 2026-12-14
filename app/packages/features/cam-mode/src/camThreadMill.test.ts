import { describe, expect, it } from 'vitest';
import type { CamOperation, CamStockBox, CamTool } from '@3da/core';
import {
  CAM_IR_MOVE,
  DEFAULT_CAM_SETUP,
  DEFAULT_CAM_TOOLS,
  DEFAULT_FINISHING_OP,
  ISO_THREAD_DEPTH_FACTOR,
  buildThreadMillToolpath,
  computeThreadMillPlan,
  generateCamGcode,
  generateMultiOpCamGcode,
  generateThreadMill25d,
  lintCamGcode,
  parseCamGcodeToSegments,
  resolveThreadMillParams,
  type Cam25dInput,
  type CamToolpathIR,
} from './index';
import { resolveThreadMillBlockingError } from './CamThreadMillFields';

const STOCK: CamStockBox = {
  min: { x: -20, y: -20, z: 0 },
  max: { x: 20, y: 20, z: 12 },
  wcsOriginMm: { x: 0, y: 0, z: 12 },
};

const THREAD_TOOL = DEFAULT_CAM_TOOLS[4] as CamTool;

type ArcSummary = {
  readonly op: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
};

function makeThreadInput(overrides: Partial<Cam25dInput>): Cam25dInput {
  return {
    kind: 'thread-mill',
    loops: { regions: [], openChains: [] },
    stock: STOCK,
    tool: THREAD_TOOL,
    cutDepthMm: 9,
    stepdownMm: 1.5,
    stepoverMm: 0.4,
    startZMm: 12,
    ...overrides,
  };
}

function arcMoves(ir: CamToolpathIR): ArcSummary[] {
  const out: ArcSummary[] = [];
  for (let i = 0; i < ir.moveCount; i += 1) {
    const op = ir.moveKinds[i] ?? 0;
    if (op === CAM_IR_MOVE.ARC_CW || op === CAM_IR_MOVE.ARC_CCW) {
      out.push({
        op,
        x: ir.endXyz[i * 3] ?? 0,
        y: ir.endXyz[i * 3 + 1] ?? 0,
        z: ir.endXyz[i * 3 + 2] ?? 0,
      });
    }
  }
  return out;
}

describe('cam-thread-mill: helical kinematics, multi-pass, Carvera Air .nc, and linter', () => {
  it('computes ISO metric full thread depth and multi-pass orbit radii cleanly', () => {
    const params = resolveThreadMillParams(
      makeThreadInput({
        threadKind: 'internal',
        threadMajorDiaMm: 10,
        threadPitchMm: 1.5,
        threadEndZMm: 3,
        threadPasses: 2,
        threadCenterXMm: 0,
        threadCenterYMm: 0,
        climb: true,
      }),
    );
    const plan = computeThreadMillPlan(params, THREAD_TOOL);
    expect(plan.radialDepthMm).toBeCloseTo(ISO_THREAD_DEPTH_FACTOR * 1.5, 4);
    expect(plan.orbitRadiiMm).toHaveLength(2);
    expect(plan.orbitRadiiMm[0]).toBeCloseTo(2 - plan.radialDepthMm * 0.5, 4);
    expect(plan.orbitRadiiMm[1]).toBeCloseTo(2, 4);
    expect(plan.turns).toBeCloseTo(6, 5);
  });

  it('supports all four climb/conventional x internal/external helical arc combinations', () => {
    const cases = [
      {
        threadKind: 'internal' as const,
        climb: true,
        helixOp: CAM_IR_MOVE.ARC_CCW,
        leadOp: CAM_IR_MOVE.ARC_CCW,
      },
      {
        threadKind: 'internal' as const,
        climb: false,
        helixOp: CAM_IR_MOVE.ARC_CW,
        leadOp: CAM_IR_MOVE.ARC_CW,
      },
      {
        threadKind: 'external' as const,
        climb: true,
        helixOp: CAM_IR_MOVE.ARC_CW,
        leadOp: CAM_IR_MOVE.ARC_CCW,
      },
      {
        threadKind: 'external' as const,
        climb: false,
        helixOp: CAM_IR_MOVE.ARC_CCW,
        leadOp: CAM_IR_MOVE.ARC_CW,
      },
    ];

    for (const c of cases) {
      const params = resolveThreadMillParams(
        makeThreadInput({
          threadKind: c.threadKind,
          threadMajorDiaMm: c.threadKind === 'internal' ? 10 : 12,
          threadPitchMm: 1.5,
          threadEndZMm: 9,
          threadPasses: 1,
          threadCenterXMm: 4,
          threadCenterYMm: -3,
          climb: c.climb,
        }),
      );
      const built = buildThreadMillToolpath(
        params,
        THREAD_TOOL,
        `tm-${c.threadKind}-${String(c.climb)}`,
      );
      const arcs = arcMoves(built.ir);
      expect(arcs.length).toBeGreaterThanOrEqual(6);
      expect(arcs[0]?.op).toBe(c.leadOp);
      expect(arcs[1]?.op).toBe(c.helixOp);
      expect(arcs[arcs.length - 1]?.op).toBe(c.leadOp);
      expect(built.result.passCount).toBe(1);
    }
  });

  it('handles non-integer turns axially and rejects oversized internal tools', () => {
    const params = resolveThreadMillParams(
      makeThreadInput({
        threadKind: 'internal',
        threadMajorDiaMm: 10,
        threadPitchMm: 1.5,
        threadEndZMm: 2,
        threadPasses: 1,
      }),
    );
    const built = buildThreadMillToolpath(params, THREAD_TOOL, 'tm-non-int');
    const arcs = arcMoves(built.ir);
    const minHelixZ = Math.min(...arcs.map((a) => a.z));
    expect(minHelixZ).toBeCloseTo(2, 3);
    const maxHelixZ = Math.max(...arcs.map((a) => a.z));
    expect(maxHelixZ).toBeCloseTo(12, 3);

    expect(() =>
      generateThreadMill25d(
        makeThreadInput({
          tool: { ...THREAD_TOOL, diameterMm: 10 },
          threadKind: 'internal',
          threadMajorDiaMm: 10,
          threadPitchMm: 1.5,
        }),
      ),
    ).toThrow(/too large for internal/i);
  });

  it('emits valid arc-aware Carvera Air .nc output that passes linter and arc parser round-trip', () => {
    const res = generateThreadMill25d(
      makeThreadInput({
        threadKind: 'internal',
        threadMajorDiaMm: 10,
        threadPitchMm: 1.5,
        threadDepthMm: 0.92,
        threadEndZMm: 6,
        threadPasses: 2,
        threadCenterXMm: 0,
        threadCenterYMm: 0,
        climb: true,
      }),
    );
    expect(res.ir).toBeDefined();

    const op: CamOperation = {
      ...DEFAULT_FINISHING_OP,
      id: 'op-thread-test',
      name: 'M10x1.5 Internal Thread',
      kind: 'thread-mill',
      toolId: THREAD_TOOL.id,
      threadKind: 'internal',
      threadMajorDiaMm: 10,
      threadPitchMm: 1.5,
      threadDepthMm: 0.92,
      threadEndZMm: 6,
      threadPasses: 2,
    };

    const nc = generateCamGcode({
      setup: { ...DEFAULT_CAM_SETUP, machine: 'carvera-air', wcsOrigin: 'stock-top-center' },
      tool: THREAD_TOOL,
      operation: op,
      stock: STOCK,
      segments: res.segments,
      ir: res.ir,
    });

    expect(nc).toContain('type=thread');
    expect(nc).toContain('T5 M6');
    expect(nc).toContain('M3 S10000');
    expect(nc).toContain('G3 X');
    expect(nc).toMatch(/G3 X[-0-9.]+ Y[-0-9.]+ Z[-0-9.]+ I[-0-9.]+ J[-0-9.]+ F350/);
    expect(lintCamGcode(nc, { dialect: 'carvera-air' })).toEqual({ ok: true, issues: [] });

    const parsed = parseCamGcodeToSegments(nc);
    expect(parsed.arcCount).toBeGreaterThanOrEqual(20);
    expect(parsed.toolChanges).toHaveLength(1);
    expect(parsed.toolChanges[0]?.toolNumber).toBe(5);

    const multi = generateMultiOpCamGcode({
      setup: { ...DEFAULT_CAM_SETUP, machine: 'carvera-air', wcsOrigin: 'stock-top-center' },
      stock: STOCK,
      operations: [{ operation: op, tool: THREAD_TOOL, segments: res.segments, ir: res.ir }],
    });
    expect(multi).toContain('G3 X');
    expect(lintCamGcode(multi, { dialect: 'carvera-air' })).toEqual({ ok: true, issues: [] });
  });

  it('rejects 1-pass internal cutters >= minor bore, clears elevated startZMm, and flags UI blocking errors', () => {
    // M6x1.5 has minorDia = 6 - 2*0.61343*1.5 = 4.1597 mm; Ø6 mm cutter must be blocked even on 1 pass.
    expect(() =>
      generateThreadMill25d(
        makeThreadInput({
          tool: THREAD_TOOL,
          threadKind: 'internal',
          threadMajorDiaMm: 6,
          threadPitchMm: 1.5,
          threadPasses: 1,
        }),
      ),
    ).toThrow(/too large for internal/i);

    expect(
      resolveThreadMillBlockingError(
        {
          startZMm: 12,
          climb: true,
          threadKind: 'internal',
          threadMajorDiaMm: 6,
          threadPitchMm: 1.5,
        },
        THREAD_TOOL,
      ),
    ).toContain('does not fit');

    expect(
      resolveThreadMillBlockingError(
        {
          startZMm: 12,
          climb: true,
          threadKind: 'internal',
          threadMajorDiaMm: 10,
          threadPitchMm: 1.5,
        },
        THREAD_TOOL,
      ),
    ).toBeNull();

    // Elevated startZMm above stock.max.z (12) must still produce safeZMm >= startZMm + 5.
    const elevated = resolveThreadMillParams(
      makeThreadInput({
        startZMm: 18,
        threadEndZMm: 10,
      }),
    );
    expect(elevated.safeZMm).toBe(23);
  });
});
