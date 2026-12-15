import { useEffect, useMemo, useRef } from 'react';
import type { FeatureHostContext, FeatureHostRegistry, ModeId } from '@3da/core';
import { createAppFeatureHost, type AppFeatureHostOptions } from './createAppFeatureHost';

/**
 * Provides a stable `FeatureHostContext` across renders by reading volatile workspace
 * callbacks and selection snapshots through a ref.
 */
export function useAppFeatureHost(options: AppFeatureHostOptions): FeatureHostContext {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  return useMemo(
    () =>
      createAppFeatureHost({
        runtime: options.runtime,
        getSelectedSolids: () => optionsRef.current.getSelectedSolids?.() ?? [],
        setSelectedSolids: (updater) => {
          optionsRef.current.setSelectedSolids?.(updater);
        },
        getSelectMode: () => optionsRef.current.getSelectMode?.() ?? 'auto',
        setSelectMode: (mode) => {
          optionsRef.current.setSelectMode?.(mode);
        },
        setAppMode: (mode) => {
          optionsRef.current.setAppMode?.(mode);
        },
        showToast: (text, tone) => {
          optionsRef.current.showToast?.(text, tone);
        },
        clearToast: () => {
          optionsRef.current.clearToast?.();
        },
      }),
    [options.runtime],
  );
}

/** Registers a feature-owned session with `AppRuntime['featureHostRegistry']` for diagnostics. */
export function useRegisterFeatureSession(
  registry: FeatureHostRegistry,
  args: {
    readonly id: string;
    readonly featureId: string;
    readonly modeId: ModeId;
    readonly lazy: boolean;
    readonly isActive: () => boolean;
  },
): void {
  const isActiveRef = useRef(args.isActive);
  isActiveRef.current = args.isActive;
  const { id, featureId, modeId, lazy } = args;

  useEffect(
    () =>
      registry.register({
        id,
        featureId,
        modeId,
        lazy,
        isActive: () => isActiveRef.current(),
      }),
    [featureId, id, lazy, modeId, registry],
  );
}
