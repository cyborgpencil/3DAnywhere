import { useCallback, useEffect, useMemo, useRef, type ReactElement } from 'react';
import type { CameraState, ProjectDocument, ToolEvent } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import { viewModeFromCamera } from '../../../features/view-cube/src/index';
import { getActivePlaneFrame } from '../sketchProjection';
import { useModeView } from '../modeView/useModeView';
import { applyModeViewToSolids, ghostSketchLinework, modeViewFor } from '../modeView/modeViewScene';
import type { GhostPickBinding } from '../model/ghostPick';
import { filtersForMode } from '../model/selectionFilters';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import { hasModelDialogOpen } from '../model/composeModelScreen';
import type { SplitSession } from '../split/useSplitSession';
import { PickChipLayer } from './PickChipLayer';
import type { AppRuntime } from '../runtime';
import { getLoadedWorldView, loadWorldView } from '../world/worldViewLoader';
import { solidRefLabel } from './labels';
import { useSelectOtherList, type SelectOtherLive } from './useSelectOtherList';

export type SelectOtherContext = {
  readonly enabled: boolean;
  readonly reason?: string | undefined;
  readonly onOpen: (position: { readonly x: number; readonly y: number }) => void;
};

export type SelectOtherWiring = {
  /** Part-mode hover label, ghost sketch picking and highlighting for the Select layer. */
  readonly ghost: GhostPickBinding | undefined;
  /** The canvas context menu's "Select other…" item. */
  readonly contextOption: SelectOtherContext;
  /** True while the last input came from a finger. */
  readonly isTouch: () => boolean;
  /** The hover label and the open Select other list, laid over the canvas. */
  readonly overlay: ReactElement;
};

type SelectOtherArgs = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly uiMode: 'sketch' | 'part';
  readonly modelUi: ModelWorkspace;
  /** A tool or a Part panel is open: Select other and ghost hover stay off. */
  readonly busy: boolean;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

function nameOf(doc: ProjectDocument, id: string, fallback: string): string {
  const name = (doc.nodes[id] as { readonly name?: string } | undefined)?.name;
  return name !== undefined && name !== '' ? name : fallback;
}

function hitToRef(hit: ModelSelectionRef): ModelSelectionRef {
  return {
    kind: hit.kind,
    handleId: hit.handleId,
    sketchId: hit.sketchId,
    faceId: hit.faceId,
    edgeId: hit.edgeId,
    vertexId: hit.vertexId,
    pointMm: hit.pointMm,
  };
}

function refKey(ref: ModelSelectionRef | null): string {
  return ref
    ? `${ref.kind}:${ref.handleId}:${String(ref.sketchId)}:${String(ref.faceId)}:${String(ref.edgeId)}:${String(ref.vertexId)}`
    : '';
}

/**
 * Hover and pick through ghosts (DESIGN.md sections 12 and 4, frames `design/mode-transitions`
 * mt-10 to mt-13). Part mode: the Select layer lights and picks ghost sketch lines, and Select
 * other lists bodies then ghost sketches. Sketch mode: a ghosted body lights under the mouse
 * (3D view only, when no sketch item is under it), and Select other lists the open sketch's
 * item then the ghost bodies. All of it is session-only like the mode view.
 */
export function useSelectOther(args: SelectOtherArgs): SelectOtherWiring {
  const { runtime, doc, uiMode, modelUi, busy } = args;
  const view = modeViewFor(useModeView(runtime), uiMode);
  const linework = useMemo(() => ghostSketchLinework(doc, view), [doc, view]);
  const ghostSolids = useMemo(
    () =>
      uiMode === 'sketch'
        ? applyModeViewToSolids(modelUi.solids, view).filter((solid) => solid.ghost)
        : [],
    [uiMode, modelUi.solids, view],
  );
  const bodyName = useCallback(
    (solid: WorldSolidMesh) => nameOf(doc, solid.bodyId ?? '', 'Body'),
    [doc],
  );
  const sketchName = useCallback((id: string) => nameOf(doc, id, 'Sketch'), [doc]);
  const live = useRef<SelectOtherLive>({ ...args, ghostSolids, linework, bodyName, sketchName });
  live.current = { ...args, ghostSolids, linework, bodyName, sketchName };
  useGhostBodyHover(args, live, ghostSolids);
  useEffect(() => {
    runtime.pickState.reset();
  }, [runtime, uiMode]);
  const list = useSelectOtherList(live, `${uiMode}:${String(busy)}`);
  const ghost = useMemo<GhostPickBinding | undefined>(
    () =>
      uiMode === 'part' && !busy
        ? { store: runtime.pickState, linework, bodyName, sketchName }
        : undefined,
    [uiMode, busy, runtime, linework, bodyName, sketchName],
  );
  return {
    ghost,
    isTouch: () => runtime.getLastInputDevice() === 'touch',
    overlay: (
      <>
        <PickChipLayer runtime={runtime} />
        {list.node}
      </>
    ),
    contextOption: {
      enabled: !busy,
      reason: busy ? 'Finish the open tool first' : undefined,
      onOpen: list.open,
    },
  };
}

