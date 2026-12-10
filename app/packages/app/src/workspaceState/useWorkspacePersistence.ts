import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  createDefaultWorkspace,
  isFeatureEnabled,
  parseWorkspace,
  type ProjectWorkspace,
} from '@3da/core';
import type { AppRuntime } from '../runtime';
import { captureWorkspace } from './captureWorkspace';
import { captureToolPanel } from './toolPanelState';
import { toolPanelAdaptersFor, type WorkspacePersistenceDeps } from './workspaceDeps';
import {
  applyImmediateRestore,
  useDeferredRestore,
  type DeferredRestore,
} from './workspaceRestore';

function useCurrentWorkspace(deps: WorkspacePersistenceDeps): ProjectWorkspace {
  const {
    runtime,
    rt,
    modelUi,
    outliner,
    split,
    pattern,
    solidTools,
    move,
    artwork,
    projectImages,
    machineExportOpen,
    uiMode,
    openMenu,
  } = deps;
  const modeView = useSyncExternalStore(runtime.modeView.subscribe, runtime.modeView.getSnapshot);
  const measurements = useSyncExternalStore(
    runtime.measureTwoPoint.subscribe,
    runtime.measureTwoPoint.getSavedItems,
  );
  const capturedPanel = captureToolPanel(
    toolPanelAdaptersFor({
      modelUi,
      split,
      pattern,
      solidTools,
      move,
      artwork,
      projectImages,
      extraToolPanelAdapters: runtime.toolPanelRegistry.collect(),
    }),
  );
  const toolPanel =
    capturedPanel ??
    (machineExportOpen ? { tool: 'export-machine', draft: null, editingFeatureId: null } : null);
  const workspace = captureWorkspace({
    doc: rt.doc,
    uiMode,
    activeToolId: rt.toolSnapshot.activeToolId,
    paramValues: rt.toolSnapshot.paramValues,
    toolPanel,
    modeStates: runtime.modeHost.snapshotModeStates(),
    outliner: {
      open: outliner.open,
      docked: outliner.docked,
      selectedNodeId: outliner.selectedNodeId,
    },
    featuresOpen: openMenu === 'features',
    camera: rt.camera,
    viewLock: rt.lockedFace,
    selectMode: modelUi.selectMode,
    xray: modelUi.xray,
    selectedSolids: modelUi.selectedSolids,
    solids: modelUi.solids,
    sketchEntityIds: rt.sketchSelection.entityIds,
    ghostedIds: modeView.shown,
    measurements,
    navigation: isFeatureEnabled('navigationPresets') ? runtime.getNavigationPrefs() : undefined,
  });
  // A new object only when the JSON changes, so effects keyed on it run once per change.
  const key = JSON.stringify(workspace);
  return useMemo(() => parseWorkspace(JSON.parse(key)) ?? createDefaultWorkspace(), [key]);
}

/**
 * The workspace section (schema 2): reports every change for autosave, lets snapshots and
 * exports capture it, and applies a saved workspace when a project is opened.
 */
export function useWorkspacePersistence(
  runtime: AppRuntime,
  rt: WorkspacePersistenceDeps['rt'],
  ws: Pick<
    WorkspacePersistenceDeps,
    | 'modelUi'
    | 'outliner'
    | 'split'
    | 'pattern'
    | 'solidTools'
    | 'move'
    | 'artwork'
    | 'projectImages'
    | 'uiMode'
  > & { readonly machineExport: { readonly open: boolean } },
  ui: Pick<WorkspacePersistenceDeps, 'openMenu' | 'setOpenMenu'> & {
    readonly handlers: { readonly requestLeaveOrSwitch: (toolId: string | null) => void };
  },
  showToast: WorkspacePersistenceDeps['showToast'],
): void {
  const deps: WorkspacePersistenceDeps = {
    runtime,
    rt,
    modelUi: ws.modelUi,
    outliner: ws.outliner,
    split: ws.split,
    pattern: ws.pattern,
    solidTools: ws.solidTools,
    move: ws.move,
    artwork: ws.artwork,
    projectImages: ws.projectImages,
    machineExportOpen: ws.machineExport.open,
    uiMode: ws.uiMode,
    openMenu: ui.openMenu,
    setOpenMenu: ui.setOpenMenu,
    switchSketchTool: ui.handlers.requestLeaveOrSwitch,
    showToast,
    extraToolPanelAdapters: runtime.toolPanelRegistry.collect(),
  };
  const current = useCurrentWorkspace(deps);
  const currentRef = useRef(current);
  currentRef.current = current;
  const [deferred, setDeferred] = useState<DeferredRestore | null>(null);
  const appliedRef = useRef<object | null>(null);
  const depsRef = useRef(deps);
  depsRef.current = deps;
  const pending = useSyncExternalStore(runtime.workspace.subscribe, runtime.workspace.getPending);
  useEffect(() => {
    runtime.workspace.setCapture(() => currentRef.current);
    return () => {
      runtime.workspace.setCapture(null);
    };
  }, [runtime]);
  useEffect(() => {
    if (pending === null || pending.docId !== rt.doc.id || appliedRef.current === pending) return;
    // The pending restore is cleared only when the deferred steps finish, so nothing
    // half-restored is saved.
    appliedRef.current = pending;
    applyImmediateRestore(depsRef.current, pending.workspace);
    setDeferred({ docId: pending.docId, workspace: pending.workspace, startedAt: Date.now() });
  }, [pending, rt.doc.id]);
  const restoring = useDeferredRestore(deps, deferred, setDeferred);
  // A project opened without a saved workspace starts with an empty measurement list.
  const lastDocIdRef = useRef(rt.doc.id);
  useEffect(() => {
    if (lastDocIdRef.current === rt.doc.id) return;
    lastDocIdRef.current = rt.doc.id;
    if (runtime.workspace.getPending() === null) runtime.measureTwoPoint.restore(undefined);
  }, [runtime, rt.doc.id]);
  const wasFilesOpenRef = useRef(false);
  useEffect(() => {
    if (wasFilesOpenRef.current && ui.openMenu !== 'files') {
      runtime.workspace.dismissSchemaMigrationNotice(rt.doc.id);
    }
    wasFilesOpenRef.current = ui.openMenu === 'files';
  }, [runtime, rt.doc.id, ui.openMenu]);
  useEffect(() => {
    if (pending !== null || restoring) return;
    runtime.workspace.report(rt.doc.id, current);
  }, [runtime, rt.doc.id, current, pending, restoring]);
}
