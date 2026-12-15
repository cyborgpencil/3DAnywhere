import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  FeatureHostContext,
  ModelSelectionRef,
  Point2D,
  ProjectDocument,
  WorldSolidMesh,
} from '@3da/core';
import type * as AlignApi from './index';
import type { AlignComputeResult, AlignEntityRef, AlignMode, AlignOptions } from './types';

export type AlignFeatureApi = Pick<
  typeof AlignApi,
  | 'DEFAULT_ALIGN_OPTIONS'
  | 'computeAlignmentTransform'
  | 'detectAlignMode'
  | 'extractAlignEntityFromSolid'
  | 'isSameBodyEntity'
>;

export type AlignInternalState<TModule extends AlignFeatureApi = AlignFeatureApi> = {
  readonly open: boolean;
  readonly mod: TModule | null;
  readonly pickingSlot: 'from' | 'to' | null;
  readonly hoveredRef: ModelSelectionRef | null;
  readonly fromRef: AlignEntityRef | null;
  readonly toRef: AlignEntityRef | null;
  readonly extraMoving: readonly AlignEntityRef[];
  readonly options: AlignOptions;
  readonly sameBodyHint: string | null;
};

export type AlignFeatureSessionBridge<TModule extends AlignFeatureApi = AlignFeatureApi> = {
  readonly loadFeature: () => Promise<TModule>;
  readonly syncExternalPreview: (args: {
    readonly open: boolean;
    readonly mod: TModule | null;
    readonly result: AlignComputeResult;
    readonly fromRef: AlignEntityRef | null;
    readonly toRef: AlignEntityRef | null;
    readonly extraMoving: readonly AlignEntityRef[];
    readonly mode: AlignMode | null;
    readonly options: AlignOptions;
    readonly solids: readonly WorldSolidMesh[];
    readonly ownsPreviewRef: { current: boolean };
  }) => void;
  readonly scheduleSnapPreload: () => void;
  readonly clearUniversalSnap: () => void;
  readonly probeHoverSnap: (solids: readonly WorldSolidMesh[], pointPx: Point2D) => void;
  readonly resolveSnapEntity: (
    mod: TModule,
    solids: readonly WorldSolidMesh[],
    hit: ModelSelectionRef | null,
    pointPx?: Point2D,
  ) => AlignEntityRef | null;
  readonly resolvePreselection: (mod: TModule) => {
    readonly from: AlignEntityRef | null;
    readonly to: AlignEntityRef | null;
    readonly extraMoving: readonly AlignEntityRef[];
    readonly pickingSlot: 'from' | 'to' | null;
  };
  readonly commitTransforms: (args: {
    readonly mod: TModule;
    readonly mode: AlignMode | null;
    readonly fromRef: AlignEntityRef;
    readonly toRef: AlignEntityRef;
    readonly extraMoving: readonly AlignEntityRef[];
    readonly options: AlignOptions;
    readonly result: AlignComputeResult;
    readonly onDone: () => void;
  }) => void;
};

export type AlignSession<TModule extends AlignFeatureApi = AlignFeatureApi> = {
  readonly open: boolean;
  readonly canOpen: boolean;
  readonly tooltip: string;
  readonly module: TModule | null;
  readonly pickingSlot: 'from' | 'to' | null;
  readonly hoveredRef: ModelSelectionRef | null;
  readonly fromRef: AlignEntityRef | null;
  readonly toRef: AlignEntityRef | null;
  readonly extraMovingCount: number;
  readonly mode: AlignMode | null;
  readonly options: AlignOptions;
  readonly result: AlignComputeResult;
  readonly sameBodyHint: string | null;
  readonly start: () => void;
  readonly cancel: () => boolean;
  readonly selectSlot: (slot: 'from' | 'to') => void;
  readonly updateOptions: (patch: Partial<AlignOptions>) => void;
  readonly onHoverHit: (hit: ModelSelectionRef | null, pointPx?: Point2D) => void;
  readonly onPickHit: (hit: ModelSelectionRef | null, pointPx?: Point2D) => void;
  readonly apply: () => void;
};

const ALIGN_FALLBACK_RESULT: AlignComputeResult = {
  ok: false,
  reason: 'incomplete',
  message: 'Pick source entity (moves).',
};
const INITIAL_ALIGN_OPTIONS: AlignOptions = {
  matchAngle: false,
  flip: false,
  offsetMm: 0,
  bodyX: 'none',
  bodyY: 'none',
  bodyZ: 'min',
};

function createInitialState<TModule extends AlignFeatureApi>(): AlignInternalState<TModule> {
  return {
    open: false,
    mod: null,
    pickingSlot: 'from',
    hoveredRef: null,
    fromRef: null,
    toRef: null,
    extraMoving: [],
    options: INITIAL_ALIGN_OPTIONS,
    sameBodyHint: null,
  };
}

function distinctBodyCount(solids: readonly WorldSolidMesh[]): number {
  const seen = new Set<string>();
  for (const s of solids) {
    if (!s.preview && !s.ghost) seen.add(s.bodyId ?? s.featureId ?? s.handleId);
  }
  return seen.size;
}

