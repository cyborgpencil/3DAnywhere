import {
  createElement,
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  MAX_BLUEPRINT_BOXES,
  removeBlueprintCommand,
  type DocumentBlueprint,
  type DocumentBlueprintBox,
  type ProjectDocument,
} from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import type { BlueprintsRailProps, LeftRailPartAction } from '@3da/ui';
import type { BlueprintBoxDrawRequest } from '../../../features/blueprints/src/BlueprintSheet';
import { findSolidsForOutlinerRow } from '../outliner/outlinerSelectionSync';
import type { AppRuntime } from '../runtime';
import { createBlueprintActions } from './blueprintActions';
import { createBlueprintCameraBinding, findActiveBlueprint } from './blueprintCameraBinding';
import { registerBlueprintRowHandlers } from './blueprintOutliner';
import {
  getBlueprintUiState,
  patchBlueprintUi,
  pruneBlueprintLiveViews,
  resetBlueprintUi,
  subscribeBlueprintUi,
} from './blueprintUiState';
import { getLoadedBlueprintsFeature } from './blueprintsLoader';
import { LazyBlueprintSheet } from './LazyBlueprintSheet';

export type BlueprintsSession = {
  readonly enabled: boolean;
  readonly open: boolean;
  readonly rail: BlueprintsRailProps | undefined;
  readonly sheet: ReactNode;
};

export type BlueprintsSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly solids: readonly WorldSolidMesh[];
  readonly uiMode: string;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

/** The model meshes a placed box draws (preview and ghost bodies never appear on a sheet). */
export function resolveBlueprintBoxMeshes(
  doc: ProjectDocument,
  solids: readonly WorldSolidMesh[],
  rowId: string,
): readonly WorldSolidMesh['mesh'][] {
  return findSolidsForOutlinerRow(doc, solids, rowId)
    .filter((s) => s.preview !== true && s.ghost !== true)
    .map((s) => s.mesh);
}

function viewKey(v: {
  readonly dir: { x: number; y: number; z: number };
  readonly zoom: number;
}): string {
  return `${v.dir.x.toFixed(4)},${v.dir.y.toFixed(4)},${v.dir.z.toFixed(4)},${v.zoom.toFixed(3)}`;
}

/** Cheap change key so box canvases redraw only when their drawing could differ. */
function drawVersionOf(
  blueprint: DocumentBlueprint | null,
  liveViews: ReturnType<typeof getBlueprintUiState>['liveViews'],
  solids: readonly WorldSolidMesh[],
): string {
  const boxes = (blueprint?.boxes ?? [])
    .map((b) => `${b.id}:${b.modelRowId ?? '-'}:${viewKey(liveViews[b.id] ?? b.view)}`)
    .join('|');
  const meshes = solids.map(
    (s) => `${s.handleId}:${String(s.mesh.meshVersion ?? s.mesh.triangleCount)}`,
  );
  return `${blueprint?.id ?? ''}#${boxes}#${meshes.join(',')}`;
}

function useBlueprintHandlers(
  runtime: AppRuntime,
  actions: ReturnType<typeof createBlueprintActions>,
  camera: ReturnType<typeof createBlueprintCameraBinding>,
  enabled: boolean,
): void {
  useEffect(
    () =>
      registerBlueprintRowHandlers({
        addModel: actions.addModel,
        selectBlueprint: (id) => {
          if (!getBlueprintUiState().open) {
            if (!enabled) {
              patchBlueprintUi({ activeBlueprintId: id, capNotice: false });
              return;
            }
            camera.saveMainCamera();
            patchBlueprintUi({ open: true, activeBlueprintId: id, capNotice: false });
          }
          actions.selectBlueprint(id);
        },
        newBlueprint: () => {
          if (!getBlueprintUiState().open && enabled) {
            camera.saveMainCamera();
            patchBlueprintUi({ open: true, capNotice: false });
          }
          actions.newBlueprint();
        },
        removeBlueprint: (id) => {
          camera.flush();
          runtime.store.dispatch(removeBlueprintCommand(id));
          const ui = getBlueprintUiState();
          if (ui.activeBlueprintId === id)
            patchBlueprintUi({ activeBlueprintId: null, selectedBoxId: null });
        },
      }),
    [runtime, actions, camera, enabled],
  );
}

function railActionsFor(
  actions: ReturnType<typeof createBlueprintActions>,
  closeSheet: () => void,
): readonly LeftRailPartAction[] {
  const base = { disabledReason: '', enabled: true, active: false } as const;
  return [
    {
      ...base,
      id: 'blueprint-new',
      testId: 'rail-blueprint-new',
      label: 'New',
      tooltipLabel: 'New blueprint',
      icon: 'plus',
      onTap: actions.newBlueprint,
    },
    {
      ...base,
      id: 'blueprint-add-box',
      testId: 'rail-blueprint-add-box',
      label: 'Add box',
      tooltipLabel: `Add a model box (up to ${String(MAX_BLUEPRINT_BOXES)})`,
      icon: 'rect',
      onTap: actions.addBox,
    },
    {
      ...base,
      id: 'blueprint-back',
      testId: 'rail-blueprint-back',
      label: 'Back',
      tooltipLabel: 'Back to Part',
      icon: 'undo',
      onTap: closeSheet,
    },
  ];
}

