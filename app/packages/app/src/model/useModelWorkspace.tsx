import { useEffect, useMemo, useRef, useSyncExternalStore, type ReactElement } from 'react';
import {
  reorderFeatureCommand,
  setRollbackCommand,
  suppressFeatureCommand,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef, ToolPreviewSpec, WorldSolidMesh } from '@3da/render';
import type {
  MoveFieldKey,
  SelectionBarMode,
  SelectionFilterState,
  TimelineStripProps,
} from '@3da/ui';
import { detectOpenChainPolylinesMm, detectSketchProfiles } from '@3da/sketch';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import { findSketchForExtrude } from '../../../features/extrude/src/index';
import type { RevolveDraft } from '../../../features/revolve/src/index';
import { isNodeShown } from '../../../features/3d-view/src/outliner';
import type { BooleanSession } from '../boolean/useBooleanSession';
import { useHoveredRegionState, type SvgExtrudeTarget } from './extrudeRegionPick';
import { partGhostSketchIds } from './ghostProfilePick';
import { useModeView } from '../modeView/useModeView';
import {
  getImportedBodies,
  importedBodyToSolid,
  subscribeImportedBodies,
} from '../files/importRegistry';
import { loadFilletFeature } from '../fillet/filletLoader';
import { buildFilletPackFields } from '../fillet/filletWorkspaceHelpers';
import { type FilletSession } from '../fillet/useFilletSession';
import type { AppRuntime } from '../runtime';
import type { HoleSession } from '../hole/useHoleSession';
import { setActiveBuiltResults } from '../sketchProjection';
import { loadModelEngine } from './modelEngineLoader';
import {
  buildModelWorkspaceView,
  type ExtrudePadBindings,
  type FilletPadBindings,
  type HolePadBindings,
  type MovePadBindings,
  type SelectLayerOptions,
} from './modelWorkspaceView';
import type { BodyMeshView } from './rebuildController';
import {
  activeToolPreviewFromPartSessions,
  partSessionsPreviewInput,
  buildToolPreviewSpec,
  resolveDisplaySolids,
  type PartToolSessionsPreviewInput,
  type ToolPreviewSessionState,
} from './toolPreviewResolver';
import { rebuildSignature, shouldAutoRebuild, type RebuildTrigger } from './rebuildSignature';
import type { RevolvePadBindings } from '../revolve/useRevolveSession';
import { useModelSubscriptions } from './useModelSubscriptions';
import { useMoveGizmoSession, type MoveGizmoSession } from './useMoveGizmoSession';
import { useExtrudeAndFilletSessions, usePartFeatureSessions } from './usePartFeatureSessions';
import {
  buildFeatureStatusMap,
  packExtrudeBindings,
  packModelSelectionProps,
  packWorkspaceActions,
  type PackWorkspaceDeps,
} from './workspacePackHelpers';
export { filtersForMode } from './selectionFilters';

