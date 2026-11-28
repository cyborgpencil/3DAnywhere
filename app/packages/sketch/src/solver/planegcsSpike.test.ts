import { describe, expect, it } from 'vitest';
import {
  SPIKE_RECT_TARGET_HEIGHT_MM,
  SPIKE_RECT_TARGET_WIDTH_MM,
  buildRectangleSpikePrimitives,
  runPlanegcsSpike,
} from './planegcsSpike';

describe('planegcsSpike', () => {
  it('builds a constrained rectangle sketch primitive list', () => {
    const primitives = buildRectangleSpikePrimitives();
    const points = primitives.filter((item) => item.type === 'point');
    const lines = primitives.filter((item) => item.type === 'line');
    expect(points).toHaveLength(4);
    expect(lines).toHaveLength(4);
    expect(primitives.some((item) => item.type === 'p2p_distance')).toBe(true);
  });

  it('solves the constrained rectangle in planegcs WASM', async () => {
    const result = await runPlanegcsSpike({ useDefaultLocateFile: true });
    expect(result.ok).toBe(true);
    expect(result.solvedWidthMm).toBeCloseTo(SPIKE_RECT_TARGET_WIDTH_MM, 3);
    expect(result.solvedHeightMm).toBeCloseTo(SPIKE_RECT_TARGET_HEIGHT_MM, 3);
    expect(result.solveMs).toBeGreaterThanOrEqual(0);
  });
});
