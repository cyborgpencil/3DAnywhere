import { useEffect, useRef, useState } from 'react';
import {
  createDefaultCamera,
  getSketchNode,
  isFeatureEnabled,
  type NodeId,
  type ProjectWorkspace,
} from '@3da/core';
import type { SelectionBarMode } from '@3da/ui';
import type { CubeFace } from '../../../features/view-cube/src/index';
import { getModeManifest } from '../modes/registry';
import { bodyRefsFor } from './captureWorkspace';
import { applyToolPanelDraft, hasToolPanelAdapter, reopenToolPanel } from './toolPanelState';
import { toolPanelAdaptersFor, type WorkspacePersistenceDeps } from './workspaceDeps';

/** Restore steps that need a later render (lazy tools, kernel-built bodies). */
export type DeferredRestore = {
  readonly docId: NodeId;
  readonly workspace: ProjectWorkspace;
  readonly startedAt: number;
};

/** Give up on steps still waiting (for example a body that no longer builds) after this. */
export const RESTORE_DEADLINE_MS = 20_000;

const LEVELS: readonly SelectionBarMode[] = ['auto', 'body', 'vertex', 'edge', 'face'];
const FACES: readonly CubeFace[] = ['top', 'bottom', 'front', 'back', 'left', 'right'];

function restoreSketchState(deps: WorkspacePersistenceDeps, ws: ProjectWorkspace): void {
  const { runtime } = deps;
  const doc = runtime.store.getDocument();
  const sketch = doc.activeSketchId !== null ? getSketchNode(doc, doc.activeSketchId) : undefined;
  if (!sketch) return;
  const tool = ws.sketchTool;
  if (tool && runtime.registry.get(tool.id)) {
    deps.switchSketchTool(tool.id);
    for (const [key, value] of Object.entries(tool.lockedParams)) {
      runtime.toolManager.setParam(key, value);
    }
  }
  const ids = ws.selection.sketchEntityIds.filter((id) => sketch.entities[id] !== undefined);
  if (ids.length > 0) runtime.sketchSelection.replace(ids);
}

function cancelOpenPanels(deps: WorkspacePersistenceDeps): void {
  const { modelUi, split, move, artwork } = deps;
  modelUi.cancelExtrude();
  modelUi.cancelRevolve();
  modelUi.hole.cancelDraft();
  modelUi.fillet.cancelDraft();
  modelUi.booleanSession.cancelBoolean();
  modelUi.moveGizmo.cancelMove();
  split.cancelSplit();
  deps.pattern?.cancelPattern();
  move.cancel();
  artwork.cancelAll();
  deps.projectImages?.cancel();
}

/** Steps that apply at once: mode, panels, selection level and the sketch tool. */
export function applyImmediateRestore(deps: WorkspacePersistenceDeps, ws: ProjectWorkspace): void {
  const { runtime, modelUi, outliner } = deps;
  const doc = runtime.store.getDocument();
  cancelOpenPanels(deps);
  runtime.modeHost.cancelActive();
  runtime.modeHost.restoreModeStates(ws.modeStates);
  runtime.measureTwoPoint.restore(ws.measurements);
  runtime.toolManager.deactivate({ force: 'discard' });
  runtime.sketchSelection.clear();
  modelUi.setSelectedSolids(() => []);
  runtime.modeView.reset();
  if (ws.navigation && isFeatureEnabled('navigationPresets')) {
    runtime.setNavigationPrefs(ws.navigation);
  }
  // The document's active sketch decides the mode; the saved mode only agrees with it.
  modelUi.setAppMode(doc.activeSketchId !== null ? 'sketch' : 'model');
  const nodeId = ws.selection.outlinerNodeId;
  outliner.restore({
    open: ws.panels.outliner,
    docked: ws.panels.outlinerDocked,
    selectedNodeId: nodeId !== null && doc.nodes[nodeId] ? nodeId : null,
  });
  deps.setOpenMenu(ws.panels.features ? 'features' : 'none');
  const level = LEVELS.find((item) => item === ws.selection.level);
  if (level && level !== modelUi.selectMode) modelUi.onSelectMode(level);
  if (ws.selection.xray !== modelUi.xray) modelUi.onToggleXray();
  restoreSketchState(deps, ws);
}

