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
import {
  BOLT_TOOL_MANIFEST,
  PARAM_ADDON_MANIFEST,
} from '../../../features/param-addon/src/manifest';
import type { AppRuntime } from '../runtime';

const LazyParamAddonPanel = lazy(() =>
  import('../../../features/param-addon/src/index').then((m) => ({
    default: m.ParamAddonPanel,
  })),
);

function buildAddonFlyoutItems(
  enabled: boolean,
  open: boolean,
  initialDefId: string | null,
  openPanel: () => void,
  openBoltTool: () => void,
): {
  readonly partMoreItem: RailFlyoutItem | null;
  readonly boltToolMoreItem: RailFlyoutItem | null;
} {
  if (!enabled) return { partMoreItem: null, boltToolMoreItem: null };
  return {
    partMoreItem: {
      id: PARAM_ADDON_MANIFEST.partMoreId,
      label: PARAM_ADDON_MANIFEST.label,
      icon: 'pattern',
      testId: PARAM_ADDON_MANIFEST.partMoreTestId,
      active: open && initialDefId === null,
      onChoose: openPanel,
    },
    boltToolMoreItem: {
      id: BOLT_TOOL_MANIFEST.partMoreId,
      label: BOLT_TOOL_MANIFEST.label,
      icon: 'hole',
      testId: BOLT_TOOL_MANIFEST.partMoreTestId,
      active: open && initialDefId === BOLT_TOOL_MANIFEST.definitionId,
      onChoose: openBoltTool,
    },
  };
}

/** Lazy controller session + Part `More` descriptor for Parametric Objects Addon. */
export function useParamAddonSession(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const { runtime, doc, showToast } = deps;
  const [open, setOpen] = useState(false);
  const [initialDefId, setInitialDefId] = useState<string | null>(null);

  const openPanel = useCallback((definitionId?: string) => {
    if (!isFeatureEnabled('paramAddon')) return;
    setInitialDefId(definitionId ?? null);
    setOpen(true);
  }, []);

  const openBoltTool = useCallback(() => {
    openPanel(BOLT_TOOL_MANIFEST.definitionId);
  }, [openPanel]);

  const closePanel = useCallback(() => {
    setOpen(false);
    setInitialDefId(null);
  }, []);

  const cancel = useCallback((): boolean => {
    if (!open) return false;
    closePanel();
    return true;
  }, [closePanel, open]);

  const onApplyPlan = useCallback(
    (plan: ApplyParametricObjectInput, isEdit: boolean) => {
      runtime.store.dispatch(applyParametricObjectCommand(plan));
      closePanel();
      showToast(isEdit ? `Updated ${plan.name}` : `Generated ${plan.name}`);
    },
    [closePanel, runtime, showToast],
  );

  const onRemoveInstance = useCallback(
    (instanceId: NodeId, deleteGeometry: boolean) => {
      runtime.store.dispatch(removeParametricObjectCommand(instanceId, deleteGeometry));
      showToast('Removed parametric object');
    },
    [runtime, showToast],
  );

  const enabled = isFeatureEnabled('paramAddon');
  const { partMoreItem, boltToolMoreItem } = useMemo(
    () =>
      buildAddonFlyoutItems(
        enabled,
        open,
        initialDefId,
        () => {
          openPanel();
        },
        openBoltTool,
      ),
    [enabled, initialDefId, open, openBoltTool, openPanel],
  );

  const panelChrome: ReactNode =
    enabled && open ? (
      <Suspense fallback={null}>
        <LazyParamAddonPanel
          componentId={doc.activeComponentId}
          instances={doc.parametricObjects ?? []}
          initialDefinitionId={initialDefId}
          onApplyPlan={onApplyPlan}
          onRemoveInstance={onRemoveInstance}
          onClose={closePanel}
        />
      </Suspense>
    ) : null;

  return {
    open,
    openPanel,
    openBoltTool,
    closePanel,
    cancel,
    partMoreItem,
    boltToolMoreItem,
    panelChrome,
  };
}

export type ParamAddonSession = ReturnType<typeof useParamAddonSession>;
