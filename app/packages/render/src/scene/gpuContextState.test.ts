import { describe, expect, it, vi } from 'vitest';
import {
  LOW_QUALITY_PIXEL_RATIO,
  REPEAT_LOSS_FALLBACK_THRESHOLD,
  createGpuContextController,
  gpuQualityProfile,
  readContextLossReason,
  releaseRendererContext,
} from './gpuContextState';
import { MAX_WORLD_PIXEL_RATIO, resolveWorldPixelRatio } from './worldLook';

describe('gpuContextState', () => {
  it('starts ready at normal quality and stays normal across a single context loss', () => {
    const changes: string[] = [];
    const ctrl = createGpuContextController((snap) => changes.push(snap.status));

    expect(ctrl.getSnapshot()).toEqual({
      status: 'ready',
      qualityMode: 'normal',
      lossCount: 0,
      restoredCount: 0,
      releasedCount: 0,
      lastReason: null,
    });

    const lost = ctrl.recordContextLost('  Driver reset  ');
    expect(lost.status).toBe('lost');
    expect(lost.lossCount).toBe(1);
    expect(lost.qualityMode).toBe('normal');
    expect(lost.lastReason).toBe('Driver reset');

    const restored = ctrl.recordContextRestored('normal');
    expect(restored.needsQualityRemount).toBe(false);
    expect(restored.snapshot.status).toBe('ready');
    expect(restored.snapshot.restoredCount).toBe(1);
    expect(restored.snapshot.lastReason).toBeNull();
    expect(changes).toEqual(['lost', 'ready']);
  });

  it('switches to lower quality after repeat context loss and requests remount on restore', () => {
    const ctrl = createGpuContextController();
    ctrl.recordContextLost('First loss');
    ctrl.beginRetry();
    expect(ctrl.getSnapshot().status).toBe('restoring');
    expect(ctrl.markReady().restoredCount).toBe(1);

    const second = ctrl.recordContextLost('Second loss');
    expect(second.lossCount).toBe(REPEAT_LOSS_FALLBACK_THRESHOLD);
    expect(second.qualityMode).toBe('low');

    const restored = ctrl.recordContextRestored('normal');
    expect(restored.needsQualityRemount).toBe(true);
    expect(restored.snapshot.qualityMode).toBe('low');

    // Once the renderer mounts in low quality, restoring stays in low quality without extra remount.
    ctrl.recordContextLost('Third loss');
    const restoredLow = ctrl.recordContextRestored('low');
    expect(restoredLow.needsQualityRemount).toBe(false);
  });

  it('tracks hidden-view context release without counting it as a context loss', () => {
    const ctrl = createGpuContextController();
    const released = ctrl.markReleased();
    expect(released.status).toBe('released');
    expect(released.releasedCount).toBe(1);
    expect(released.lossCount).toBe(0);
    expect(released.qualityMode).toBe('normal');

    const readyAgain = ctrl.markReady();
    expect(readyAgain.status).toBe('ready');
    expect(readyAgain.restoredCount).toBe(0);
    expect(readyAgain.releasedCount).toBe(1);
  });

  it('provides normal and low-quality profiles and caps DPR in worldLook', () => {
    expect(gpuQualityProfile('normal')).toEqual({
      mode: 'normal',
      antialias: true,
      maxPixelRatio: MAX_WORLD_PIXEL_RATIO,
      powerPreference: 'default',
    });
    expect(gpuQualityProfile('low')).toEqual({
      mode: 'low',
      antialias: false,
      maxPixelRatio: LOW_QUALITY_PIXEL_RATIO,
      powerPreference: 'low-power',
    });
    expect(resolveWorldPixelRatio(2, false)).toBe(2);
    expect(resolveWorldPixelRatio(2, false, LOW_QUALITY_PIXEL_RATIO)).toBe(1);
    expect(resolveWorldPixelRatio(3, true, LOW_QUALITY_PIXEL_RATIO)).toBe(1);
  });

  it('extracts context-loss reason and invokes WEBGL_lose_context cleanly', () => {
    expect(readContextLossReason({ statusMessage: ' GPU reset ' } as unknown as Event)).toBe(
      'GPU reset',
    );
    expect(readContextLossReason({ statusMessage: '   ' } as unknown as Event)).toBeUndefined();

    const loseContext = vi.fn();
    releaseRendererContext(
      () =>
        ({
          isContextLost: () => false,
          getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext } : null),
        }) as unknown as WebGLRenderingContext,
    );
    expect(loseContext).toHaveBeenCalledTimes(1);

    const loseLost = vi.fn();
    releaseRendererContext(
      () =>
        ({
          isContextLost: () => true,
          getExtension: () => ({ loseContext: loseLost }),
        }) as unknown as WebGLRenderingContext,
    );
    expect(loseLost).not.toHaveBeenCalled();
  });
});