function applyView(deps: WorkspacePersistenceDeps, ws: ProjectWorkspace): void {
  const { runtime } = deps;
  runtime.store.setCamera(ws.camera ?? createDefaultCamera());
  const face = FACES.find((item) => item === ws.viewLock) ?? null;
  runtime.setLockedFace(face);
  const doc = runtime.store.getDocument();
  for (const id of ws.ghostedIds) {
    if (doc.nodes[id]) runtime.modeView.setShown(id, true);
  }
}

type Progress = { view: boolean; panelOpened: boolean; panelDone: boolean; bodiesDone: boolean };

const SKETCH_PANELS: ReadonlySet<string> = new Set(
  getModeManifest('sketch')?.panelTools ?? [
    'offset',
    'hatch',
    'stroke-outline',
    'combine-regions',
    'project',
  ],
);

function stepPanel(deps: WorkspacePersistenceDeps, ws: ProjectWorkspace, p: Progress): void {
  const panel = ws.toolPanel;
  if (!panel) {
    p.panelDone = true;
    return;
  }
  const adapters = toolPanelAdaptersFor(deps);
  if (!hasToolPanelAdapter(adapters, panel.tool)) {
    p.panelDone = true;
    deps.showToast('Reopened in Select mode.');
    return;
  }
  const inSketch = deps.runtime.store.getDocument().activeSketchId !== null;
  if (
    panel.tool !== 'move' &&
    panel.tool !== 'image-place' &&
    panel.tool !== 'image-scale' &&
    inSketch !== SKETCH_PANELS.has(panel.tool)
  ) {
    p.panelDone = true;
    return;
  }
  if (!p.panelOpened) {
    p.panelOpened = true;
    if (!reopenToolPanel(adapters, panel, deps.modelUi.timeline.features)) p.panelDone = true;
    return;
  }
  p.panelDone = applyToolPanelDraft(adapters, panel);
}

function stepBodies(deps: WorkspacePersistenceDeps, ws: ProjectWorkspace, p: Progress): void {
  const ids = ws.selection.bodyFeatureIds;
  const refs = bodyRefsFor(ids, deps.modelUi.solids);
  if (refs.length < ids.length) return;
  if (refs.length > 0) deps.modelUi.setSelectedSolids(() => refs);
  p.bodiesDone = true;
}

/**
 * Runs the deferred steps on each render until they are done or the deadline passes, then
 * clears the pending restore. Returns true while a restore is still running.
 */
export function useDeferredRestore(
  deps: WorkspacePersistenceDeps,
  deferred: DeferredRestore | null,
  setDeferred: (next: DeferredRestore | null) => void,
): boolean {
  const progressRef = useRef<Progress | null>(null);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (deferred === null) return undefined;
    const timer = setTimeout(() => {
      setTick((value) => value + 1);
    }, RESTORE_DEADLINE_MS + 50);
    return () => {
      clearTimeout(timer);
    };
  }, [deferred]);
  useEffect(() => {
    if (deferred === null) return;
    const finish = (): void => {
      progressRef.current = null;
      setDeferred(null);
      deps.runtime.workspace.clearPending();
    };
    if (deferred.docId !== deps.rt.doc.id) {
      finish();
      return;
    }
    const p = (progressRef.current ??= {
      view: false,
      panelOpened: false,
      panelDone: false,
      bodiesDone: false,
    });
    if (!p.view) {
      p.view = true;
      applyView(deps, deferred.workspace);
    }
    if (!p.bodiesDone) stepBodies(deps, deferred.workspace, p);
    if (p.bodiesDone && !p.panelDone) stepPanel(deps, deferred.workspace, p);
    const late = Date.now() - deferred.startedAt > RESTORE_DEADLINE_MS;
    if ((p.panelDone && p.bodiesDone) || late) finish();
  });
  return deferred !== null;
}
