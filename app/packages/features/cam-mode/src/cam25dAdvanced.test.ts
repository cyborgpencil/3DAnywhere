import { describe, expect, it } from 'vitest';
import type { CamTool } from '@3da/core';
import {
  DEFAULT_CAM_TOOLS,
  computeChamferGeometry,
  generateAdaptive25d,
  generateChamfer25d,
  generateRest25d,
} from './index';

const BASE_TOOL = DEFAULT_CAM_TOOLS[0];
if (!BASE_TOOL) throw new Error('Expected default flat tool');

const STOCK = {
  min: { x: -30, y: -30, z: 0 },
  max: { x: 30, y: 30, z: 12 },
  wcsOriginMm: { x: 0, y: 0, z: 12 },
};

const SQUARE_POCKET = {
  regions: [
    {
      outer: [
        { x: -15, y: -15 },
        { x: 15, y: -15 },
        { x: 15, y: 15 },
        { x: -15, y: 15 },
      ],
      islands: [],
    },
  ],
  openChains: [],
};

describe('CAM-25D-C Adaptive, Rest & Chamfer 2.5D toolpaths', () => {
  it('generates Adaptive 2D constant-engagement passes at 12% optimal load', () => {
    const tool: CamTool = { ...BASE_TOOL, diameterMm: 3.175 };
    const res = generateAdaptive25d({
      kind: 'adaptive-2d',
      loops: SQUARE_POCKET,
      stock: STOCK,
      tool,
      cutDepthMm: 3,
      startZMm: 12,
      stepdownMm: 3,
      stepoverMm: 1.5,
      optimalLoadPct: 12,
      climb: true,
    });
    expect(res.passCount).toBe(1);
    expect(res.segments.length).toBeGreaterThan(20);
    // Spacing between consecutive outer boundary feed loops should stay near 0.381 mm.
    const yValues = Array.from(
      new Set(
        res.segments
          .filter((s) => s.kind === 'feed' && s.start.y > 0)
          .map((s) => Number(s.start.y.toFixed(2))),
      ),
    ).sort((a, b) => a - b);
    expect(yValues.length).toBeGreaterThan(4);
    for (let i = 1; i < Math.min(5, yValues.length); i += 1) {
      const gap = (yValues[i] ?? 0) - (yValues[i - 1] ?? 0);
      expect(gap).toBeLessThanOrEqual(3.175 * 0.12 + 0.05);
    }
  });

  it('generates Rest 2D localized only to sharp corners left uncut by prior 8mm tool', () => {
    const smallTool: CamTool = { ...BASE_TOOL, diameterMm: 2 };
    const rest = generateRest25d({
      kind: 'rest-2d',
      loops: SQUARE_POCKET,
      stock: STOCK,
      tool: smallTool,
      cutDepthMm: 2,
      startZMm: 12,
      stepdownMm: 2,
      stepoverMm: 0.8,
      restPriorToolDiaMm: 8,
    });
    expect(rest.segments.length).toBeGreaterThan(8);
    // Prior 8mm cutter clears the center [-8, 8] x [-8, 8], so rest cuts stay near the 4 corners.
    const entersCenterCore = rest.segments.some(
      (s) => s.kind === 'feed' && Math.abs(s.start.x) < 5 && Math.abs(s.start.y) < 5,
    );
    expect(entersCenterCore).toBe(false);
  });

  it('computes Chamfer 2D depth & XY radial offset matching analytic tip-clearance formula', () => {
    const chamferTool: CamTool = { ...BASE_TOOL, kind: 'chamfer', diameterMm: 6, tipAngleDeg: 90 };
    const params = computeChamferGeometry(chamferTool, 0.5, 0.2);
    // At 90 deg included (halfAngle = 45 deg, tan = 1): depth = 0.2 + 0.5/1 = 0.7 mm
    expect(params.cutDepthMm).toBeCloseTo(0.7, 3);
    expect(params.radialOffsetMm).toBeCloseTo(params.tipRadiusMm + 0.2, 3);

    const res = generateChamfer25d({
      kind: 'chamfer-2d',
      loops: SQUARE_POCKET,
      stock: STOCK,
      tool: chamferTool,
      cutDepthMm: 1,
      startZMm: 12,
      stepdownMm: 1,
      stepoverMm: 1,
      side: 'outside',
      chamferWidthMm: 0.5,
      chamferBottomClearanceMm: 0.2,
    });
    const cutFeed = res.segments.find((s) => s.kind === 'feed');
    expect(cutFeed).toBeDefined();
    expect(cutFeed?.start.z).toBeCloseTo(12 - 0.7, 3);
    const maxAbsX = Math.max(
      ...res.segments.filter((s) => s.kind === 'feed').map((s) => Math.abs(s.start.x)),
    );
    expect(maxAbsX).toBeCloseTo(15 + params.radialOffsetMm, 2);
  });
});
