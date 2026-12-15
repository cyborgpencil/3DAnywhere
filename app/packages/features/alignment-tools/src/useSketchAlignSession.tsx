import { useCallback, useEffect, useState, type ReactElement } from 'react';
import {
  createId,
  type CameraState,
  type FeatureHostContext,
  type Point2D,
  type ProjectDocument,
  type SketchNode,
  type ToolEvent,
} from '@3da/core';
import { pickSketchEntity } from '@3da/sketch';
import type * as AlignApi from './index';
import type { SketchAlignAnchor } from './sketchAlignMath';
import type { SketchAlignPlan } from './sketchAlignPlan';

export type SketchAlignFeatureApi = Pick<
  typeof AlignApi,
  'SketchAlignOverlay' | 'SketchAlignPanel' | 'applySketchAlignPick' | 'buildSketchAlignCommands'
>;

export type SketchAlignViewSlice = {
  readonly sketch: SketchNode | null;
  readonly plan: SketchAlignPlan | null;
  readonly ghost: Parameters<SketchAlignFeatureApi['SketchAlignOverlay']>[0]['ghost'];
  readonly guide: Parameters<SketchAlignFeatureApi['SketchAlignOverlay']>[0]['guide'];
  readonly fromLabel: string | null;
  readonly toLabel: string | null;
  readonly showAnchors: boolean;
  readonly activeAnchor: SketchAlignAnchor | null;
  readonly hint: string | null;
  readonly summary: string | null;
  readonly canApply: boolean;
};

export type SketchAlignUiState = {
  readonly fromId: string | null;
  readonly toId: string | null;
  readonly anchor: SketchAlignAnchor | 'auto';
  readonly offsetMm: number;
  readonly hint: string | null;
};

type SketchAlignState = SketchAlignUiState & {
  readonly open: boolean;
  readonly picking: 'from' | 'to';
  readonly mod: SketchAlignFeatureApi | null;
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

function sketchGuide(
  state: SketchAlignState,
  view: SketchAlignViewSlice,
  viewport: { readonly width: number; readonly height: number },
): ReactElement | null {
  if (!state.open || !state.mod) return null;
  const Overlay = state.mod.SketchAlignOverlay;
  return <Overlay open viewport={viewport} ghost={view.ghost} guide={view.guide} />;
}

function sketchPanel(
  state: SketchAlignState,
  view: SketchAlignViewSlice,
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

function useSketchAlignLifecycle(deps: {
  readonly host: FeatureHostContext;
  readonly uiMode: 'sketch' | 'part';
  readonly activeToolId: string | null;
  readonly loadFeature: () => Promise<SketchAlignFeatureApi>;
  readonly state: SketchAlignState;
  readonly setState: (
    next: SketchAlignState | ((prev: SketchAlignState) => SketchAlignState),
  ) => void;
}) {
  const { host, uiMode, activeToolId, loadFeature, state, setState } = deps;
  const cancel = useCallback((): boolean => {
    setState((prev) => (prev.open ? { ...CLOSED, mod: prev.mod } : prev));
    return state.open;
  }, [setState, state.open]);

  const start = useCallback((): void => {
    if (state.open) {
      cancel();
      return;
    }
    if (host.document.getDocument().activeSketchId === null) {
      host.toast.show('Align: open a sketch first', 'warn');
      return;
    }
    void loadFeature().then((loaded) => {
      setState({ ...CLOSED, open: true, mod: loaded });
    });
  }, [cancel, host.document, host.toast, loadFeature, setState, state.open]);

  useEffect(() => {
    if (state.open && (activeToolId !== null || uiMode !== 'sketch')) cancel();
  }, [activeToolId, cancel, state.open, uiMode]);

  return { cancel, start };
}

function makeSketchAlignActions(args: {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly state: SketchAlignState;
  readonly view: SketchAlignViewSlice;
  readonly canvasPxPerMm: number;
  readonly projectToSketch: (pos: Point2D) => Point2D;
  readonly setState: React.Dispatch<React.SetStateAction<SketchAlignState>>;
  readonly cancel: () => boolean;
}) {
  const { host, doc, camera, state, view, canvasPxPerMm, projectToSketch, setState, cancel } = args;
  const onTap = (event: ToolEvent): boolean => {
    if (!state.open || event.kind !== 'tap' || !state.mod || !view.sketch) return state.open;
    const picked = pickSketchEntity(
      view.sketch,
      projectToSketch(event.position),
      canvasPxPerMm * camera.zoom,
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
    host.document.store.dispatchBatch('Align sketch', [...commands]);
    host.toast.show(view.plan.summary, 'success');
    cancel();
  };
  return { onTap, apply };
}

/** Feature-owned Sketch Align session hook using `FeatureHostContext`. */
export function useSketchAlignSession(deps: {
  readonly host: FeatureHostContext;
  readonly uiMode: 'sketch' | 'part';
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly activeToolId: string | null;
  readonly canvasPxPerMm: number;
  readonly loadFeature: () => Promise<SketchAlignFeatureApi>;
  readonly projectToSketch: (pos: Point2D) => Point2D;
  readonly buildView: (args: {
    readonly doc: ProjectDocument;
    readonly state: SketchAlignUiState;
    readonly mod: SketchAlignFeatureApi | null;
    readonly camera: CameraState;
    readonly viewport: { readonly width: number; readonly height: number };
  }) => SketchAlignViewSlice;
}): SketchAlignSession {
  const {
    host,
    uiMode,
    camera,
    viewport,
    activeToolId,
    canvasPxPerMm,
    loadFeature,
    projectToSketch,
    buildView,
  } = deps;
  const [state, setState] = useState<SketchAlignState>(CLOSED);
  const { cancel, start } = useSketchAlignLifecycle({
    host,
    uiMode,
    activeToolId,
    loadFeature,
    state,
    setState,
  });
  const doc = host.document.getDocument();
  const view = buildView({ doc, state, mod: state.mod, camera, viewport });
  const { onTap, apply } = makeSketchAlignActions({
    host,
    doc,
    camera,
    state,
    view,
    canvasPxPerMm,
    projectToSketch,
    setState,
    cancel,
  });

  return {
    open: state.open,
    canOpen: uiMode === 'sketch',
    tooltip:
      doc.activeSketchId !== null
        ? 'Align sketch geometry to an edge'
        : 'Align: open a sketch first',
    start,
    cancel,
    onTap,
    guide: sketchGuide(state, view, viewport),
    panel: sketchPanel(state, view, doc.units.displayUnit, setState, apply, cancel),
  };
}
