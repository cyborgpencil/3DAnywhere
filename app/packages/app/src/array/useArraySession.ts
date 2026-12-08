import { createElement, Fragment, useCallback, useMemo, useState, type ReactNode } from 'react';
import {
  buildCloneSketchEntitiesCommands,
  getSketchNode,
  isReferenceEntity,
  type CameraState,
  type Command,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import {
  DEFAULT_LINEAR_ARRAY,
  linearArrayCopyCount,
  linearArrayOffsets,
  normalizeLinearArray,
  type LinearArrayParams,
} from '@3da/sketch';
import type { AppRuntime } from '../runtime';
import { getActivePlaneFrame, projectSketchToCanvas } from '../sketchProjection';
import { ArrayPanel } from './ArrayPanel';
import { buildArrayPreviewPolylines } from './arrayPreview';

export type ArraySessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly uiMode: string;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  /** Part mode: Array on a selected body opens the Linear pattern feature. */
  readonly openPartArray: () => void;
  readonly partArrayOpen: boolean;
};

export type ArraySession = {
  /** Sketch Array card is open. */
  readonly open: boolean;
  /** The right-rail button is pressed (sketch card or Part pattern panel open). */
  readonly active: boolean;
  readonly openArray: () => void;
  readonly cancelArray: () => boolean;
  readonly panel: ReactNode;
  readonly preview: ReactNode;
};

type SketchArrayState = {
  readonly entityIds: readonly NodeId[];
  readonly params: LinearArrayParams;
};

/** Selected, non-reference entity ids of the active sketch that an Array can copy. */
export function arrayableSelection(
  doc: ProjectDocument,
  selectedIds: readonly string[],
): { readonly sketchId: NodeId; readonly ids: readonly NodeId[] } | null {
  if (doc.activeSketchId === null) return null;
  const sketch = getSketchNode(doc, doc.activeSketchId);
  if (!sketch) return null;
  const ids = selectedIds.filter((id) => {
    const entity = sketch.entities[id];
    return entity !== undefined && !isReferenceEntity(entity);
  });
  return ids.length > 0 ? { sketchId: sketch.id, ids } : null;
}

/** Applies a Linear Array of `entityIds` as one undo step; returns the number of new entities. */
export function applySketchArray(
  runtime: AppRuntime,
  entityIds: readonly NodeId[],
  params: LinearArrayParams,
): number {
  const doc = runtime.store.getDocument();
  const sketchId = doc.activeSketchId;
  if (sketchId === null) return 0;
  const offsets = linearArrayOffsets(params);
  const commands: Command[] = [];
  const newIds: NodeId[] = [];
  for (const offset of offsets) {
    const copy = buildCloneSketchEntitiesCommands(doc, sketchId, entityIds, runtime.nextId, offset);
    commands.push(...copy.commands);
    newIds.push(...copy.newIds);
  }
  if (commands.length === 0) return 0;
  if (!runtime.store.dispatchBatch('Array sketch geometry', commands)) return 0;
  runtime.sketchSelection.replace([...entityIds, ...newIds]);
  return offsets.length;
}

function ArrayPreviewSvg(props: {
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly state: SketchArrayState;
}): ReactNode {
  const { doc, camera, viewport, state } = props;
  const sketch = doc.activeSketchId !== null ? getSketchNode(doc, doc.activeSketchId) : undefined;
  const frame = getActivePlaneFrame(doc);
  const polylines = buildArrayPreviewPolylines(
    sketch ?? null,
    state.entityIds,
    linearArrayOffsets(state.params),
  );
  return createElement(
    'svg',
    { className: 'array-preview-svg', 'data-testid': 'array-preview', 'aria-hidden': true },
    polylines.map((poly, index) =>
      createElement('polyline', {
        key: index,
        points: poly
          .map((p) => {
            const px = projectSketchToCanvas(p, viewport, camera, frame);
            return `${px.x.toFixed(1)},${px.y.toFixed(1)}`;
          })
          .join(' '),
        fill: 'none',
        stroke: '#2ec4c6',
        strokeOpacity: 0.65,
        strokeWidth: 1.6,
        strokeDasharray: '5 4',
        'data-testid': 'array-preview-copy',
      }),
    ),
  );
}

/** Right-rail Array: Linear grid of copies of the sketch selection; on a body it opens the Pattern. */
export function useArraySession(deps: ArraySessionDeps): ArraySession {
  const { runtime, doc, camera, viewport, uiMode, showToast, openPartArray } = deps;
  const [state, setState] = useState<SketchArrayState | null>(null);

  const openArray = useCallback(() => {
    if (uiMode === 'part') {
      openPartArray();
      return;
    }
    if (uiMode !== 'sketch') return;
    const picked = arrayableSelection(
      runtime.store.getDocument(),
      runtime.sketchSelection.getSnapshot().entityIds,
    );
    if (!picked) {
      showToast('Select sketch geometry first', 'warn');
      return;
    }
    runtime.toolManager.deactivate({ force: 'discard' });
    setState({ entityIds: picked.ids, params: DEFAULT_LINEAR_ARRAY });
  }, [openPartArray, runtime, showToast, uiMode]);

  const cancelArray = useCallback((): boolean => {
    if (state === null) return false;
    setState(null);
    return true;
  }, [state]);

  const applyArray = useCallback(() => {
    if (state === null) return;
    const params = normalizeLinearArray(state.params);
    const made = applySketchArray(runtime, state.entityIds, params);
    setState(null);
    if (made > 0) showToast(`Array · ${String(made)} ${made === 1 ? 'copy' : 'copies'}`);
  }, [runtime, showToast, state]);

  const panel = useMemo(
    () =>
      state === null
        ? null
        : createElement(ArrayPanel, {
            params: state.params,
            copies: linearArrayCopyCount(state.params),
            selectedCount: state.entityIds.length,
            unitLabel: doc.units.displayUnit,
            onChange: (patch: Partial<LinearArrayParams>) => {
              setState((prev) => (prev ? { ...prev, params: { ...prev.params, ...patch } } : prev));
            },
            onApply: applyArray,
            onCancel: () => {
              setState(null);
            },
          }),
    [applyArray, doc.units.displayUnit, state],
  );

  const preview =
    state === null ? null : createElement(ArrayPreviewSvg, { doc, camera, viewport, state });

  return {
    open: state !== null,
    active: state !== null || deps.partArrayOpen,
    openArray,
    cancelArray,
    panel,
    preview,
  };
}

/** Adds the Array card (view chrome) and ghost preview (canvas underlay) to the screen props. */
export function withArrayScreenProps<
  T extends { readonly viewChrome: ReactNode; readonly canvasUnderlay?: ReactNode | undefined },
>(
  screen: T,
  array: ArraySession,
  uiMode: string,
): T & { readonly onArray: (() => void) | undefined; readonly arrayActive: boolean } {
  return {
    ...screen,
    viewChrome: array.panel
      ? createElement(Fragment, null, screen.viewChrome, array.panel)
      : screen.viewChrome,
    canvasUnderlay: array.preview
      ? createElement(Fragment, null, screen.canvasUnderlay, array.preview)
      : screen.canvasUnderlay,
    onArray: uiMode === 'sketch' || uiMode === 'part' ? array.openArray : undefined,
    arrayActive: array.active,
  };
}
