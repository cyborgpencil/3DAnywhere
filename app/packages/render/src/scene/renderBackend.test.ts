import { describe, expect, it, vi } from 'vitest';
import {
  createRenderBackendController,
  probeRenderBackendCapabilities,
  readRequestedRenderBackend,
} from './renderBackend';

describe('renderBackend capability probe & Figma-style fallback controller', () => {
  it('parses ?renderBackend query values safely and defaults to webgl2', () => {
    expect(readRequestedRenderBackend('')).toBe('webgl2');
    expect(readRequestedRenderBackend('?renderBackend=webgl2')).toBe('webgl2');
    expect(readRequestedRenderBackend('?renderBackend=webgpu')).toBe('webgpu');
    expect(readRequestedRenderBackend('?flag-renderBackend=1&renderBackend=webgpu')).toBe('webgpu');
  });

  it('reports capabilities cleanly without throwing in jsdom/non-browser hosts', () => {
    const caps = probeRenderBackendCapabilities(null);
    expect(typeof caps.webgl2).toBe('boolean');
    expect(typeof caps.webgpu).toBe('boolean');
    expect(typeof caps.offscreenCanvas).toBe('boolean');
  });

  it('records deterministic fallback reason when webgpu is requested without active webgpu adapter', () => {
    const noGpu = createRenderBackendController({
      requested: 'webgpu',
      capabilities: { webgl2: true, webgpu: false, offscreenCanvas: true },
    });
    expect(noGpu.getState()).toMatchObject({
      active: 'webgl2',
      requested: 'webgpu',
      fallbackReason: 'webgpu-unavailable',
      fallbackCount: 1,
    });

    const spikeKeptWebgl2 = createRenderBackendController({
      requested: 'webgpu',
      capabilities: { webgl2: true, webgpu: true, offscreenCanvas: true },
    });
    expect(spikeKeptWebgl2.getState()).toMatchObject({
      active: 'webgl2',
      requested: 'webgpu',
      fallbackReason: 'webgpu-spike-kept-webgl2',
      fallbackCount: 1,
    });
  });

  it('downgrades mid-session from webgpu to webgl2 via Figma-style fallback callback', () => {
    const onFallback = vi.fn();
    const ctrl = createRenderBackendController({
      requested: 'webgpu',
      initialActive: 'webgpu',
      capabilities: { webgl2: true, webgpu: true, offscreenCanvas: true },
      onFallback,
    });
    expect(ctrl.getState().active).toBe('webgpu');
    expect(ctrl.getState().fallbackCount).toBe(0);

    expect(ctrl.triggerFallback('simulated-device-lost')).toBe(true);
    expect(ctrl.getState()).toMatchObject({
      active: 'webgl2',
      requested: 'webgpu',
      fallbackReason: 'simulated-device-lost',
      fallbackCount: 1,
    });
    expect(onFallback).toHaveBeenCalledTimes(1);

    // Subsequent fallback stays on webgl2 and still notifies recovery path.
    expect(ctrl.triggerFallback('second-loss')).toBe(true);
    expect(ctrl.getState().fallbackCount).toBe(2);
    expect(onFallback).toHaveBeenCalledTimes(2);
  });
});
