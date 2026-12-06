import { useCallback, useEffect, useMemo, useRef, type ReactElement } from 'react';
import {
  addSketchEntitiesCommand,
  getSketchNode,
  type CameraState,
  type ProjectDocument,
  type ToolEvent,
} from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { ViewportRect } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import { applyModeViewToSolids, modeViewFor } from '../modeView/modeViewScene';
import { useModeView } from '../modeView/useModeView';
import { filtersForMode } from '../model/selectionFilters';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { AppRuntime } from '../runtime';
import { getLoadedWorldView, loadWorldView } from '../world/worldViewLoader';
import { prepareArtworkToolOpen, useArtworkDraftState } from './artworkSessionHelpers';
import { LazyProjectChrome } from './LazyProjectChrome';
import { computeProjection, createInitialProjectDraft, type ProjectDraft } from './projectCompute';
import {
  getLoadedProjectFeature,
  loadProjectFeature,
  type ProjectFeatureModule,
} from './projectLoader';
import { useProjectionSync } from './useProjectionSync';
import type { ProjectPickItem, ProjectPickKind } from './projectTypes';

export type ProjectSession = {
  readonly open: boolean;
  readonly draft: ProjectDraft | null;
  readonly canApply: boolean;
  readonly openProject: () => void;
  readonly updateDraft: (patch: Partial<ProjectDraft>) => void;
  readonly applyProject: () => void;
  readonly cancelProject: () => boolean;
  readonly onTap: (event: ToolEvent) => boolean;
  readonly renderChrome: () => ReactElement | null;
};

export type ProjectModel = Pick<ModelWorkspace, 'solids' | 'builtMeshes' | 'setSelectedSolids'>;

const FILTERS: Readonly<Record<ProjectPickKind, ReturnType<typeof filtersForMode>>> = {
  edges: filtersForMode('edge'),
  faces: filtersForMode('face'),
  points: filtersForMode('vertex'),
  body: filtersForMode('body'),
};

function hitToPick(hit: ModelSelectionRef, kind: ProjectPickKind): ProjectPickItem | null {
  if (kind === 'edges' && hit.kind === 'edge' && hit.edgeId !== undefined) {
    return { kind: 'edge', handleId: hit.handleId, edgeId: hit.edgeId };
  }
  if (kind === 'faces' && hit.kind === 'face' && hit.faceId !== undefined) {
    return { kind: 'face', handleId: hit.handleId, faceId: hit.faceId };
  }
  if (kind === 'points' && hit.kind === 'vertex' && hit.pointMm) {
    return { kind: 'vertex', handleId: hit.handleId, pointMm: hit.pointMm, vertexId: hit.vertexId };
  }
  if (kind === 'body' && hit.kind === 'body') return { kind: 'body', handleId: hit.handleId };
  return null;
}

function pickToRef(item: ProjectPickItem): ModelSelectionRef {
  if (item.kind === 'edge') return { kind: 'edge', handleId: item.handleId, edgeId: item.edgeId };
  if (item.kind === 'face') return { kind: 'face', handleId: item.handleId, faceId: item.faceId };
  if (item.kind === 'vertex') {
    return {
      kind: 'vertex',
      handleId: item.handleId,
      vertexId: item.vertexId,
      pointMm: item.pointMm,
    };
  }
  return { kind: 'body', handleId: item.handleId };
}

function commitProject(
  mod: ProjectFeatureModule,
  runtime: AppRuntime,
  draft: ProjectDraft,
  bodies: NonNullable<ProjectModel['builtMeshes']>,
  showToast: ShowToast,
  clear: () => void,
): void {
  const doc = runtime.store.getDocument();
  const geometry = computeProjection(mod, doc, draft, bodies);
  const built = mod.buildProjectEntities(geometry, draft.result, runtime.nextId);
  if (built.entities.length === 0) {
    showToast('Nothing to project: the picks do not land on this sketch plane.', 'warn');
    return;
  }
  runtime.store.dispatchBatch('Project', [
    addSketchEntitiesCommand(draft.sketchId, built.entities),
  ]);
  clear();
  const parts: string[] = [];
  if (built.linked > 0) parts.push(`${String(built.linked)} linked`);
  if (built.copied > 0) parts.push(`${String(built.copied)} copied`);
  if (built.strayPoints > 0) parts.push(`${String(built.strayPoints)} points`);
  showToast(`Project \u00b7 ${parts.join(', ')} added`);
}

function useProjectHighlight(draft: ProjectDraft | null, model: ProjectModel): void {
  const modelRef = useRef(model);
  modelRef.current = model;
  const picks = draft?.picks;
  const open = draft !== null;
  useEffect(() => {
    if (!open) return;
    modelRef.current.setSelectedSolids(() => (picks ?? []).map(pickToRef));
  }, [open, picks]);
  useEffect(
    () => () => {
      modelRef.current.setSelectedSolids(() => []);
    },
    [open],
  );
}

type LiveRefs = {
  readonly current: {
    readonly ghostSolids: readonly WorldSolidMesh[];
    readonly model: ProjectModel;
    readonly camera: CameraState;
    readonly viewport: ViewportRect;
  };
};

