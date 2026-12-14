import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { createId, type CameraState, type ToolEvent } from '@3da/core';
import { pickSketchEntity } from '@3da/sketch';
import type { AppRuntime } from '../runtime';
import { CANVAS_PX_PER_MM } from '../sketchProjection';
import { loadAlignFeature, type AlignFeatureModule } from './alignFeatureLoader';
import { buildSketchAlignView, type SketchAlignUiState } from './sketchAlignView';

type SketchAlignState = SketchAlignUiState & {
  readonly open: boolean;
  readonly picking: 'from' | 'to';
  readonly mod: AlignFeatureModule | null;
};

const CLOSED: SketchAlignState = {
  open: false,
  picking: 'from',
  fromId: null,
  toId: null,
  anchor: 'auto',
  offsetMm: 0,
  hint: null,
  mod: null,
};

export type SketchAlignSession = {
  readonly open: boolean;
  readonly canOpen: boolean;
  readonly tooltip: string;
  readonly start: () => void;
  readonly cancel: () => boolean;
  readonly onTap: (event: ToolEvent) => boolean;
  readonly guide: ReactElement | null;
  readonly panel: ReactElement | null;
};

function useSketchAlignActions(
  runtime: AppRuntime,
  state: SketchAlignState,
  setState: (next: SketchAlignState | ((prev: SketchAlignState) => SketchAlignState)) => void,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
) {
  const cancel = useCallback((): boolean => {
    setState((prev) => (prev.open ? { ...CLOSED, mod: prev.mod } : prev));
    return state.open;
  }, [setState, state.open]);
  const start = useCallback((): void => {
    if (state.open) {
      cancel();
      return;
    }
    if (runtime.store.getDocument().activeSketchId === null) {
      showToast('Align: open a sketch first', 'warn');
      return;
    }
    void loadAlignFeature().then((loaded) => {
      setState({ ...CLOSED, open: true, mod: loaded });
    });
  }, [cancel, runtime, setState, showToast, state.open]);
  return { cancel, start };
}

export function useSketchAlignSession(deps: {
  readonly runtime: AppRuntime;
  readonly uiMode: 'sketch' | 'part';
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly activeToolId: string | null;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}): SketchAlignSession {
  const [state, setState] = useState<SketchAlignState>(CLOSED);
  const { cancel, start } = useSketchAlignActions(deps.runtime, state, setState, deps.showToast);
  const { activeToolId, uiMode } = deps;
  useEffect(() => {
    if (state.open && (activeToolId !== null || uiMode !== 'sketch')) cancel();
  }, [activeToolId, cancel, state.open, uiMode]);
  const doc = deps.runtime.store.getDocument();
  const view = buildSketchAlignView({
    doc,
    state,
    mod: state.mod,
    camera: deps.camera,
    viewport: deps.viewport,
  });
  const onTap = (event: ToolEvent): boolean => {
    if (!state.open || event.kind !== 'tap' || !state.mod || !view.sketch) return state.open;
    const scale = CANVAS_PX_PER_MM * deps.camera.zoom;
    const picked = pickSketchEntity(
      view.sketch,
      deps.runtime.projectToSketch(event.position),
      scale,
    );
    const next = state.mod.applySketchAlignPick(view.sketch, state, picked.entityId);
    setState((prev) => ({
      ...prev,
      picking: next.picking,
      fromId: next.fromId,
      toId: next.toId,
      hint: next.hint,
      anchor: next.resetAnchor ? 'auto' : prev.anchor,
    }));
    return true;
  };
  const apply = (): void => {
    const sketchId = doc.activeSketchId;
    if (!state.mod || !view.plan?.ok || !sketchId) return;
    const commands = state.mod.buildSketchAlignCommands(sketchId, view.plan, {
      constraintId: createId(),
      constraintId2: createId(),
      dimensionId: createId(),
    });
    deps.runtime.store.dispatchBatch('Align sketch', [...commands]);
    deps.showToast(view.plan.summary, 'success');
    cancel();
  };
  const tooltip =
    doc.activeSketchId !== null ? 'Align sketch geometry to an edge' : 'Align: open a sketch first';
  return {
    open: state.open,
    canOpen: deps.uiMode === 'sketch',
    tooltip,
    start,
    cancel,
    onTap,
    guide: sketchGuide(state, view, deps.viewport),
    panel: sketchPanel(state, view, doc.units.displayUnit, setState, apply, cancel),
  };
}

function sketchGuide(
  state: SketchAlignState,
  view: ReturnType<typeof buildSketchAlignView>,
  viewport: { readonly width: number; readonly height: number },
): ReactElement | null {
  if (!state.open || !state.mod) return null;
  return (
    <state.mod.SketchAlignOverlay open viewport={viewport} ghost={view.ghost} guide={view.guide} />
  );
}

function sketchPanel(
  state: SketchAlignState,
  view: ReturnType<typeof buildSketchAlignView>,
  displayUnit: 'mm' | 'in',
  setState: (next: SketchAlignState | ((prev: SketchAlignState) => SketchAlignState)) => void,
  apply: () => void,
  cancel: () => boolean,
): ReactElement | null {
  if (!state.open || !state.mod) return null;
  const Panel = state.mod.SketchAlignPanel;
  return (
    <Panel
      open
      pickingSlot={state.picking}
      fromLabel={view.fromLabel}
      toLabel={view.toLabel}
      showAnchors={view.showAnchors}
      activeAnchor={view.activeAnchor}
      hint={view.hint}
      summary={view.summary}
      canApply={view.canApply}
      offsetMm={state.offsetMm}
      displayUnit={displayUnit}
      onSelectSlot={(slot) => {
        setState((prev) => ({ ...prev, picking: slot }));
      }}
      onSelectAnchor={(anchor) => {
        setState((prev) => ({ ...prev, anchor }));
      }}
      onOffsetMm={(offsetMm) => {
        setState((prev) => ({ ...prev, offsetMm }));
      }}
      onApply={apply}
      onCancel={() => {
        cancel();
      }}
    />
  );
}