export type ModelWorkspace = {
  readonly solids: readonly WorldSolidMesh[];
  readonly toolPreview: ToolPreviewSpec | null;
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly setSelectedSolids: (fn: (current: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly hoveredSolids: readonly ModelSelectionRef[];
  readonly setHoveredSolids: (next: ModelSelectionRef[]) => void;
  readonly appMode: 'sketch' | '3d-view' | 'model';
  readonly setAppMode: (mode: 'sketch' | '3d-view' | 'model') => void;
  readonly renderChrome: (pad: ExtrudePadBindings) => ReactElement;
  readonly renderRevolveChrome: (pad: RevolvePadBindings) => ReactElement | null;
  readonly renderMovePanel: (pad: MovePadBindings) => ReactElement;
  readonly renderHolePanel: (pad: HolePadBindings) => ReactElement;
  readonly renderFilletPanel: (pad: FilletPadBindings) => ReactElement;
  readonly renderSelectLayer: (options?: SelectLayerOptions) => ReactElement;
  readonly timeline: TimelineStripProps;
  readonly draft: ExtrudeDraft | null;
  readonly openSketch: boolean;
  readonly canApplyExtrude: boolean;
  readonly updateExtrudeDraft: (patch: Partial<ExtrudeDraft>) => void;
  readonly applyExtrude: () => void;
  readonly extrudeOpen: boolean;
  /** Extrude panel open: lights the Extrude rail button; otherwise Select is the tool. */
  readonly extrudeToolActive: boolean;
  /** Pill hint while ghost sketch profiles can be picked for Extrude (mt-06). */
  readonly extrudeProfileHint?: string | undefined;
  /** Pill hint while ghost sketch profiles or axis lines can be picked for Revolve (mt-15). */
  readonly revolveProfileHint?: string | undefined;
  readonly cancelExtrude: () => void;
  readonly fillet: FilletSession;
  readonly canFillet: boolean;
  readonly onFilletTap: () => void;
  readonly onChamferTap: () => void;
  readonly revolveDraft: RevolveDraft | null;
  readonly revolveOpen: boolean;
  readonly canApplyRevolve: boolean;
  readonly hasRevolveProfile: boolean;
  readonly onRevolveTap: () => void;
  readonly updateRevolveDraft: (patch: Partial<RevolveDraft>) => void;
  readonly applyRevolve: () => void;
  readonly cancelRevolve: () => void;
  readonly moveGizmo: MoveGizmoSession;
  readonly booleanSession: BooleanSession;
  readonly bindMoveFieldOpener: (fn: (key: MoveFieldKey) => void) => void;
  /** Part-mode selection bar, or null while sketching or in an Extrude / Move panel. */
  readonly selectionBar: ReactElement | null;
  /** True when the bar shows (Part mode, no Extrude or Move panel open); keys 1/2/3 act then. */
  readonly selectionBarVisible: boolean;
  readonly filters: SelectionFilterState;
  readonly selectMode: SelectionBarMode;
  readonly xray: boolean;
  readonly multi: boolean;
  readonly onSelectMode: (mode: SelectionBarMode) => void;
  readonly onToggleBodyMode: () => void;
  readonly onToggleXray: () => void;
  readonly onToggleMulti: () => void;
  readonly onExtrudeTap: () => void;
  readonly onExtrudeSvgSketch: (target: SvgExtrudeTarget) => void;
  readonly hasExtrudeProfile: boolean;
  readonly canHole: boolean;
  readonly onHoleTap: () => void;
  readonly holeOpen: boolean;
  readonly hole: HoleSession;
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly kernelError: string | null;
  readonly onRetryKernel: () => void;
  readonly builtMeshes?: readonly BodyMeshView[] | undefined;
  readonly lastRebuild?: RebuildResult | null | undefined;
};

function toWorldSolids(
  doc: ProjectDocument,
  views: readonly BodyMeshView[],
  preview: boolean,
  imported: ReturnType<typeof getImportedBodies>,
): WorldSolidMesh[] {
  const fromFeatures = views.flatMap((view) => {
    const body = Object.values(doc.nodes).find(
      (node) => node.kind === 'body' && node.sourceFeatureId === view.featureId,
    );
    if (body !== undefined && !isNodeShown(doc, body.id)) return [];
    return [
      {
        handleId: view.handleId,
        featureId: view.featureId,
        mesh: view.mesh,
        preview,
        bodyId: body?.id,
      },
    ];
  });
  const fromImports = imported
    .filter((record) => isNodeShown(doc, record.bodyId))
    .map((record) => ({ ...importedBodyToSolid(record), bodyId: record.bodyId }));
  return [...fromFeatures, ...fromImports];
}

export function sketchHasClosedProfile(runtime: AppRuntime, sketchId: NodeId | null): boolean {
  if (sketchId === null) {
    return false;
  }
  const sketch = runtime.store.getDocument().nodes[sketchId];
  if (sketch?.kind !== 'sketch') {
    return false;
  }
  return detectSketchProfiles(sketch).profiles.length > 0;
}

/** True when any sketch in the active component has at least one closed profile. */
export function componentHasClosedSketch(doc: ProjectDocument): boolean {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return false;
  for (const id of comp.childIds) {
    const node = doc.nodes[id];
    if (node?.kind === 'sketch' && detectSketchProfiles(node).profiles.length > 0) {
      return true;
    }
  }
  return false;
}

/** True when Extrude can use the sketch: a closed profile or an open chain (DESIGN.md §8). */
export function sketchCanExtrude(runtime: AppRuntime, sketchId: NodeId | null): boolean {
  if (sketchId === null) return false;
  const sketch = runtime.store.getDocument().nodes[sketchId];
  if (sketch?.kind !== 'sketch') return false;
  return (
    detectSketchProfiles(sketch).profiles.length > 0 ||
    detectOpenChainPolylinesMm(sketch).length > 0
  );
}

/** True when the sketch is open: no closed profile but at least one open chain. */
export function sketchIsOpen(runtime: AppRuntime, sketchId: NodeId | null): boolean {
  return sketchCanExtrude(runtime, sketchId) && !sketchHasClosedProfile(runtime, sketchId);
}

function bindTimeline(runtime: AppRuntime, componentId: NodeId, featureCount: number) {
  return {
    onSuppress: (featureId: NodeId, suppressed: boolean) => {
      runtime.store.dispatch(suppressFeatureCommand(componentId, featureId, suppressed));
    },
    onRollbackAfter: (featureId: NodeId | null) => {
      runtime.store.dispatch(
        setRollbackCommand(
          componentId,
          featureId === null ? { mode: 'end' } : { mode: 'after', featureId },
        ),
      );
    },
    onMove: (featureId: NodeId, direction: -1 | 1) => {
      const features = runtime.store.getDocument().nodes[componentId];
      const list = features?.kind === 'component' ? features.features : [];
      const from = list.findIndex((item) => item.id === featureId);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= featureCount) return;
      runtime.store.dispatch(reorderFeatureCommand(componentId, featureId, to));
    },
  };
}

/** Rebuilds whenever the rebuild signature changes, including down to 0 features (clears solids). */
function useAutoRebuild(
  doc: ProjectDocument,
  rebuild: { readonly rebuild: (lane: 'standard') => Promise<unknown> },
  featureCount: number,
  lastRebuild: RebuildResult | null,
): void {
  const last = useRef<RebuildTrigger>({ signature: '', featureCount: 0 });
  useEffect(() => {
    const next = { signature: rebuildSignature(doc), featureCount };
    const run = shouldAutoRebuild(last.current, next);
    last.current = next;
    if (run) void rebuild.rebuild('standard');
  }, [doc, rebuild, featureCount]);
  useEffect(() => {
    setActiveBuiltResults(lastRebuild);
    return () => {
      setActiveBuiltResults(null);
    };
  }, [lastRebuild]);
}

function componentHasBodyExcept(
  doc: ProjectDocument,
  importedCount: number,
  excludeFeatureId: NodeId | null,
): boolean {
  return (
    importedCount > 0 ||
    Object.values(doc.nodes).some(
      (node) =>
        node.kind === 'body' &&
        node.parentId === doc.activeComponentId &&
        node.sourceFeatureId !== excludeFeatureId,
    )
  );
}

function packModelWorkspace(deps: PackWorkspaceDeps): ModelWorkspace {
  const {
    runtime,
    s,
    features,
    solids,
    toolPreview,
    committedSolids,
    extrude,
    revolve,
    hole,
    fillet,
    moveGizmo,
    booleanSession,
  } = deps;
  return buildModelWorkspaceView({
    kernelStatus: s.kernelStatus,
    kernelError: s.kernelError,
    onRetryKernel: () => {
      void s.model.kernelHandle.init();
    },
    displayUnit: s.doc.units.displayUnit,
    displayPrecision: s.doc.units.precision,
    revolve,
    hasRevolveProfile: deps.hasRevolveProfile,
    features,
    featureStatuses: buildFeatureStatusMap(s.lastResult),
    rollback: s.component?.rollback ?? { mode: 'end' },
    ...packModelSelectionProps(s, solids, toolPreview, committedSolids),
    canHole: deps.canHole,
    hole,
    filterVisible: s.doc.activeSketchId === null,
    moveGizmo,
    booleanSession,
    ...packExtrudeBindings(deps, sketchIsOpen),
    ...bindTimeline(runtime, s.doc.activeComponentId, features.length),
    ...packWorkspaceActions({ doc: s.doc, ...deps }),
    ...buildFilletPackFields(
      s,
      features,
      extrude,
      fillet,
      moveGizmo,
      booleanSession,
      hole.cancelDraft,
      revolve.cancelDraft,
    ),
  });
}

/** Loads the kernel client chunk outside sketches; starts the kernel worker on the first Part-mode entry. */
function useModelEngineStart(
  activeSketchId: NodeId | null,
  appMode: 'sketch' | '3d-view' | 'model',
  kernelHandle: { readonly init: () => Promise<void> },
): void {
  useEffect(() => {
    if (activeSketchId === null) {
      void loadModelEngine().catch(() => undefined);
    }
  }, [activeSketchId]);
  // The kernel worker starts on the first Part-mode entry (or first kernel use), not at launch.
  useEffect(() => {
    if (appMode === 'model') {
      void kernelHandle.init();
    }
  }, [appMode, kernelHandle]);
}

function useModelToolSessions(deps: {
  readonly runtime: AppRuntime;
  readonly s: ReturnType<typeof useModelSubscriptions>;
  readonly features: ReturnType<typeof useModelSubscriptions>['features'];
  readonly solids: readonly WorldSolidMesh[];
  readonly sketchId: NodeId | null;
  readonly hasExtrudeProfile: boolean;
  readonly hasRevolveProfile: boolean;
  readonly hasBodyExcept: (id: NodeId | null) => boolean;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const {
    runtime,
    s,
    features,
    solids,
    sketchId,
    hasExtrudeProfile,
    hasRevolveProfile,
    hasBodyExcept,
    showToast,
  } = deps;
  const { extrude, fillet } = useExtrudeAndFilletSessions({
    runtime,
    s,
    sketchId,
    hasExtrudeProfile,
    hasBodyExcept,
    sketchHasProfile: (id) => sketchCanExtrude(runtime, id),
    showToast,
  });
  const snapSettings = useSyncExternalStore(
    runtime.snapSettings.subscribe,
    runtime.snapSettings.getSettings,
  );
  const holeCancelRef = useRef<() => void>(() => undefined);
  const revolveCancelRef = useRef<() => void>(() => undefined);
  const moveFieldOpenerRef = useRef<((key: MoveFieldKey) => void) | null>(null);
  const booleanSessionRef = useRef<(() => void) | null>(null);
  const moveGizmo = useMoveGizmoSession({
    runtime,
    doc: s.doc,
    camera: s.camera,
    viewport: s.viewport,
    solids,
    selectedSolids: s.selectedSolids,
    setSelectedSolids: s.setSelectedSolids,
    gridSizeMm: snapSettings.gridSizeMm,
    showToast,
    onBeforeOpen: () => {
      extrude.cancelDraft();
      revolveCancelRef.current();
      booleanSessionRef.current?.();
      holeCancelRef.current();
      fillet.cancelDraft();
    },
    onOpenNumericField: (key) => {
      moveFieldOpenerRef.current?.(key);
    },
  });
  const { booleanSession, hole, revolve } = usePartFeatureSessions({
    runtime,
    s,
    features,
    solids,
    hasRevolveProfile,
    hasBodyExcept,
    showToast,
    extrude,
    fillet,
    moveGizmo,
    holeCancelRef,
    revolveCancelRef,
  });
  booleanSessionRef.current = booleanSession.cancelBoolean;
  return { extrude, revolve, fillet, hole, moveGizmo, booleanSession, moveFieldOpenerRef };
}

function useDisplayWorldSolids(
  s: ReturnType<typeof useModelSubscriptions>,
  imported: ReturnType<typeof getImportedBodies>,
  committedSolids: readonly WorldSolidMesh[],
  previewSolids: readonly WorldSolidMesh[],
  sessions: PartToolSessionsPreviewInput,
) {
  const rawActive = activeToolPreviewFromPartSessions(sessions);
  const activeOpen = rawActive !== null;
  const activeEditId = rawActive?.editingFeatureId ?? null;
  const activeTone = rawActive?.tone ?? null;
  const activeToolPreview = useMemo<ToolPreviewSessionState | null>(
    () => (activeOpen ? { open: true, editingFeatureId: activeEditId, tone: activeTone } : null),
    [activeOpen, activeEditId, activeTone],
  );
  const solids = useMemo(
    () =>
      resolveDisplaySolids({
        doc: s.doc,
        preview: s.preview,
        imported,
        committedSolids,
        previewSolids,
        activeToolPreview,
        toSolids: toWorldSolids,
      }),
    [s.doc, s.preview, imported, committedSolids, previewSolids, activeToolPreview],
  );
  const toolPreview = useMemo(
    () => buildToolPreviewSpec(activeToolPreview, s.toolPreview),
    [activeToolPreview, s.toolPreview],
  );
  return { solids, toolPreview };
}

/** Subscribes to kernel rebuilds and drives Extrude, Revolve, Move, timeline, and model selection chrome. */
export function useModelWorkspace(
  runtime: AppRuntime,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
): ModelWorkspace {
  const s = useModelSubscriptions(runtime);
  const features = useMemo(() => s.features, [s.features]);
  const sketchId = findSketchForExtrude(s.doc, s.doc.activeSketchId);
  const hasExtrudeProfile = sketchCanExtrude(runtime, sketchId);
  const hasRevolveProfile = componentHasClosedSketch(s.doc);
  const draftSketchOpen = sketchIsOpen(runtime, sketchId);
  // Move rows alone never start the kernel: only geometry, boolean, and hole features build solids.
  const geometryCount = features.filter((feature) => feature.kind !== 'move').length;
  useAutoRebuild(s.doc, s.model.rebuild, geometryCount, s.lastResult);
  useModelEngineStart(s.doc.activeSketchId, s.appMode, s.model.kernelHandle);
  useEffect(() => {
    if (s.doc.activeSketchId === null) {
      void loadFilletFeature().catch(() => undefined);
    }
  }, [s.doc.activeSketchId]);

  const imported = useSyncExternalStore(subscribeImportedBodies, getImportedBodies);
  const committedSolids = useMemo(
    () => toWorldSolids(s.doc, s.meshes, false, imported),
    [s.doc, s.meshes, imported],
  );
  const previewSolids = useMemo(
    () => (s.preview ? toWorldSolids(s.doc, s.preview, true, imported) : committedSolids),
    [s.doc, s.preview, imported, committedSolids],
  );
  const [hoveredRegionId, setHoveredRegionId] = useHoveredRegionState();
  const modeView = useModeView(runtime);
  const ghostSketchIds = useMemo(() => partGhostSketchIds(s.doc, modeView), [s.doc, modeView]);
  const hasBodyExcept = (id: NodeId | null): boolean =>
    componentHasBodyExcept(s.doc, imported.length, id);
  const sessions = useModelToolSessions({
    runtime,
    s,
    features,
    solids: previewSolids,
    sketchId,
    hasExtrudeProfile,
    hasRevolveProfile,
    hasBodyExcept,
    showToast,
  });
  const { solids, toolPreview } = useDisplayWorldSolids(
    s,
    imported,
    committedSolids,
    previewSolids,
    partSessionsPreviewInput(sessions, s.externalToolPreview),
  );
  const canHole =
    solids.some((solid) => solid.featureId !== null) ||
    features.some(
      (f) => !f.suppressed && (f.kind === 'extrude' || f.kind === 'cut' || f.kind === 'revolve'),
    );
  return packModelWorkspace({
    runtime,
    s,
    features,
    solids,
    toolPreview,
    committedSolids,
    hasExtrudeProfile,
    sketchHasProfile: (id) => sketchCanExtrude(runtime, id),
    hasRevolveProfile,
    draftSketchOpen,
    hasBodyExcept,
    canHole,
    hoveredRegionId,
    setHoveredRegionId,
    ghostSketchIds,
    ...sessions,
  });
}