function useProjectApply(
  runtime: AppRuntime,
  showToast: ShowToast,
  draftRef: { readonly current: ProjectDraft | null },
  live: LiveRefs,
  clear: () => void,
): () => void {
  return useCallback(() => {
    const current = draftRef.current;
    if (!current || current.picks.length === 0) return;
    const bodies = live.current.model.builtMeshes ?? [];
    const loaded = getLoadedProjectFeature();
    if (loaded) {
      commitProject(loaded, runtime, current, bodies, showToast, clear);
      return;
    }
    void loadProjectFeature().then(
      (mod) => {
        if (draftRef.current !== null) {
          commitProject(mod, runtime, draftRef.current, bodies, showToast, clear);
        }
      },
      () => {
        showToast('Project tool could not be loaded.', 'warn');
      },
    );
  }, [clear, draftRef, live, runtime, showToast]);
}

function useProjectTap(
  draftRef: { readonly current: ProjectDraft | null },
  live: LiveRefs,
  updateDraft: (patch: Partial<ProjectDraft>) => void,
): (event: ToolEvent) => boolean {
  return useCallback(
    (event: ToolEvent): boolean => {
      const curr = draftRef.current;
      if (!curr || event.kind !== 'tap') return false;
      const world = getLoadedWorldView();
      const feature = getLoadedProjectFeature();
      if (!world || !feature) {
        void Promise.all([loadWorldView(), loadProjectFeature()]).catch(() => undefined);
        return true;
      }
      const l = live.current;
      const hit = world.pickWorldSolid({
        camera: l.camera,
        viewport: l.viewport,
        pointerPx: event.position,
        solids: l.ghostSolids,
        filters: FILTERS[curr.pick],
      });
      const item = hit ? hitToPick(hit, curr.pick) : null;
      if (item) updateDraft({ picks: feature.togglePick(curr.picks, item) });
      return true;
    },
    [draftRef, live, updateDraft],
  );
}

function projectBodyName(
  doc: ProjectDocument,
  ghostSolids: readonly WorldSolidMesh[],
  handleId: string,
): string {
  const bodyId = ghostSolids.find((s) => s.handleId === handleId)?.bodyId ?? '';
  const name = (doc.nodes[bodyId] as { readonly name?: string } | undefined)?.name;
  return name !== undefined && name !== '' ? name : 'Body';
}

/** Eager session controller for Project (Shift+P); the card, preview and math load lazily. */
export function useProjectSession(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly showToast: ShowToast;
  readonly onBeforeOpen: () => void;
  readonly model: ProjectModel;
}): ProjectSession {
  const { runtime, doc, camera, viewport, showToast, onBeforeOpen, model } = deps;
  const { draft, setDraft, draftRef, canApply, setCanApply, clear, updateDraft } =
    useArtworkDraftState<ProjectDraft>(doc.activeSketchId);
  const modeView = useModeView(runtime);
  const ghostSolids = useMemo(
    () =>
      applyModeViewToSolids(model.solids, modeViewFor(modeView, 'sketch')).filter((s) => s.ghost),
    [model.solids, modeView],
  );
  const liveRef = useRef({ ghostSolids, model, camera, viewport });
  liveRef.current = { ghostSolids, model, camera, viewport };
  useProjectHighlight(draft, model);
  useProjectionSync(runtime, model.builtMeshes);
  const openProject = useCallback(() => {
    const sketchId = prepareArtworkToolOpen({
      runtime,
      preload: () => Promise.all([loadProjectFeature(), loadWorldView()]),
      missingSketchMessage: 'Open a sketch before using Project.',
      showToast,
      onBeforeOpen,
    });
    if (!sketchId) return;
    const next = createInitialProjectDraft(sketchId);
    draftRef.current = next;
    setDraft(next);
  }, [draftRef, onBeforeOpen, runtime, setDraft, showToast]);
  const applyProject = useProjectApply(runtime, showToast, draftRef, liveRef, clear);
  const cancelProject = useCallback((): boolean => {
    if (draftRef.current === null) return false;
    clear();
    return true;
  }, [clear, draftRef]);
  const onTap = useProjectTap(draftRef, liveRef, updateDraft);
  const bodyName = useCallback(
    (handleId: string): string => projectBodyName(doc, liveRef.current.ghostSolids, handleId),
    [doc],
  );
  const sketch = draft ? getSketchNode(doc, draft.sketchId) : undefined;
  const renderChrome = (): ReactElement | null =>
    draft && sketch ? (
      <LazyProjectChrome
        doc={doc}
        sketch={sketch}
        camera={camera}
        viewport={viewport}
        draft={draft}
        bodies={model.builtMeshes ?? []}
        hasGhostBodies={ghostSolids.length > 0}
        bodyName={bodyName}
        showToast={showToast}
        onUpdateDraft={updateDraft}
        onApply={applyProject}
        onCancel={cancelProject}
        onCanApplyChange={setCanApply}
      />
    ) : null;
  return {
    open: draft !== null,
    draft,
    canApply,
    openProject,
    updateDraft,
    applyProject,
    cancelProject,
    onTap,
    renderChrome,
  };
}
