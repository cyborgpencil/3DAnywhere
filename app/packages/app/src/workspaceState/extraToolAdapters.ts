import { toWorkspaceJson, type WorkspaceJson, type WorkspaceToolPanel } from '@3da/core';
import type { GizmoSnapMode } from '@3da/render';
import type { CombineRegionsSession } from '../machine/useCombineRegionsSession';
import type { HatchSession } from '../machine/useHatchSession';
import type { OffsetSession } from '../machine/useOffsetSession';
import type { ProjectSession } from '../machine/useProjectSession';
import type { StrokeOutlineSession } from '../machine/useStrokeOutlineSession';
import type { MoveGizmoSession } from '../model/useMoveGizmoSession';
import type { MoveSession } from '../move/useMoveSession';
import { restoreDraft, type ToolPanelAdapter } from './toolPanelState';

export type ExtraToolSessions = {
  readonly move: Pick<MoveSession, 'open' | 'draft' | 'selectionName' | 'start' | 'updateDraft'>;
  readonly moveGizmo: Pick<
    MoveGizmoSession,
    'open' | 'canMove' | 'deltaMm' | 'snapMode' | 'openMove' | 'updateDeltaMm' | 'setSnapMode'
  >;
  readonly offset: Pick<OffsetSession, 'draft' | 'openOffset' | 'updateDraft'>;
  readonly hatch: Pick<HatchSession, 'draft' | 'openHatch' | 'updateDraft'>;
  readonly strokeOutline: Pick<StrokeOutlineSession, 'draft' | 'openStrokeOutline' | 'updateDraft'>;
  readonly combineRegions: Pick<
    CombineRegionsSession,
    'draft' | 'openCombineRegions' | 'updateDraft'
  >;
  readonly project: Pick<ProjectSession, 'draft' | 'openProject' | 'updateDraft'>;
};

type ArtworkDraftSession<D extends { readonly sketchId: string }> = {
  readonly draft: D | null;
  readonly updateDraft: (patch: Partial<D>) => void;
};

function artworkAdapter<D extends { readonly sketchId: string }>(config: {
  readonly tool: string;
  readonly session: ArtworkDraftSession<D>;
  readonly open: () => void;
  readonly omitKeys?: readonly string[];
}): ToolPanelAdapter {
  const { tool, session, open, omitKeys = [] } = config;
  const skipped = new Set(['sketchId', ...omitKeys]);
  return {
    tools: [tool],
    capture: () =>
      session.draft === null
        ? null
        : { tool, draft: toWorkspaceJson(session.draft), editingFeatureId: null },
    reopen: (_tool, feature) => {
      if (feature !== undefined) return false;
      open();
      return true;
    },
    applyDraft: (panel: WorkspaceToolPanel) => {
      const current = session.draft;
      if (typeof panel.draft !== 'object' || panel.draft === null) return true;
      if (current === null) return false;
      session.updateDraft(restoreDraft(panel.draft, current, skipped));
      return true;
    },
  };
}

function moveCardAdapter(move: ExtraToolSessions['move']): ToolPanelAdapter {
  return {
    tools: ['move'],
    capture: () =>
      move.draft === null
        ? null
        : { tool: 'move', draft: toWorkspaceJson(move.draft), editingFeatureId: null },
    reopen: (_tool, feature) => {
      if (feature !== undefined || move.selectionName === '') return false;
      move.start();
      return true;
    },
    applyDraft: (panel) => {
      const current = move.draft;
      if (typeof panel.draft !== 'object' || panel.draft === null) return true;
      if (current === null) return false;
      move.updateDraft(restoreDraft(panel.draft, current));
      return true;
    },
  };
}

function isSnapMode(value: unknown): value is GizmoSnapMode {
  return value === 'off' || value === '1mm' || value === 'grid';
}

function isJsonRecord(
  value: WorkspaceJson | undefined,
): value is { readonly [key: string]: WorkspaceJson } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseDelta(
  value: WorkspaceJson | undefined,
): { x?: number; y?: number; z?: number } | null {
  if (!isJsonRecord(value)) return null;
  const out: { x?: number; y?: number; z?: number } = {};
  if (typeof value.x === 'number' && Number.isFinite(value.x)) out.x = value.x;
  if (typeof value.y === 'number' && Number.isFinite(value.y)) out.y = value.y;
  if (typeof value.z === 'number' && Number.isFinite(value.z)) out.z = value.z;
  return out;
}

function moveGizmoAdapter(moveGizmo: ExtraToolSessions['moveGizmo']): ToolPanelAdapter {
  return {
    tools: ['move-gizmo'],
    capture: () =>
      moveGizmo.open
        ? {
            tool: 'move-gizmo',
            draft: toWorkspaceJson({ deltaMm: moveGizmo.deltaMm, snapMode: moveGizmo.snapMode }),
            editingFeatureId: null,
          }
        : null,
    reopen: (_tool, feature) => {
      if (feature !== undefined || !moveGizmo.canMove) return false;
      moveGizmo.openMove();
      return true;
    },
    applyDraft: (panel) => {
      if (!isJsonRecord(panel.draft)) return true;
      if (!moveGizmo.open) return false;
      const delta = parseDelta(panel.draft.deltaMm);
      if (delta) moveGizmo.updateDeltaMm(delta);
      if (isSnapMode(panel.draft.snapMode)) moveGizmo.setSnapMode(panel.draft.snapMode);
      return true;
    },
  };
}

/** Adapters for Move (card + 3D gizmo) and Modify / Project sketch artwork tools. */
export function buildExtraToolAdapters(sessions: ExtraToolSessions): readonly ToolPanelAdapter[] {
  return [
    moveGizmoAdapter(sessions.moveGizmo),
    moveCardAdapter(sessions.move),
    artworkAdapter({
      tool: 'offset',
      session: sessions.offset,
      open: sessions.offset.openOffset,
    }),
    artworkAdapter({
      tool: 'hatch',
      session: sessions.hatch,
      open: sessions.hatch.openHatch,
    }),
    artworkAdapter({
      tool: 'stroke-outline',
      session: sessions.strokeOutline,
      open: sessions.strokeOutline.openStrokeOutline,
    }),
    artworkAdapter({
      tool: 'combine-regions',
      session: sessions.combineRegions,
      open: sessions.combineRegions.openCombineRegions,
    }),
    artworkAdapter({
      tool: 'project',
      session: sessions.project,
      open: sessions.project.openProject,
      omitKeys: ['picks'],
    }),
  ];
}
