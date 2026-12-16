import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  removeParametricObjectCommand,
  setDisplayUnitCommand,
  type ApplyParametricObjectInput,
  type Command,
  type DisplayUnit,
  type FeatureHostContext,
  type MotionProjectData,
  type NodeId,
  type ParametricObjectInstance,
  type ProjectDocument,
  type WorldSolidMeshData,
} from '@3da/core';
import type { RailFlyoutItem } from '@3da/ui';
import { BOLT_MANIFEST, NUT_MANIFEST, PARAM_ADDON_MANIFEST } from './manifest';
import type { ParametricGhostPreviewData } from './parametricGhostMesh';

export type ParametricGhostMeta = {
  readonly revision: number;
  readonly fingerprint: string;
  readonly addTriangles: number;
  readonly cutTriangles: number;
};

export type ParamAddonModuleShape = {
  readonly applyParametricObjectCommand: (input: ApplyParametricObjectInput) => Command;
  readonly buildRuggedBoxMotionRig: (
    doc: ProjectDocument,
    inst: ParametricObjectInstance,
  ) => MotionProjectData | null;
  readonly buildParametricGhostMeshes: (
    plan: ApplyParametricObjectInput,
  ) => readonly WorldSolidMeshData[];
  readonly buildParametricGhostPreview?:
    | ((plan: ApplyParametricObjectInput | null | undefined) => ParametricGhostPreviewData)
    | undefined;
};

function buildAddonFlyoutItems(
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

function useParamAddonAnimation<TMod extends ParamAddonModuleShape>(deps: {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly loadModule: () => Promise<TMod>;
  readonly onClosePanel: () => void;
  readonly onStartBoxPreview?:
    ((motion: MotionProjectData, title: string) => Promise<void> | void) | undefined;
}) {
  const { host, doc, loadModule, onClosePanel, onStartBoxPreview } = deps;
  const [animatingInstanceId, setAnimatingInstanceId] = useState<NodeId | null>(null);
  const pendingAnimateIdRef = useRef<NodeId | null>(null);

  const launchPreviewForInstance = useCallback(
    async (inst: ParametricObjectInstance): Promise<boolean> => {
      if (!onStartBoxPreview) return false;
      const addon = await loadModule();
      const rig = addon.buildRuggedBoxMotionRig(doc, inst);
      if (!rig) return false;
      pendingAnimateIdRef.current = null;
      setAnimatingInstanceId(inst.id);
      await onStartBoxPreview(rig, inst.name);
      onClosePanel();
      host.toast.show(`Animating ${inst.name} (preview only · geometry unchanged)`);
      return true;
    },
    [doc, host.toast, loadModule, onClosePanel, onStartBoxPreview],
  );

  const onAnimateInstance = useCallback(
    (inst: ParametricObjectInstance) => {
      pendingAnimateIdRef.current = inst.id;
      void launchPreviewForInstance(inst).then((started) => {
        if (!started) host.toast.show('Waiting for box geometry rebuild to start animation…');
      });
    },
    [host.toast, launchPreviewForInstance],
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
      void loadModule().then((addon) => {
        host.document.store.dispatch(addon.applyParametricObjectCommand(plan));
        host.toast.show(`Generated ${plan.name} · starting animation preview…`);
      });
    },
    [doc.parametricObjects, host.document.store, host.toast, loadModule, onAnimateInstance],
  );

  useEffect(() => {
    const pendingId = pendingAnimateIdRef.current;
    if (!pendingId) return;
    const inst = (doc.parametricObjects ?? []).find((item) => item.id === pendingId);
    if (inst) void launchPreviewForInstance(inst);
  }, [doc, launchPreviewForInstance]);

  return { animatingInstanceId, onAnimateInstance, onAnimatePlan };
}

function resolveGhostPreviewData(
  addon: ParamAddonModuleShape,
  plan: ApplyParametricObjectInput,
  seq: number,
) {
  if (addon.buildParametricGhostPreview) {
    return addon.buildParametricGhostPreview(plan);
  }
  const meshes = addon.buildParametricGhostMeshes(plan);
  const addTriangles = meshes.reduce((sum, m) => sum + m.triangleCount, 0);
  return {
    meshes,
    cutMeshes: [] as readonly WorldSolidMeshData[],
    addTriangles,
    cutTriangles: 0,
    fingerprint: `legacy:${String(seq)}:${String(addTriangles)}`,
  };
}

