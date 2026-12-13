import { describe, expect, it } from 'vitest';
import type { SpikeDeviceInfo } from '@3da/input';
import { buildSpikeResultPayload } from './gates';
import {
  WASM_SIMD_MODULE,
  collectWasmFeatures,
  evaluateWasmFeatures,
  wasmFeatureRows,
  type WasmProbeHost,
} from './wasmProbe';

const DEVICE: SpikeDeviceInfo = {
  userAgent: 'test',
  screenWidth: 1280,
  screenHeight: 720,
  devicePixelRatio: 1,
  hardwareConcurrency: 4,
  deviceMemoryGiB: null,
  crossOriginIsolated: true,
};

function host(overrides: Partial<WasmProbeHost> = {}): WasmProbeHost {
  return {
    validate: () => true,
    sharedArrayBuffer: true,
    crossOriginIsolated: true,
    webgpu: true,
    webgl2: true,
    ...overrides,
  };
}

describe('wasm feature probe', () => {
  it('reports all six features when the host supports them', () => {
    const report = evaluateWasmFeatures(host());
    expect(report).toEqual({
      wasm: true,
      simd: true,
      threads: true,
      crossOriginIsolated: true,
      webgpu: true,
      webgl2: true,
    });
    expect(wasmFeatureRows(report).map((row) => row.id)).toEqual([
      'wasm',
      'simd',
      'threads',
      'cross-origin-isolated',
      'webgpu',
      'webgl2',
    ]);
  });

  it('keeps SIMD false when the SIMD module is rejected and threads follow SharedArrayBuffer', () => {
    const report = evaluateWasmFeatures(
      host({
        validate: (bytes) => bytes.byteLength === 8,
        sharedArrayBuffer: false,
        crossOriginIsolated: false,
        webgpu: false,
        webgl2: false,
      }),
    );
    expect(report.wasm).toBe(true);
    expect(report.simd).toBe(false);
    expect(report.threads).toBe(false);
    expect(report.crossOriginIsolated).toBe(false);
    expect(wasmFeatureRows(report).find((row) => row.id === 'threads')?.supported).toBe(false);
  });

  it('reports wasm and SIMD false when validate throws', () => {
    const report = evaluateWasmFeatures(
      host({
        validate: () => {
          throw new Error('no wasm');
        },
      }),
    );
    expect(report.wasm).toBe(false);
    expect(report.simd).toBe(false);
  });

  it('accepts the SIMD detect module on this runtime and does not throw while collecting', () => {
    expect(WebAssembly.validate(WASM_SIMD_MODULE)).toBe(true);
    const live = collectWasmFeatures();
    expect(live.wasm).toBe(true);
    expect(live.simd).toBe(true);
    expect(typeof live.threads).toBe('boolean');
    expect(typeof live.webgl2).toBe('boolean');
    expect(live.webgpu).toBe(false);
  });

  it('copies the probe into the spike result JSON', () => {
    const wasmFeatures = evaluateWasmFeatures(host({ webgpu: false }));
    const payload = buildSpikeResultPayload({
      deviceInfo: DEVICE,
      benchmark: null,
      pointerEvents: [],
      wasmFeatures,
      generatedAt: '2026-12-13T00:00:00.000Z',
    });
    expect(payload.wasmFeatures).toEqual(wasmFeatures);
    expect(payload.schemaVersion).toBe(1);
  });
});