function useAlignComputedState<TModule extends AlignFeatureApi>(
  state: AlignInternalState<TModule>,
) {
  const mode = useMemo<AlignMode | null>(
    () =>
      state.mod && state.fromRef && state.toRef
        ? state.mod.detectAlignMode(state.fromRef, state.toRef)
        : null,
    [state.mod, state.fromRef, state.toRef],
  );
  const result = useMemo<AlignComputeResult>(
    () =>
      state.mod
        ? state.mod.computeAlignmentTransform(state.fromRef, state.toRef, state.options)
        : ALIGN_FALLBACK_RESULT,
    [state.mod, state.fromRef, state.toRef, state.options],
  );
  return { mode, result };
}

function useAlignEffects<TModule extends AlignFeatureApi>(args: {
  readonly host: FeatureHostContext;
  readonly state: AlignInternalState<TModule>;
  readonly result: AlignComputeResult;
  readonly mode: AlignMode | null;
  readonly solids: readonly WorldSolidMesh[];
  readonly bridge: AlignFeatureSessionBridge<TModule>;
  readonly uiMode: 'sketch' | 'part';
  readonly cancel: () => boolean;
  readonly ownsPreviewRef: { current: boolean };
}): void {
  const { host, state, result, mode, solids, bridge, uiMode, cancel, ownsPreviewRef } = args;
  useEffect(() => {
    bridge.syncExternalPreview({
      open: state.open,
      mod: state.mod,
      result,
      fromRef: state.fromRef,
      toRef: state.toRef,
      extraMoving: state.extraMoving,
      mode,
      options: state.options,
      solids,
      ownsPreviewRef,
    });
  }, [state, result, mode, solids, bridge, ownsPreviewRef]);

  useEffect(() => {
    if (uiMode !== 'part' && state.open) cancel();
  }, [uiMode, state.open, cancel]);

  useEffect(
    () => () => {
      if (ownsPreviewRef.current) {
        ownsPreviewRef.current = false;
        host.viewport.clearExternalToolPreview();
      }
    },
    [host.viewport, ownsPreviewRef],
  );
}

function useAlignHandlers<TModule extends AlignFeatureApi>(args: {
  readonly host: FeatureHostContext;
  readonly state: AlignInternalState<TModule>;
  readonly doc: ProjectDocument;
  readonly solids: readonly WorldSolidMesh[];
  readonly lastRebuildResult: Parameters<TModule['extractAlignEntityFromSolid']>[3];
  readonly bridge: AlignFeatureSessionBridge<TModule>;
  readonly setState: (
    updater: (prev: AlignInternalState<TModule>) => AlignInternalState<TModule>,
  ) => void;
}) {
  const { state, doc, solids, lastRebuildResult, bridge, setState } = args;
  const onPickHit = useCallback(
    (hit: ModelSelectionRef | null, pointPx?: Point2D): void => {
      if (!state.open || !state.mod) return;
      let picked = bridge.resolveSnapEntity(state.mod, solids, hit, pointPx);
      if (!picked) {
        if (!hit || hit.kind === 'sketch') return;
        const solid = solids.find((s) => s.handleId === hit.handleId);
        if (!solid) return;
        picked = state.mod.extractAlignEntityFromSolid(hit, solid, doc, lastRebuildResult);
      }
      if (!picked) return;
      const slot = state.pickingSlot ?? 'to';
      const opposite = slot === 'from' ? state.toRef : state.fromRef;
      if (opposite && state.mod.isSameBodyEntity(picked, opposite)) {
        setState((prev) => ({ ...prev, sameBodyHint: 'Pick a second body to align to.' }));
        return;
      }
      setState((prev) => ({
        ...prev,
        sameBodyHint: null,
        extraMoving: [],
        fromRef: slot === 'from' ? picked : prev.fromRef,
        toRef: slot === 'to' ? picked : prev.toRef,
        pickingSlot: slot === 'from' ? (prev.toRef ? null : 'to') : prev.fromRef ? null : 'from',
      }));
    },
    [bridge, doc, lastRebuildResult, setState, solids, state],
  );

  const onHoverHit = useCallback(
    (hoveredRef: ModelSelectionRef | null, pointPx?: Point2D): void => {
      if (state.open && pointPx) bridge.probeHoverSnap(solids, pointPx);
      else bridge.clearUniversalSnap();
      setState((prev) => ({ ...prev, hoveredRef }));
    },
    [bridge, setState, solids, state.open],
  );

  return { onPickHit, onHoverHit };
}