function useParamAddonGhostPreview<TMod extends ParamAddonModuleShape>(
  host: FeatureHostContext,
  doc: ProjectDocument,
  loadModule: () => Promise<TMod>,
  open: boolean,
) {
  const ownedRef = useRef(false);
  const seqRef = useRef(0);
  const revRef = useRef(0);
  const openRef = useRef(open);
  openRef.current = open;
  const docRef = useRef(doc);
  docRef.current = doc;
  const [ghostMeta, setGhostMeta] = useState<ParametricGhostMeta | null>(null);

  const clearGhost = useCallback(() => {
    seqRef.current += 1;
    setGhostMeta(null);
    if (ownedRef.current) {
      ownedRef.current = false;
      host.viewport.clearExternalToolPreview();
    }
  }, [host.viewport]);

  const onPreviewPlanChange = useCallback(
    (plan: ApplyParametricObjectInput | null) => {
      if (!openRef.current || !plan) {
        clearGhost();
        return;
      }
      const seq = (seqRef.current += 1);
      void loadModule().then((addon) => {
        if (seq !== seqRef.current || !openRef.current) return;
        const preview = resolveGhostPreviewData(addon, plan, seq);
        if (preview.meshes.length === 0 && preview.cutMeshes.length === 0) {
          clearGhost();
          return;
        }
        ownedRef.current = true;
        const editingInstanceId = (docRef.current.parametricObjects ?? []).some(
          (inst) => inst.id === plan.instanceId,
        )
          ? plan.instanceId
          : null;
        host.viewport.setExternalToolPreview({
          editingInstanceId,
          tone: 'add',
          meshes: preview.meshes,
          ...(preview.cutMeshes.length > 0 ? { cutMeshes: preview.cutMeshes } : {}),
        });
        revRef.current += 1;
        setGhostMeta({
          revision: revRef.current,
          fingerprint: preview.fingerprint,
          addTriangles: preview.addTriangles,
          cutTriangles: preview.cutTriangles,
        });
      });
    },
    [clearGhost, host.viewport, loadModule],
  );

  useEffect(() => {
    if (!open) clearGhost();
  }, [clearGhost, open]);

  useEffect(() => {
    return () => {
      clearGhost();
    };
  }, [clearGhost]);

  return { clearGhost, ghostMeta, onPreviewPlanChange };
}

function useAddonPanelOpeners() {
  const [open, setOpen] = useState(false);
  const [initialDefId, setInitialDefId] = useState<string | null>(null);
  const [initialInstanceId, setInitialInstanceId] = useState<NodeId | null>(null);

  const openPanel = useCallback((definitionId?: string, instanceId?: NodeId) => {
    setInitialDefId(definitionId ?? null);
    setInitialInstanceId(instanceId ?? null);
    setOpen(true);
  }, []);

  const closePanel = useCallback(() => {
    setOpen(false);
    setInitialDefId(null);
    setInitialInstanceId(null);
  }, []);

  return {
    open,
    initialDefId,
    initialInstanceId,
    openPanel,
    openBolt: useCallback(() => {
      openPanel(BOLT_MANIFEST.definitionId);
    }, [openPanel]),
    openNut: useCallback(() => {
      openPanel(NUT_MANIFEST.definitionId);
    }, [openPanel]),
    closePanel,
    cancel: useCallback((): boolean => {
      if (!open) return false;
      closePanel();
      return true;
    }, [closePanel, open]),
  };
}

/** Feature-owned Parametric Objects Addon session hook consuming `FeatureHostContext`. */
export function useParamAddonSession<TMod extends ParamAddonModuleShape>(deps: {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly loadModule: () => Promise<TMod>;
  readonly onStartBoxPreview?:
    ((motion: MotionProjectData, title: string) => Promise<void> | void) | undefined;
}) {
  const { host, doc, loadModule, onStartBoxPreview } = deps;
  const openers = useAddonPanelOpeners();
  const { clearGhost, ghostMeta, onPreviewPlanChange } = useParamAddonGhostPreview(
    host,
    doc,
    loadModule,
    openers.open,
  );
  const anim = useParamAddonAnimation({
    host,
    doc,
    loadModule,
    onClosePanel: openers.closePanel,
    onStartBoxPreview,
  });

  const onApplyPlan = useCallback(
    (plan: ApplyParametricObjectInput, isEdit: boolean) => {
      clearGhost();
      void loadModule().then((addon) => {
        host.document.store.dispatch(addon.applyParametricObjectCommand(plan));
        openers.closePanel();
        host.toast.show(isEdit ? `Updated ${plan.name}` : `Generated ${plan.name}`);
      });
    },
    [clearGhost, host.document.store, host.toast, loadModule, openers],
  );

  const onRemoveInstance = useCallback(
    (instanceId: NodeId, deleteGeometry: boolean) => {
      host.document.store.dispatch(removeParametricObjectCommand(instanceId, deleteGeometry));
      host.toast.show('Removed parametric object');
    },
    [host.document.store, host.toast],
  );

  const onChangeDisplayUnit = useCallback(
    (unit: DisplayUnit) => {
      if (host.document.getDocument().units.displayUnit !== unit) {
        host.document.store.dispatch(setDisplayUnitCommand(unit));
      }
    },
    [host.document],
  );

  const flyout = useMemo(
    () =>
      buildAddonFlyoutItems(
        openers.open,
        openers.initialDefId,
        () => {
          openers.openPanel();
        },
        openers.openBolt,
        openers.openNut,
      ),
    [openers],
  );

  return {
    ...openers,
    openBoltTool: openers.openBolt,
    animatingInstanceId: anim.animatingInstanceId,
    onAnimateInstance: onStartBoxPreview ? anim.onAnimateInstance : undefined,
    onAnimatePlan: onStartBoxPreview ? anim.onAnimatePlan : undefined,
    onApplyPlan,
    onRemoveInstance,
    onChangeDisplayUnit,
    onPreviewPlanChange,
    ghostMeta,
    ...flyout,
  };
}
