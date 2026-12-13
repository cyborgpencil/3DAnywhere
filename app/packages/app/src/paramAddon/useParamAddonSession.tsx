import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  applyParametricObjectCommand,
  isFeatureEnabled,
  removeParametricObjectCommand,
  setDisplayUnitCommand,
  type ApplyParametricObjectInput,
  type CameraState,
  type DisplayUnit,
  type MotionProjectData,
  type NodeId,
  type ParametricObjectInstance,
  type ProjectDocument,
  type Vec3,
} from '@3da/core';
import type { RailFlyoutItem } from '@3da/ui';
import {
  BOLT_MANIFEST,
  NUT_MANIFEST,
  PARAM_ADDON_MANIFEST,
} from '../../../features/param-addon/src/manifest';
import type { AppRuntime } from '../runtime';
import { getLoadedWorldView } from '../world/worldViewLoader';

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
  openBolt: () => void,
  openNut: () => void,
): {
  readonly partMoreItem: RailFlyoutItem | null;
  readonly boltMoreItem: RailFlyoutItem | null;
  readonly nutMoreItem: RailFlyoutItem | null;
} {
  if (!enabled) return { partMoreItem: null, boltMoreItem: null, nutMoreItem: null };
  return {
    partMoreItem: {
      id: PARAM_ADDON_MANIFEST.partMoreId,
      label: PARAM_ADDON_MANIFEST.label,
      icon: 'pattern',
      tooltip: 'Open Parametric Objects library with live ghost previews',
      testId: PARAM_ADDON_MANIFEST.partMoreTestId,
      active: open && initialDefId === null,
      onChoose: openPanel,
    },
    boltMoreItem: {
      id: BOLT_MANIFEST.partMoreId,
      label: BOLT_MANIFEST.label,
      icon: 'hole',
      tooltip: 'Generate a Metric ISO or SAE bolt with live ghost preview',
      testId: BOLT_MANIFEST.partMoreTestId,
      active: open && initialDefId === BOLT_MANIFEST.definitionId,
      onChoose: openBolt,
    },
    nutMoreItem: {
      id: NUT_MANIFEST.partMoreId,
      label: NUT_MANIFEST.label,
      icon: 'hole',
      tooltip: 'Generate a Metric ISO or SAE nut with live ghost preview',
      testId: NUT_MANIFEST.partMoreTestId,
      active: open && initialDefId === NUT_MANIFEST.definitionId,
      onChoose: openNut,
    },
  };
}

function useParamAddonAnimation(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly onClosePanel: () => void;
  readonly onStartBoxPreview?:
    ((motion: MotionProjectData, title: string) => Promise<void> | void) | undefined;
}) {
  const { runtime, doc, showToast, onClosePanel, onStartBoxPreview } = deps;
  const [animatingInstanceId, setAnimatingInstanceId] = useState<NodeId | null>(null);
  const pendingAnimateIdRef = useRef<NodeId | null>(null);

  const launchPreviewForInstance = useCallback(
    async (inst: ParametricObjectInstance): Promise<boolean> => {
      if (!onStartBoxPreview) return false;
      const addon = await import('../../../features/param-addon/src/index');
      const rig = addon.buildRuggedBoxMotionRig(doc, inst);
      if (!rig) return false;
      pendingAnimateIdRef.current = null;
      setAnimatingInstanceId(inst.id);
      await onStartBoxPreview(rig, inst.name);
      onClosePanel();
      showToast(`Animating ${inst.name} (preview only · geometry unchanged)`);
      return true;
    },
    [doc, onClosePanel, onStartBoxPreview, showToast],
  );

  const onAnimateInstance = useCallback(
    (inst: ParametricObjectInstance) => {
      pendingAnimateIdRef.current = inst.id;
      void launchPreviewForInstance(inst).then((started) => {
        if (!started) showToast('Waiting for box geometry rebuild to start animation…');
      });
    },
    [launchPreviewForInstance, showToast],
  );

  const onAnimatePlan = useCallback(
    (plan: ApplyParametricObjectInput, editingInstanceId: NodeId | null) => {
      const existing = editingInstanceId
        ? (doc.parametricObjects ?? []).find((item) => item.id === editingInstanceId)
        : undefined;
      if (existing) {
        onAnimateInstance(existing);
        return;
      }
      pendingAnimateIdRef.current = plan.instanceId;
      runtime.store.dispatch(applyParametricObjectCommand(plan));
      showToast(`Generated ${plan.name} · starting animation preview…`);
    },
    [doc.parametricObjects, onAnimateInstance, runtime.store, showToast],
  );

  useEffect(() => {
    const pendingId = pendingAnimateIdRef.current;
    if (!pendingId) return;
    const inst = (doc.parametricObjects ?? []).find((item) => item.id === pendingId);
    if (inst) void launchPreviewForInstance(inst);
  }, [doc, launchPreviewForInstance]);

  return { animatingInstanceId, onAnimateInstance, onAnimatePlan };
}

