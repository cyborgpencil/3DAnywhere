/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const STOCK_WASM_BYTES = 22_942_327;

describe('lean OCCT build', () => {
  it('round-trips a box through STEP and is smaller than the stock wasm', () => {
    expect(existsSync('public/lean-occt/replicad_single.wasm')).toBe(true);
    const raw = execFileSync(process.execPath, ['tools/lean-occt-gate.mjs'], {
      encoding: 'utf8',
    });
    const line = raw.trim().split('\n').at(-1) ?? '';
    const result = JSON.parse(line) as {
      wasmBytes: number;
      relativeDifference: number;
      originalVolumeMm3: number;
    };
    expect(result.originalVolumeMm3).toBeCloseTo(6000, 3);
    expect(result.relativeDifference).toBeLessThan(1e-3);
    expect(result.wasmBytes).toBeLessThan(STOCK_WASM_BYTES);
  });
});
