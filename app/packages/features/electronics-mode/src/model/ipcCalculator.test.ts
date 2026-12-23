import { describe, expect, it } from 'vitest';
import { computeIpcTraceWidth, IPC_BOARD_PRESETS } from './ipcCalculator';

describe('IPC-2152/2221 trace-width calculator', () => {
  it('computes 1.37 mm (53.8 mil) via IPC-2221 equation for 3 A, 1 oz, 10 C external copper', () => {
    const res = computeIpcTraceWidth({
      currentA: 3.0,
      copperOz: 1,
      tempRiseC: 10,
      layer: 'external',
    });
    expect(res.widthMm).toBeCloseTo(1.37, 2);
    expect(res.widthMil).toBeCloseTo(53.8, 0);
    expect(res.recommendedWidthMm).toBe(1.4);
    expect(res.ipc2152Note).toMatch(/IPC-2152/i);
  });

  it('requires wider traces on internal layers and narrower traces with heavier 2 oz copper', () => {
    const ext1 = computeIpcTraceWidth({
      currentA: 2.0,
      copperOz: 1,
      tempRiseC: 10,
      layer: 'external',
    });
    const int1 = computeIpcTraceWidth({
      currentA: 2.0,
      copperOz: 1,
      tempRiseC: 10,
      layer: 'internal',
    });
    const ext2 = computeIpcTraceWidth({
      currentA: 2.0,
      copperOz: 2,
      tempRiseC: 10,
      layer: 'external',
    });
    expect(int1.widthMm).toBeGreaterThan(ext1.widthMm * 2);
    expect(ext2.widthMm).toBeCloseTo(ext1.widthMm / 2, 1);
  });

  it('provides valid presets for Logic, 12V, 24V, and 48V boards', () => {
    expect(IPC_BOARD_PRESETS.map((p) => p.id)).toEqual(['logic', '12v', '24v', '48v']);
    for (const preset of IPC_BOARD_PRESETS) {
      const r = computeIpcTraceWidth(preset.input);
      expect(r.widthMm).toBeGreaterThan(0);
      expect(r.recommendedWidthMm).toBeGreaterThanOrEqual(0.15);
    }
  });
});