function renderParamAddonChrome(args: {
  readonly enabled: boolean;
  readonly open: boolean;
  readonly componentId: NodeId;
  readonly doc: ProjectDocument;
  readonly initialDefId: string | null;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly projectWorldToScreen: (pt: Vec3) => {
    readonly x: number;
    readonly y: number;
    readonly visible: boolean;
  } | null;
  readonly animatingInstanceId: NodeId | null;
  readonly onAnimateInstance: ((inst: ParametricObjectInstance) => void) | undefined;
  readonly onAnimatePlan:
    ((plan: ApplyParametricObjectInput, editingInstanceId: NodeId | null) => void) | undefined;
  readonly onApplyPlan: (plan: ApplyParametricObjectInput, isEdit: boolean) => void;
  readonly onPreviewPlanChange: (plan: ApplyParametricObjectInput | null) => void;
  readonly onRemoveInstance: (instanceId: NodeId, deleteGeometry: boolean) => void;
  readonly onChangeDisplayUnit: (unit: DisplayUnit) => void;
  readonly onClose: () => void;
}): ReactNode {
  if (!args.enabled || !args.open) return null;
  return (
    <Suspense fallback={null}>
      <LazyParamAddonPanel
        componentId={args.componentId}
        instances={args.doc.parametricObjects ?? []}
        initialDefinitionId={args.initialDefId}
        displayUnit={args.doc.units.displayUnit}
        viewport={args.viewport}
        projectWorldToScreen={args.projectWorldToScreen}
        onChangeDisplayUnit={args.onChangeDisplayUnit}
        animatingInstanceId={args.animatingInstanceId}
        onAnimateInstance={args.onAnimateInstance}
        onAnimatePlan={args.onAnimatePlan}
        onApplyPlan={args.onApplyPlan}
        onPreviewPlanChange={args.onPreviewPlanChange}
        onRemoveInstance={args.onRemoveInstance}
        onClose={args.onClose}
      />
    </Suspense>
  );
}

function useParamAddonGhostPreview(runtime: AppRuntime, open: boolean) {
  const ownedRef = useRef(false);
  const seqRef = useRef(0);
  const openRef = useRef(open);
  openRef.current = open;

  const clearGhost = useCallback(() => {
    seqRef.current += 1;
    if (ownedRef.current) {
      ownedRef.current = false;
      runtime.model.externalToolPreview.set(null);
    }
  }, [runtime]);

  const onPreviewPlanChange = useCallback(
    (plan: ApplyParametricObjectInput | null) => {
      if (!openRef.current || !plan) {
        clearGhost();
        return;
      }
      const seq = (seqRef.current += 1);
      void import('../../../features/param-addon/src/index').then((addon) => {
        if (seq !== seqRef.current || !openRef.current) return;
        const meshes = addon.buildParametricGhostMeshes(plan);
        if (meshes.length === 0) {
          clearGhost();
          return;
        }
        ownedRef.current = true;
        runtime.model.externalToolPreview.set({
          editingFeatureId: null,
          tone: 'add',
          meshes: meshes.map((mesh) => ({ mesh })),
        });
      });
    },
    [clearGhost, runtime],
  );

  useEffect(() => {
    if (!open) clearGhost();
  }, [clearGhost, open]);

  useEffect(
    () => () => {
      clearGhost();
    },
    [clearGhost],
  );

  return { clearGhost, onPreviewPlanChange };
}

