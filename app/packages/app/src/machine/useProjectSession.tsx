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
import { useRegisteredArtworkSession } from './artworkSessionHelpers';
import type { ShowToast } from '../files/projectFileActions';
import { applyModeViewToSolids, modeViewFor } from '../modeView/modeViewScene';
import { useModeView } from '../modeView/useModeView';
import { filtersForMode } from '../model/selectionFilters';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { AppRuntime } from '../runtime';
import { getLoadedWorldView, loadWorldView } from '../world/worldViewLoader';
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

function projectBodyName(
  doc: ProjectDocument,
  ghostSolids: readonly WorldSolidMesh[],
  handleId: string,
): string {
  const bodyId = ghostSolids.find((s) => s.handleId === handleId)?.bodyId ?? '';
  const name = (doc.nodes[bodyId] as { readonly name?: string } | undefined)?.name;
  return name !== undefined && name !== '' ? name : 'Body';
}

function tapProjectPick(
  curr: ProjectDraft,
  event: ToolEvent,
  live: {
    readonly ghostSolids: readonly WorldSolidMesh[];
    readonly camera: CameraState;
    readonly viewport: ViewportRect;
  },
  updateDraft: (patch: Partial<ProjectDraft>) => void,
): boolean {
  if (event.kind !== 'tap') return false;
  const world = getLoadedWorldView();
  const feature = getLoadedProjectFeature();
  if (!world || !feature) {
    void Promise.all([loadWorldView(), loadProjectFeature()]).catch(() => undefined);
    return true;
  }
  const hit = world.pickWorldSolid({
    camera: live.camera,
    viewport: live.viewport,
    pointerPx: event.position,
    solids: live.ghostSolids,
    filters: FILTERS[curr.pick],
  });
  const item = hit ? hitToPick(hit, curr.pick) : null;
  if (item) updateDraft({ picks: feature.togglePick(curr.picks, item) });
  return true;
}

function renderProjectChrome(args: {
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly model: ProjectModel;
  readonly ghostSolids: readonly WorldSolidMesh[];
  readonly bodyName: (handleId: string) => string;
  readonly showToast: ShowToast;
  readonly s: {
    readonly draft: ProjectDraft | null;
    readonly updateDraft: (patch: Partial<ProjectDraft>) => void;
    readonly setCanApply: (ok: boolean) => void;
    readonly apply: () => void;
    readonly cancel: () => boolean;
  };
}): ReactElement | null {
  const { s, doc } = args;
  const sketch = s.draft ? getSketchNode(doc, s.draft.sketchId) : undefined;
  return s.draft && sketch ? (
    <LazyProjectChrome
      doc={doc}
      sketch={sketch}
      camera={args.camera}
      viewport={args.viewport}
      draft={s.draft}
      bodies={args.model.builtMeshes ?? []}
      hasGhostBodies={args.ghostSolids.length > 0}
      bodyName={args.bodyName}
      showToast={args.showToast}
      onUpdateDraft={s.updateDraft}
      onApply={s.apply}
      onCancel={s.cancel}
      onCanApplyChange={s.setCanApply}
    />
  ) : null;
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
  const modeView = useModeView(runtime);
  const ghostSolids = useMemo(
    () =>
      applyModeViewToSolids(model.solids, modeViewFor(modeView, 'sketch')).filter((s) => s.ghost),
    [model.solids, modeView],
  );
  const liveRef = useRef({ ghostSolids, model, camera, viewport });
  liveRef.current = { ghostSolids, model, camera, viewport };
  useProjectionSync(runtime, model.builtMeshes);
  const s = useRegisteredArtworkSession<ProjectDraft, ProjectFeatureModule>({
    sessionId: 'project-session',
    runtime,
    doc,
    showToast,
    onBeforeOpen,
    missingSketchMessage: 'Open a sketch before using Project.',
    loadErrorMessage: 'Project tool could not be loaded.',
    getLoadedMod: getLoadedProjectFeature,
    loadMod: useCallback(() => Promise.all([loadProjectFeature(), loadWorldView()]), []),
    commitLoadMod: loadProjectFeature,
    createInitialDraft: createInitialProjectDraft,
    canCommit: useCallback((d) => d.picks.length > 0, []),
    commitWithMod: useCallback(
      (mod, cur, clear) => {
        commitProject(mod, runtime, cur, liveRef.current.model.builtMeshes ?? [], showToast, clear);
      },
      [runtime, showToast],
    ),
    onTapDraft: useCallback((cur, ev, upd) => tapProjectPick(cur, ev, liveRef.current, upd), []),
  });
  useProjectHighlight(s.draft, model);
  const bodyName = useCallback(
    (handleId: string): string => projectBodyName(doc, liveRef.current.ghostSolids, handleId),
    [doc],
  );
  return {
    open: s.draft !== null,
    draft: s.draft,
    canApply: s.canApply,
    openProject: s.open,
    updateDraft: s.updateDraft,
    applyProject: s.apply,
    cancelProject: s.cancel,
    onTap: s.onTap,
    renderChrome: () =>
      renderProjectChrome({ doc, camera, viewport, model, ghostSolids, bodyName, showToast, s }),
  };
}
