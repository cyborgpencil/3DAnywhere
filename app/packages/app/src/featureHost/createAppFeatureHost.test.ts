import { describe, expect, it, vi } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride } from '@3da/core';
import { createAppRuntime } from '../runtime';
import { createAppFeatureHost } from './createAppFeatureHost';

describe('createAppFeatureHost', () => {
  it('bridges document, viewport, picking, kernel jobs, modeHost, and toast ports onto AppRuntime', async () => {
    setFeatureFlagOverride('featureHostApi', true);
    const runtime = createAppRuntime({ useFakeKernel: true });
    let selected: Array<{ kind: 'body'; handleId: string }> = [
      { kind: 'body', handleId: 'solid-1' },
    ];
    let selectMode: 'auto' | 'body' | 'face' | 'edge' | 'vertex' = 'body';
    const setAppMode = vi.fn();
    const showToast = vi.fn();
    const clearToast = vi.fn();

    const host = createAppFeatureHost({
      runtime,
      getSelectedSolids: () => selected,
      setSelectedSolids: (updater) => {
        selected = updater(selected) as Array<{ kind: 'body'; handleId: string }>;
      },
      getSelectMode: () => selectMode,
      setSelectMode: (mode) => {
        selectMode = mode;
      },
      setAppMode,
      showToast,
      clearToast,
    });

    expect(runtime.featureHostRegistry.getStats().enabled).toBe(true);
    expect(host.document.getDocument()).toBe(runtime.store.getDocument());

    host.viewport.setAppMode('model');
    expect(setAppMode).toHaveBeenCalledWith('model');

    host.viewport.setIsoCamera();
    expect(host.viewport.getCamera()).toEqual(runtime.store.getCamera());

    expect(host.picking.getSelectedSolids()).toEqual([{ kind: 'body', handleId: 'solid-1' }]);
    host.picking.setSelectMode('edge');
    expect(selectMode).toBe('edge');

    host.toast.show('Applied', 'success');
    host.toast.clear();
    expect(showToast).toHaveBeenCalledWith('Applied', 'success');
    expect(clearToast).toHaveBeenCalledTimes(1);

    const cancelSpy = vi.fn();
    const unsubSlot = host.modeHost.registerSlot({
      id: 'test-slot',
      modeId: 'part',
      isActive: () => true,
      cancel: cancelSpy,
    });
    host.modeHost.cancelActive('sketch');
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    unsubSlot();

    host.kernel.startKernel();
    const rebuilt = await host.kernel.rebuild('preview');
    expect(rebuilt.status).toBe('ok');
    resetFeatureFlags();
  });
});