/**
 * Sketch mode, 3D view: lights the ghost body under the mouse when no sketch item is under it
 * (mt-10). Plain clicks keep going to the sketch; a ghost is picked through Select other.
 */
function useGhostBodyHover(
  args: SelectOtherArgs,
  live: { readonly current: SelectOtherLive },
  ghostSolids: readonly WorldSolidMesh[],
): void {
  const { runtime, uiMode, busy, modelUi } = args;
  const active = uiMode === 'sketch' && !busy && ghostSolids.length > 0;
  const lastKey = useRef('');
  useEffect(() => {
    if (!active) return undefined;
    const clear = (): void => {
      if (lastKey.current === '') return;
      lastKey.current = '';
      live.current.modelUi.setHoveredSolids([]);
      runtime.pickState.setChip(null);
    };
    const onEvent = (event: ToolEvent): void => {
      if (event.kind === 'hoverEnd') {
        clear();
        return;
      }
      if (event.kind !== 'hover') return;
      const l = live.current;
      const camera = runtime.store.getCamera();
      const threeD = viewModeFromCamera(camera, getActivePlaneFrame(l.doc).normal) === '3d-view';
      const sketchItemUnder =
        runtime.sketchSelection.getSnapshot().hoveredEntityId !== null ||
        runtime.idleNodeController.getSnapshot().hoveredPointId !== null;
      const mod = getLoadedWorldView();
      if (!threeD || sketchItemUnder) {
        clear();
        return;
      }
      if (!mod) {
        void loadWorldView().catch(() => undefined);
        return;
      }
      const hit = mod.pickWorldSolid({
        camera,
        viewport: l.viewport,
        pointerPx: event.position,
        solids: l.ghostSolids,
        filters: filtersForMode('auto'),
      });
      if (!hit) {
        clear();
        return;
      }
      const ref = hitToRef(hit);
      const key = refKey(ref);
      if (key !== lastKey.current) {
        lastKey.current = key;
        l.modelUi.setHoveredSolids([ref]);
      }
      runtime.pickState.setChip({
        x: event.position.x + 18,
        y: event.position.y + 16,
        text: solidRefLabel(ref, l.ghostSolids, (solid) =>
          nameOf(l.doc, solid.bodyId ?? '', 'Body'),
        ),
      });
    };
    runtime.setHoverObserver(onEvent);
    return () => {
      runtime.setHoverObserver(null);
      clear();
    };
  }, [active, runtime, live, modelUi]);
}

/** `useSelectOther` for the controller: it is off while a tool or a Part panel is open. */
export function useSelectOtherFor(
  runtime: AppRuntime,
  rt: {
    readonly doc: ProjectDocument;
    readonly camera: CameraState;
    readonly viewport: { readonly width: number; readonly height: number };
    readonly toolSnapshot: { readonly activeToolId: string | null };
  },
  ws: {
    readonly uiMode: 'sketch' | 'part';
    readonly modelUi: ModelWorkspace;
    readonly split: SplitSession;
  },
  showToast: (text: string, tone?: 'success' | 'warn') => void,
): SelectOtherWiring {
  return useSelectOther({
    runtime,
    doc: rt.doc,
    camera: rt.camera,
    viewport: rt.viewport,
    uiMode: ws.uiMode,
    modelUi: ws.modelUi,
    busy: rt.toolSnapshot.activeToolId !== null || hasModelDialogOpen(ws.modelUi, ws.split),
    showToast,
  });
}
