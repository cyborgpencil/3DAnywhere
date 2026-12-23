import { useCallback, useEffect, useRef } from 'react';
import {
  setActiveComponentCommand,
  setActiveSketchCommand,
  type DocumentChangeEvent,
  type HistoryEntryMeta,
  type ModeId,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import { defaultIsoCamera } from '../../features/view-cube/src/index';
import type { CamSession } from './cam/useCamSession';
import { jumpCameraTo } from './cameraAnimation';
import type { MaterialsSession } from './materials/useMaterialsSession';
import type { MeshModeSession } from './meshMode/useMeshModeSession';
import type { MotionModeSession } from './motion/useMotionModeSession';
import type { MeasureModeSession } from './measure/useMeasureModeSession';
import type { ElectronicsModeSession } from './electronics/useElectronicsModeSession';
import type { AppRuntime } from './runtime';
import type { ScanModeSession } from './scanMode/useScanModeSession';
import { lookAtActiveSketch } from './sketchViewCubeHandlers';
import type { SvgModeSession } from './svgMode/useSvgModeSession';
import type { useUiOverlayWiring } from './useSketchAppControllerHelpers';

export const MODE_DISPLAY_LABELS: Readonly<Record<ModeId, string>> = {
  sketch: 'Sketch',
  draw: 'Draw',
  part: 'Part',
  mesh: 'Mesh',
  materials: 'Materials',
  svg: 'SVG',
  scan: 'Scan',
  cam: 'CAM',
  motion: 'Motion',
  measure: 'Measure',
  render: 'Render',
  electronics: 'Electronics',
};

export type ActiveModeFlags = {
  readonly baseUiMode: 'sketch' | 'part';
  readonly camActive: boolean;
  readonly materialsActive: boolean;
  readonly meshActive: boolean;
  readonly svgActive: boolean;
  readonly scanActive: boolean;
  readonly motionActive: boolean;
  readonly measureActive: boolean;
  readonly electronicsActive?: boolean | undefined;
};

/** Resolves the single currently active workspace ModeId from controller state. */
export function resolveActiveModeId(flags: ActiveModeFlags): ModeId {
  if (flags.camActive) return 'cam';
  if (flags.materialsActive) return 'materials';
  if (flags.meshActive) return 'mesh';
  if (flags.svgActive) return 'svg';
  if (flags.scanActive) return 'scan';
  if (flags.motionActive) return 'motion';
  if (flags.measureActive) return 'measure';
  if (flags.electronicsActive) return 'electronics';
  return flags.baseUiMode;
}

/** Stamps originating ModeId and sketch/component context onto a committed history entry. */
export function buildHistoryEntryMeta(
  activeMode: ModeId,
  context: {
    readonly previousDocument: ProjectDocument;
    readonly nextDocument: ProjectDocument;
  },
): HistoryEntryMeta {
  const { previousDocument, nextDocument } = context;
  const createdAndEnteredSketch =
    nextDocument.activeSketchId !== null &&
    previousDocument.activeSketchId === null &&
    nextDocument.nodes[nextDocument.activeSketchId]?.kind === 'sketch';
  if (createdAndEnteredSketch) {
    return {
      modeId: 'sketch',
      beforeModeId: activeMode,
      activeSketchId: nextDocument.activeSketchId,
      activeComponentId: nextDocument.activeComponentId,
    };
  }
  const activeSketchId =
    activeMode === 'sketch' || activeMode === 'draw' || activeMode === 'svg'
      ? (nextDocument.activeSketchId ?? previousDocument.activeSketchId)
      : null;
  return {
    modeId: activeMode,
    beforeModeId: activeMode,
    activeSketchId,
    activeComponentId: nextDocument.activeComponentId,
  };
}

export type ResolvedHistoryTarget = {
  readonly modeId: ModeId;
  readonly activeSketchId: NodeId | null;
  readonly activeComponentId: NodeId;
};

function isValidSketch(
  doc: ProjectDocument,
  sketchId: NodeId | null | undefined,
): sketchId is NodeId {
  return typeof sketchId === 'string' && doc.nodes[sketchId]?.kind === 'sketch';
}

function resolveValidComponentId(doc: ProjectDocument, preferred: NodeId | undefined): NodeId {
  if (preferred && doc.nodes[preferred]?.kind === 'component') return preferred;
  return doc.activeComponentId;
}

/** Resolves the target mode, active sketch, and active component after an undo or redo step. */
export function resolveHistoryTarget(event: DocumentChangeEvent): ResolvedHistoryTarget | null {
  if (event.source !== 'undo' && event.source !== 'redo') return null;
  const meta = event.meta;
  if (!meta?.modeId) return null;

  const doc = event.document;
  const activeComponentId = resolveValidComponentId(doc, meta.activeComponentId);

  if (event.source === 'undo') {
    const prevSketchId = event.previousDocument.activeSketchId;
    const undoneCreatedSketch = prevSketchId !== null && doc.nodes[prevSketchId]?.kind !== 'sketch';
    if (undoneCreatedSketch) {
      if (isValidSketch(doc, doc.activeSketchId)) {
        return {
          modeId: meta.beforeModeId === 'svg' ? 'svg' : 'sketch',
          activeSketchId: doc.activeSketchId,
          activeComponentId,
        };
      }
      const fallbackMode =
        meta.beforeModeId && meta.beforeModeId !== 'sketch' ? meta.beforeModeId : 'part';
      return { modeId: fallbackMode, activeSketchId: null, activeComponentId };
    }
  }

  if (meta.modeId === 'sketch' || meta.modeId === 'draw') {
    const candidate = isValidSketch(doc, meta.activeSketchId)
      ? meta.activeSketchId
      : isValidSketch(doc, doc.activeSketchId)
        ? doc.activeSketchId
        : null;
    if (candidate !== null) {
      return { modeId: meta.modeId, activeSketchId: candidate, activeComponentId };
    }
    const fallbackMode =
      meta.beforeModeId && meta.beforeModeId !== 'sketch' && meta.beforeModeId !== 'draw'
        ? meta.beforeModeId
        : 'part';
    return { modeId: fallbackMode, activeSketchId: null, activeComponentId };
  }

  if (meta.modeId === 'svg') {
    const candidate = isValidSketch(doc, meta.activeSketchId)
      ? meta.activeSketchId
      : isValidSketch(doc, doc.activeSketchId)
        ? doc.activeSketchId
        : null;
    return { modeId: 'svg', activeSketchId: candidate, activeComponentId };
  }

  return { modeId: meta.modeId, activeSketchId: null, activeComponentId };
}

export type GlobalUndoCoordinatorDeps = {
  readonly runtime: AppRuntime;
  readonly ui: ReturnType<typeof useUiOverlayWiring>;
  readonly ws: {
    readonly uiMode: 'sketch' | 'part';
    readonly modelUi: {
      readonly setAppMode: (mode: 'sketch' | '3d-view' | 'model') => void;
      readonly cancelExtrude: () => void;
      readonly cancelRevolve: () => void;
      readonly booleanSession: { readonly cancelBoolean: () => void };
      readonly hole: { readonly cancelDraft: () => void };
      readonly fillet: { readonly cancelDraft: () => void };
      readonly bridge: { readonly cancelDraft: () => void };
      readonly moveGizmo: { readonly cancelMove: () => void };
    };
    readonly move: { readonly cancel: () => boolean };
    readonly split: { readonly cancelSplit: () => boolean };
    readonly pattern: { readonly cancelPattern: () => boolean };
    readonly solidTools: { readonly cancel: () => boolean };
    readonly construct: { readonly cancel: () => boolean };
    readonly paramAddon: { readonly cancel: () => boolean };
    readonly artwork: { readonly cancelAll: () => boolean };
    readonly trace: { readonly cancelTrace: () => boolean };
    readonly projectImages: { readonly cancel: () => boolean };
    readonly step2: {
      readonly cancelEditDimension: () => void;
      readonly clearSelection: () => void;
    };
  };
  readonly cam: CamSession;
  readonly materials: MaterialsSession;
  readonly meshMode: MeshModeSession;
  readonly svgMode: SvgModeSession;
  readonly scanMode: ScanModeSession;
  readonly motionMode: MotionModeSession;
  readonly measureMode: MeasureModeSession;
  readonly electronicsMode?: ElectronicsModeSession | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly clearToast: () => void;
};

function isSketchLikeMode(mode: ModeId): boolean {
  return mode === 'sketch' || mode === 'draw' || mode === 'svg';
}

function cancelOpenOverlays(deps: GlobalUndoCoordinatorDeps): void {
  const { runtime, ui, ws } = deps;
  ui.setOpenMenu('none');
  ui.setPendingLeave(null);
  ui.pad.clearPad();
  runtime.idleNodeController.dismissPendingBlockedFix();
  ws.step2.cancelEditDimension();
  ws.step2.clearSelection();
  ws.modelUi.cancelExtrude();
  ws.modelUi.cancelRevolve();
  ws.modelUi.booleanSession.cancelBoolean();
  ws.modelUi.hole.cancelDraft();
  ws.modelUi.fillet.cancelDraft();
  ws.modelUi.bridge.cancelDraft();
  ws.modelUi.moveGizmo.cancelMove();
  ws.move.cancel();
  ws.split.cancelSplit();
  ws.pattern.cancelPattern();
  ws.solidTools.cancel();
  ws.construct.cancel();
  ws.paramAddon.cancel();
  ws.artwork.cancelAll();
  ws.trace.cancelTrace();
  ws.projectImages.cancel();
  ui.aux.cancel();
  ui.partMeasure.cancel();
  ui.partAlign.cancel();
  ui.sketchAlign.cancel();
}

function enterSecondaryMode(deps: GlobalUndoCoordinatorDeps, modeId: ModeId): void {
  if (modeId === 'cam') void deps.cam.enter();
  else if (modeId === 'materials') void deps.materials.enter();
  else if (modeId === 'mesh') void deps.meshMode.enter();
  else if (modeId === 'scan') void deps.scanMode.enter();
  else if (modeId === 'motion') void deps.motionMode.enter();
  else if (modeId === 'measure') void deps.measureMode.enter();
  else if (modeId === 'electronics') void deps.electronicsMode?.enter();
  else if (modeId === 'svg') void deps.svgMode.enter();
}

function applyModeTransitionAfterHistory(
  deps: GlobalUndoCoordinatorDeps,
  currentMode: ModeId,
  target: ResolvedHistoryTarget,
  event: DocumentChangeEvent,
): void {
  const { runtime, ws } = deps;
  const doc = event.document;
  if (target.activeComponentId !== doc.activeComponentId) {
    runtime.store.applyTransient(setActiveComponentCommand(target.activeComponentId));
  }

  const targetSketch = target.activeSketchId;
  const sketchChanged = doc.activeSketchId !== targetSketch;
  const modeChanged = currentMode !== target.modeId;
  if (!modeChanged && !sketchChanged) return;

  cancelOpenOverlays(deps);
  if ((target.modeId !== 'sketch' && target.modeId !== 'draw') || sketchChanged) {
    runtime.toolManager.deactivate({ force: 'discard' });
  }
  runtime.modeHost.cancelActive(target.modeId);

  if (target.modeId === 'sketch' || target.modeId === 'draw') {
    if (runtime.store.getDocument().activeSketchId !== targetSketch) {
      runtime.store.applyTransient(setActiveSketchCommand(targetSketch));
    }
    runtime.setLockedFace(null);
    ws.modelUi.setAppMode('sketch');
    if (!isSketchLikeMode(currentMode) || sketchChanged) {
      lookAtActiveSketch(runtime);
    }
  } else if (target.modeId === 'svg') {
    if (targetSketch && runtime.store.getDocument().activeSketchId !== targetSketch) {
      runtime.store.applyTransient(setActiveSketchCommand(targetSketch));
    }
    ws.modelUi.setAppMode('sketch');
    if (!deps.svgMode.active) void deps.svgMode.enter();
  } else {
    if (runtime.store.getDocument().activeSketchId !== null) {
      runtime.store.applyTransient(setActiveSketchCommand(null));
    }
    ws.modelUi.setAppMode('model');
    if (isSketchLikeMode(currentMode)) {
      jumpCameraTo(runtime, defaultIsoCamera(runtime.store.getCamera()));
    }
    if (target.modeId !== 'part') {
      enterSecondaryMode(deps, target.modeId);
    }
  }

  if (modeChanged) {
    const verb = event.source === 'undo' ? 'Undid' : 'Redid';
    deps.showToast(`${verb} ${event.label} · ${MODE_DISPLAY_LABELS[target.modeId]}`);
  }
}

/** Coordinates global shared Undo/Redo across all workspace modes and tools. */
export function useGlobalUndoCoordinator(deps: GlobalUndoCoordinatorDeps) {
  const currentMode = resolveActiveModeId({
    baseUiMode: deps.ws.uiMode,
    camActive: deps.cam.active,
    materialsActive: deps.materials.active,
    meshActive: deps.meshMode.active,
    svgActive: deps.svgMode.active,
    scanActive: deps.scanMode.active,
    motionActive: deps.motionMode.active,
    measureActive: deps.measureMode.active,
    electronicsActive: Boolean(deps.electronicsMode?.active),
  });
  const activeModeRef = useRef<ModeId>(currentMode);
  activeModeRef.current = currentMode;

  const depsRef = useRef(deps);
  depsRef.current = deps;

  useEffect(() => {
    const { store } = depsRef.current.runtime;
    store.setHistoryMetaProvider((ctx) => buildHistoryEntryMeta(activeModeRef.current, ctx));
    const unsub = store.on('change', (event) => {
      if (event.source !== 'undo' && event.source !== 'redo') return;
      const target = resolveHistoryTarget(event);
      if (!target) return;
      const prevMode = activeModeRef.current;
      activeModeRef.current = target.modeId;
      applyModeTransitionAfterHistory(depsRef.current, prevMode, target, event);
    });
    return () => {
      unsub();
      store.setHistoryMetaProvider(null);
    };
  }, [deps.runtime]);

  const performGlobalUndo = useCallback(() => {
    const d = depsRef.current;
    d.clearToast();
    const snap = d.runtime.store.getHistorySnapshot();
    if (snap.sessionCanUndo) {
      d.ui.pad.clearPad();
      d.runtime.toolManager.stepBack();
      return;
    }
    if (!snap.canUndo) return;
    cancelOpenOverlays(d);
    d.runtime.toolManager.stepBack();
  }, []);

  const performGlobalRedo = useCallback(() => {
    const d = depsRef.current;
    d.clearToast();
    const snap = d.runtime.store.getHistorySnapshot();
    if (snap.sessionCanRedo) {
      d.ui.pad.clearPad();
      d.runtime.toolManager.stepForward();
      return;
    }
    if (!snap.canRedo) return;
    cancelOpenOverlays(d);
    d.runtime.toolManager.stepForward();
  }, []);

  return { performGlobalUndo, performGlobalRedo };
}
