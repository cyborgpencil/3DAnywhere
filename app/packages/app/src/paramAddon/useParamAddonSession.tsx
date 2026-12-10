import { Suspense, lazy, useCallback, useMemo, useState, type ReactNode } from 'react';
import {
  applyParametricObjectCommand,
  isFeatureEnabled,
  removeParametricObjectCommand,
  type ApplyParametricObjectInput,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { RailFlyoutItem } from '@3da/ui';
import { PARAM_ADDON_MANIFEST } from '../../../features/param-addon/src/manifest';
import type { AppRuntime } from '../runtime';

const LazyParamAddonPanel = lazy(() =>
  import('../../../features/param-addon/src/index').then((m) => ({
    default: m.ParamAddonPanel,
  })),
);

/** Lazy controller session + Part `More` descriptor for Parametric Objects Addon. */
export function useParamAddonSession(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const { runtime, doc, showToast } = deps;
  const [open, setOpen] = useState(false);

  const openPanel = useCallback(() => {
    if (!isFeatureEnabled('paramAddon')) return;
    setOpen(true);
  }, []);

  const closePanel = useCallback(() => {
    setOpen(false);
  }, []);

  const cancel = useCallback((): boolean => {
    if (!open) return false;
    setOpen(false);
    return true;
  }, [open]);

  const onApplyPlan = useCallback(
    (plan: ApplyParametricObjectInput, isEdit: boolean) => {
      runtime.store.dispatch(applyParametricObjectCommand(plan));
      setOpen(false);
      showToast(isEdit ? `Updated ${plan.name}` : `Generated ${plan.name}`);
    },
    [runtime, showToast],
  );

  const onRemoveInstance = useCallback(
    (instanceId: NodeId, deleteGeometry: boolean) => {
      runtime.store.dispatch(removeParametricObjectCommand(instanceId, deleteGeometry));
      showToast('Removed parametric object');
    },
    [runtime, showToast],
  );

  const enabled = isFeatureEnabled('paramAddon');
  const partMoreItem: RailFlyoutItem | null = useMemo(() => {
    if (!enabled) return null;
    return {
      id: PARAM_ADDON_MANIFEST.partMoreId,
      label: PARAM_ADDON_MANIFEST.label,
      icon: 'pattern',
      testId: PARAM_ADDON_MANIFEST.partMoreTestId,
      active: open,
      onChoose: openPanel,
    };
  }, [enabled, open, openPanel]);

  const panelChrome: ReactNode =
    enabled && open ? (
      <Suspense fallback={null}>
        <LazyParamAddonPanel
          componentId={doc.activeComponentId}
          instances={doc.parametricObjects ?? []}
          onApplyPlan={onApplyPlan}
          onRemoveInstance={onRemoveInstance}
          onClose={closePanel}
        />
      </Suspense>
    ) : null;

  return { open, openPanel, closePanel, cancel, partMoreItem, panelChrome };
}

export type ParamAddonSession = ReturnType<typeof useParamAddonSession>;