function useBlueprintDrawBox(
  runtime: AppRuntime,
  solidsRef: { readonly current: readonly WorldSolidMesh[] },
): (canvas: HTMLCanvasElement, req: BlueprintBoxDrawRequest) => boolean {
  return useCallback(
    (canvas: HTMLCanvasElement, req: BlueprintBoxDrawRequest): boolean => {
      const d = runtime.store.getDocument();
      const state = getBlueprintUiState();
      const box = findActiveBlueprint(d, state.activeBlueprintId)?.boxes.find(
        (b) => b.id === req.boxId,
      );
      if (!box?.modelRowId) return false;
      const meshes = resolveBlueprintBoxMeshes(d, solidsRef.current, box.modelRowId);
      const drawFn = getLoadedBlueprintsFeature()?.drawBlueprintLineDrawing;
      if (!drawFn) return false;
      return drawFn(canvas, {
        meshes,
        view: state.liveViews[box.id] ?? box.view,
        widthPx: req.widthPx,
        heightPx: req.heightPx,
      });
    },
    [runtime, solidsRef],
  );
}

function useBlueprintLifecycle(
  docId: string,
  open: boolean,
  uiOpen: boolean,
  enabled: boolean,
  selectedBoxId: string | null,
  active: DocumentBlueprint | null,
  camera: ReturnType<typeof createBlueprintCameraBinding>,
  actions: ReturnType<typeof createBlueprintActions>,
  closeSheet: () => void,
): void {
  const prevDocIdRef = useRef(docId);
  useEffect(() => {
    if (docId !== prevDocIdRef.current) {
      prevDocIdRef.current = docId;
      resetBlueprintUi();
    }
  }, [docId]);
  useEffect(() => (open ? camera.start() : undefined), [open, camera]);
  useEffect(() => {
    if (uiOpen && !enabled) closeSheet();
  }, [uiOpen, enabled, closeSheet]);
  useEffect(() => {
    if (!open) return;
    const ids = (active?.boxes ?? []).map((b) => b.id);
    pruneBlueprintLiveViews(new Set(ids));
    if (selectedBoxId !== null && !ids.includes(selectedBoxId)) {
      actions.selectBox(ids[0] ?? null);
    }
  }, [open, active, selectedBoxId, actions]);
}

/**
 * Part Mode Blueprints: the left-rail entry, the white sheet that replaces the viewport, the
 * per-box camera binding to the main ViewCube, and the Outliner `Blueprints` folder handlers.
 */
export function useBlueprintsSession(deps: BlueprintsSessionDeps): BlueprintsSession {
  const { runtime, doc, solids, uiMode } = deps;
  const ui = useSyncExternalStore(subscribeBlueprintUi, getBlueprintUiState);
  const enabled = uiMode === 'part';
  const open = enabled && ui.open;
  const toastRef = useRef(deps.showToast);
  toastRef.current = deps.showToast;
  const solidsRef = useRef(solids);
  solidsRef.current = solids;
  const camera = useMemo(
    () => createBlueprintCameraBinding(runtime, () => runtime.store.getDocument()),
    [runtime],
  );
  const actions = useMemo(
    () =>
      createBlueprintActions({
        runtime,
        getDoc: () => runtime.store.getDocument(),
        camera,
        showToast: (text, tone) => {
          toastRef.current(text, tone);
        },
      }),
    [runtime, camera],
  );
  useBlueprintHandlers(runtime, actions, camera, enabled);
  const active = findActiveBlueprint(doc, ui.activeBlueprintId);

  const closeSheet = useCallback((): void => {
    camera.flush();
    patchBlueprintUi({ open: false, capNotice: false });
    camera.restoreMainCamera();
  }, [camera]);
  const openSheet = useCallback((): void => {
    camera.saveMainCamera();
    const bp = findActiveBlueprint(
      runtime.store.getDocument(),
      getBlueprintUiState().activeBlueprintId,
    );
    patchBlueprintUi({ open: true, activeBlueprintId: bp?.id ?? null, capNotice: false });
    actions.selectBox(bp?.boxes[0]?.id ?? null);
  }, [camera, actions, runtime]);

  useBlueprintLifecycle(
    doc.id,
    open,
    ui.open,
    enabled,
    ui.selectedBoxId,
    active,
    camera,
    actions,
    closeSheet,
  );
  const drawBox = useBlueprintDrawBox(runtime, solidsRef);

  const rail = useMemo((): BlueprintsRailProps | undefined => {
    if (!enabled) return undefined;
    return {
      active: open,
      onToggle: open ? closeSheet : openSheet,
      actions: railActionsFor(actions, closeSheet),
    };
  }, [enabled, open, openSheet, closeSheet, actions]);

  const sheet = open
    ? createElement(LazyBlueprintSheet, {
        blueprint: active,
        selectedBoxId: ui.selectedBoxId,
        drawVersion: drawVersionOf(active, ui.liveViews, solids),
        capNotice: ui.capNotice,
        drawBox,
        modelLabel: (box: DocumentBlueprintBox) =>
          box.modelRowId === null ? null : (doc.nodes[box.modelRowId]?.name ?? box.modelName),
        modelMissing: (box: DocumentBlueprintBox) =>
          box.modelRowId !== null &&
          resolveBlueprintBoxMeshes(doc, solids, box.modelRowId).length === 0,
        onSelectBox: actions.selectBox,
        onRemoveBox: actions.removeBox,
      })
    : null;
  return { enabled, open, rail, sheet };
}

/** Adds the Blueprints rail props and sheet layer onto the assembled Sketch/Part screen props. */
export function withBlueprintsScreen<
  T extends { readonly canvasInteractionLayer?: ReactNode | undefined },
>(
  screen: T,
  session: BlueprintsSession,
): T & { readonly blueprints: BlueprintsRailProps | undefined } {
  return {
    ...screen,
    blueprints: session.rail,
    ...(session.sheet
      ? {
          canvasInteractionLayer: createElement(
            Fragment,
            null,
            screen.canvasInteractionLayer,
            session.sheet,
          ),
        }
      : {}),
  };
}
