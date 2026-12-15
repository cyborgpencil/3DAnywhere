import { useEffect, useMemo, useRef } from 'react';
import type { FeatureHostContext, FeatureHostRegistry, ModeId } from '@3da/core';
import { createLiveAppFeatureHost, type AppFeatureHostOptions } from './createAppFeatureHost';

/**
 * Provides a stable `FeatureHostContext` across renders by reading volatile workspace
 * callbacks and selection snapshots through a ref.
 */
export function useAppFeatureHost(options: AppFeatureHostOptions): FeatureHostContext {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  return useMemo(() => createLiveAppFeatureHost(options.runtime, optionsRef), [options.runtime]);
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