function useAlignLifecycle<TModule extends AlignFeatureApi = AlignFeatureApi>(args: {
  readonly host: FeatureHostContext;
  readonly state: AlignInternalState<TModule>;
  readonly setState: React.Dispatch<React.SetStateAction<AlignInternalState<TModule>>>;
  readonly ownsPreviewRef: { current: boolean };
  readonly canOpen: boolean;
  readonly tooltip: string;
  readonly onBeforeOpen: () => void;
  readonly bridge: AlignFeatureSessionBridge<TModule>;
}) {
  const { host, state, setState, ownsPreviewRef, canOpen, tooltip, onBeforeOpen, bridge } = args;
  const cancel = useCallback((): boolean => {
    if (!state.open) return false;
    bridge.clearUniversalSnap();
    setState((prev) => ({ ...prev, open: false, hoveredRef: null, sameBodyHint: null }));
    if (ownsPreviewRef.current) {
      ownsPreviewRef.current = false;
      host.viewport.clearExternalToolPreview();
    }
    return true;
  }, [bridge, host.viewport, ownsPreviewRef, setState, state.open]);

  const start = useCallback((): void => {
    if (state.open) {
      cancel();
      return;
    }
    if (!canOpen) {
      host.toast.show(tooltip, 'warn');
      return;
    }
    bridge.scheduleSnapPreload();
    onBeforeOpen();
    void bridge.loadFeature().then((loaded) => {
      const pre = bridge.resolvePreselection(loaded);
      setState((prev) => ({
        ...prev,
        mod: loaded,
        fromRef: pre.from,
        toRef: pre.to,
        extraMoving: pre.extraMoving,
        pickingSlot: pre.pickingSlot,
        options: loaded.DEFAULT_ALIGN_OPTIONS,
        sameBodyHint: null,
        hoveredRef: null,
        open: true,
      }));
    });
  }, [bridge, canOpen, cancel, host.toast, onBeforeOpen, setState, state.open, tooltip]);

  return { cancel, start };
}

function packAlignSession<TModule extends AlignFeatureApi>(args: {
  readonly state: AlignInternalState<TModule>;
  readonly canOpen: boolean;
  readonly tooltip: string;
  readonly mode: AlignMode | null;
  readonly result: AlignComputeResult;
  readonly start: () => void;
  readonly cancel: () => boolean;
  readonly onHoverHit: (hit: ModelSelectionRef | null, pointPx?: Point2D) => void;
  readonly onPickHit: (hit: ModelSelectionRef | null, pointPx?: Point2D) => void;
  readonly apply: () => void;
  readonly setState: React.Dispatch<React.SetStateAction<AlignInternalState<TModule>>>;
}): AlignSession<TModule> {
  const { state, setState } = args;
  return {
    open: state.open,
    canOpen: args.canOpen,
    tooltip: args.tooltip,
    module: state.mod,
    pickingSlot: state.pickingSlot,
    hoveredRef: state.hoveredRef,
    fromRef: state.fromRef,
    toRef: state.toRef,
    extraMovingCount: state.extraMoving.length,
    mode: args.mode,
    options: state.options,
    result: args.result,
    sameBodyHint: state.sameBodyHint,
    start: args.start,
    cancel: args.cancel,
    selectSlot: (slot) => {
      setState((prev) => ({ ...prev, sameBodyHint: null, pickingSlot: slot }));
    },
    updateOptions: (patch) => {
      setState((prev) => ({ ...prev, options: { ...prev.options, ...patch } }));
    },
    onHoverHit: args.onHoverHit,
    onPickHit: args.onPickHit,
    apply: args.apply,
  };
}

/** Feature-owned 3D Part Align session hook using `FeatureHostContext`. */
export function useAlignSession<TModule extends AlignFeatureApi = AlignFeatureApi>(deps: {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly solids: readonly WorldSolidMesh[];
  readonly lastRebuildResult: Parameters<TModule['extractAlignEntityFromSolid']>[3];
  readonly uiMode: 'sketch' | 'part';
  readonly onBeforeOpen: () => void;
  readonly bridge: AlignFeatureSessionBridge<TModule>;
}): AlignSession<TModule> {
  const { host, doc, solids, lastRebuildResult, uiMode, onBeforeOpen, bridge } = deps;
  const [state, setState] = useState<AlignInternalState<TModule>>(createInitialState);
  const ownsPreviewRef = useRef(false);
  const canOpen = uiMode === 'part' && distinctBodyCount(solids) >= 2;
  const tooltip = canOpen
    ? 'Align bodies, faces, edges, or vertices'
    : 'Align: create at least 2 bodies first';
  const { mode, result } = useAlignComputedState(state);
  const { cancel, start } = useAlignLifecycle({
    host,
    state,
    setState,
    ownsPreviewRef,
    canOpen,
    tooltip,
    onBeforeOpen,
    bridge,
  });
  useAlignEffects({ host, state, result, mode, solids, bridge, uiMode, cancel, ownsPreviewRef });
  const { onPickHit, onHoverHit } = useAlignHandlers({
    host,
    state,
    doc,
    solids,
    lastRebuildResult,
    bridge,
    setState,
  });
  const apply = useCallback(() => {
    if (!state.open || !state.mod || !result.ok || !state.fromRef || !state.toRef) return;
    bridge.commitTransforms({
      mod: state.mod,
      mode,
      fromRef: state.fromRef,
      toRef: state.toRef,
      extraMoving: state.extraMoving,
      options: state.options,
      result,
      onDone: cancel,
    });
  }, [bridge, cancel, mode, result, state]);
  return packAlignSession({
    state,
    canOpen,
    tooltip,
    mode,
    result,
    start,
    cancel,
    onHoverHit,
    onPickHit,
    apply,
    setState,
  });
}