function useParamAddonMutations(
  runtime: AppRuntime,
  closePanel: () => void,
  clearGhost: () => void,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
) {
  const onApplyPlan = useCallback(
    (plan: ApplyParametricObjectInput, isEdit: boolean) => {
      clearGhost();
      runtime.store.dispatch(applyParametricObjectCommand(plan));
      closePanel();
      showToast(isEdit ? `Updated ${plan.name}` : `Generated ${plan.name}`);
    },
    [clearGhost, closePanel, runtime, showToast],
  );

  const onRemoveInstance = useCallback(
    (instanceId: NodeId, deleteGeometry: boolean) => {
      runtime.store.dispatch(removeParametricObjectCommand(instanceId, deleteGeometry));
      showToast('Removed parametric object');
    },
    [runtime, showToast],
  );

  return { onApplyPlan, onRemoveInstance };
}

function dispatchDisplayUnit(runtime: AppRuntime, unit: DisplayUnit): void {
  if (runtime.store.getDocument().units.displayUnit !== unit) {
    runtime.store.dispatch(setDisplayUnitCommand(unit));
  }
}

function useAddonPanelOpeners() {
  const [open, setOpen] = useState(false);
  const [initialDefId, setInitialDefId] = useState<string | null>(null);

  const openPanel = useCallback((definitionId?: string) => {
    if (!isFeatureEnabled('paramAddon')) return;
    setInitialDefId(definitionId ?? null);
    setOpen(true);
  }, []);

  const openBolt = useCallback(() => {
    openPanel(BOLT_MANIFEST.definitionId);
  }, [openPanel]);

  const openNut = useCallback(() => {
    openPanel(NUT_MANIFEST.definitionId);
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

  return { open, initialDefId, openPanel, openBolt, openNut, closePanel, cancel };
}

function useWorldToScreenProjector(
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
) {
  return useCallback(
    (worldMm: Vec3) => {
      const worldView = getLoadedWorldView();
      return worldView ? worldView.projectWorldToScreen(worldMm, camera, viewport) : null;
    },
    [camera, viewport],
  );
}

/** Lazy controller session + Part `More` descriptor for Parametric Objects Addon. */
export function useParamAddonSession(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly onStartBoxPreview?:
    ((motion: MotionProjectData, title: string) => Promise<void> | void) | undefined;
}) {
  const { runtime, doc, camera, viewport, showToast, onStartBoxPreview } = deps;
  const projectWorldToScreen = useWorldToScreenProjector(camera, viewport);
  const { open, initialDefId, openPanel, openBolt, openNut, closePanel, cancel } =
    useAddonPanelOpeners();
  const { clearGhost, onPreviewPlanChange } = useParamAddonGhostPreview(runtime, open);

  const { onApplyPlan, onRemoveInstance } = useParamAddonMutations(
    runtime,
    closePanel,
    clearGhost,
    showToast,
  );

  const anim = useParamAddonAnimation({
    runtime,
    doc,
    showToast,
    onClosePanel: closePanel,
    onStartBoxPreview,
  });
  const enabled = isFeatureEnabled('paramAddon');
  const { partMoreItem, boltMoreItem, nutMoreItem } = useMemo(
    () =>
      buildAddonFlyoutItems(
        enabled,
        open,
        initialDefId,
        () => {
          openPanel();
        },
        openBolt,
        openNut,
      ),
    [enabled, initialDefId, open, openBolt, openNut, openPanel],
  );

  const panelChrome = renderParamAddonChrome({
    enabled,
    open,
    componentId: doc.activeComponentId,
    doc,
    initialDefId,
    viewport,
    projectWorldToScreen,
    animatingInstanceId: anim.animatingInstanceId,
    onAnimateInstance: onStartBoxPreview ? anim.onAnimateInstance : undefined,
    onAnimatePlan: onStartBoxPreview ? anim.onAnimatePlan : undefined,
    onApplyPlan,
    onPreviewPlanChange,
    onRemoveInstance,
    onChangeDisplayUnit: (unit) => {
      dispatchDisplayUnit(runtime, unit);
    },
    onClose: closePanel,
  });

  return {
    open,
    openPanel,
    openBolt,
    openNut,
    openBoltTool: openBolt,
    closePanel,
    cancel,
    onAnimateInstance: onStartBoxPreview ? anim.onAnimateInstance : undefined,
    partMoreItem,
    boltMoreItem,
    nutMoreItem,
    panelChrome,
  };
}

export type ParamAddonSession = ReturnType<typeof useParamAddonSession>;
