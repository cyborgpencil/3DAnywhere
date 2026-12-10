import {
  toWorkspaceJson,
  type ImagePlacement,
  type MoveFeature,
  type NodeId,
  type PlaneSource,
  type Vec3,
  type WorkspaceJson,
  type WorkspaceToolPanel,
} from '@3da/core';
import type { ScaleImagePoint } from '../../../features/project-images/src/index';
import type { GizmoSnapMode } from '@3da/render';
import type { CombineRegionsSession } from '../machine/useCombineRegionsSession';
import type { HatchSession } from '../machine/useHatchSession';
import type { OffsetSession } from '../machine/useOffsetSession';
import type { ProjectSession } from '../machine/useProjectSession';
import type { StrokeOutlineSession } from '../machine/useStrokeOutlineSession';
import type { MoveGizmoSession } from '../model/useMoveGizmoSession';
import type { MoveSession } from '../move/useMoveSession';
import type { ProjectImageSessions } from '../images/useProjectImageSessions';
import { restoreDraft, type ToolPanelAdapter } from './toolPanelState';

export type ExtraToolSessions = {
  readonly move: Pick<MoveSession, 'open' | 'draft' | 'selectionName' | 'start' | 'updateDraft'> & {
    readonly editingFeatureId?: NodeId | null | undefined;
    readonly openEdit?: ((feature: MoveFeature) => void) | undefined;
  };
  readonly moveGizmo: Pick<
    MoveGizmoSession,
    'open' | 'canMove' | 'deltaMm' | 'snapMode' | 'openMove' | 'updateDeltaMm' | 'setSnapMode'
  > & {
    readonly editingFeatureId?: NodeId | null | undefined;
    readonly rotationDeg?: Vec3 | undefined;
    readonly openEditMove?: ((feature: MoveFeature) => void) | undefined;
    readonly updateRotationDeg?: ((patch: Partial<Vec3>) => void) | undefined;
  };
  readonly offset: Pick<OffsetSession, 'draft' | 'openOffset' | 'updateDraft'>;
  readonly hatch: Pick<HatchSession, 'draft' | 'openHatch' | 'updateDraft'>;
  readonly strokeOutline: Pick<StrokeOutlineSession, 'draft' | 'openStrokeOutline' | 'updateDraft'>;
  readonly combineRegions: Pick<
    CombineRegionsSession,
    'draft' | 'openCombineRegions' | 'updateDraft'
  >;
  readonly project: Pick<ProjectSession, 'draft' | 'openProject' | 'updateDraft'>;
  readonly projectImages?:
    | Pick<
        ProjectImageSessions,
        | 'placeDraft'
        | 'scaleDraft'
        | 'openPlace'
        | 'openScale'
        | 'updatePlaceDraft'
        | 'updateScaleDraft'
      >
    | undefined;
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
        : {
            tool: 'move',
            draft: toWorkspaceJson(move.draft),
            editingFeatureId: move.editingFeatureId ?? null,
          },
    reopen: (_tool, feature) => {
      if (feature !== undefined) {
        if (feature.kind !== 'move' || feature.targetKind === 'solid' || !move.openEdit) {
          return false;
        }
        move.openEdit(feature);
        return true;
      }
      if (move.selectionName === '') return false;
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
            draft: toWorkspaceJson({
              deltaMm: moveGizmo.deltaMm,
              rotationDeg: moveGizmo.rotationDeg ?? { x: 0, y: 0, z: 0 },
              snapMode: moveGizmo.snapMode,
            }),
            editingFeatureId: moveGizmo.editingFeatureId ?? null,
          }
        : null,
    reopen: (_tool, feature) => {
      if (feature !== undefined) {
        if (feature.kind !== 'move' || feature.targetKind !== 'solid' || !moveGizmo.openEditMove) {
          return false;
        }
        moveGizmo.openEditMove(feature);
        return true;
      }
      if (!moveGizmo.canMove) return false;
      moveGizmo.openMove();
      return true;
    },
    applyDraft: (panel) => {
      if (!isJsonRecord(panel.draft)) return true;
      if (!moveGizmo.open) return false;
      const delta = parseDelta(panel.draft.deltaMm);
      if (delta) moveGizmo.updateDeltaMm(delta);
      const rot = parseDelta(panel.draft.rotationDeg);
      if (rot && moveGizmo.updateRotationDeg) moveGizmo.updateRotationDeg(rot);
      if (isSnapMode(panel.draft.snapMode)) moveGizmo.setSnapMode(panel.draft.snapMode);
      return true;
    },
  };
}

function parseVec3(value: WorkspaceJson | undefined): Vec3 | null {
  if (!isJsonRecord(value)) return null;
  if (
    typeof value.x !== 'number' ||
    !Number.isFinite(value.x) ||
    typeof value.y !== 'number' ||
    !Number.isFinite(value.y) ||
    typeof value.z !== 'number' ||
    !Number.isFinite(value.z)
  ) {
    return null;
  }
  return { x: value.x, y: value.y, z: value.z };
}

function parsePlaneSource(value: WorkspaceJson | undefined): PlaneSource | null {
  if (!isJsonRecord(value) || typeof value.kind !== 'string') return null;
  if (
    value.kind === 'base' &&
    (value.plane === 'XY' || value.plane === 'XZ' || value.plane === 'YZ')
  ) {
    return { kind: 'base', plane: value.plane };
  }
  if (
    value.kind === 'offset' &&
    typeof value.referencePlaneId === 'string' &&
    typeof value.offsetMm === 'number' &&
    Number.isFinite(value.offsetMm)
  ) {
    return {
      kind: 'offset',
      referencePlaneId: value.referencePlaneId,
      offsetMm: value.offsetMm,
    };
  }
  if (
    value.kind === 'face' &&
    typeof value.featureId === 'string' &&
    typeof value.role === 'string'
  ) {
    return { kind: 'face', featureId: value.featureId, role: value.role };
  }
  return null;
}

function parsePlacePlacement(
  raw: WorkspaceJson | undefined,
  fallback: ImagePlacement,
): ImagePlacement {
  if (!isJsonRecord(raw)) return fallback;
  const restored = restoreDraft(
    raw,
    fallback,
    new Set(['planeSource', 'originMm', 'normal', 'xAxis']),
  ) as ImagePlacement;
  const planeSource = parsePlaneSource(raw.planeSource) ?? restored.planeSource;
  const originMm = parseVec3(raw.originMm) ?? restored.originMm;
  const normal = parseVec3(raw.normal) ?? restored.normal;
  const xAxis = parseVec3(raw.xAxis) ?? restored.xAxis;
  return { ...restored, planeSource, originMm, normal, xAxis };
}

function parseScalePoint(value: WorkspaceJson | undefined): ScaleImagePoint | null {
  if (!isJsonRecord(value) || !isJsonRecord(value.planeMm) || !isJsonRecord(value.pixel)) {
    return null;
  }
  const { x: mx, y: my } = value.planeMm;
  const { x: px, y: py } = value.pixel;
  if (
    typeof mx !== 'number' ||
    !Number.isFinite(mx) ||
    typeof my !== 'number' ||
    !Number.isFinite(my) ||
    typeof px !== 'number' ||
    !Number.isFinite(px) ||
    typeof py !== 'number' ||
    !Number.isFinite(py)
  ) {
    return null;
  }
  return { planeMm: { x: mx, y: my }, pixel: { x: px, y: py } };
}

function imagePlaceAdapter(
  images: NonNullable<ExtraToolSessions['projectImages']>,
): ToolPanelAdapter {
  return {
    tools: ['image-place'],
    capture: () =>
      images.placeDraft === null
        ? null
        : {
            tool: 'image-place',
            draft: toWorkspaceJson(images.placeDraft),
            editingFeatureId: null,
          },
    reopen: (_tool, _feature, panel) => {
      if (!isJsonRecord(panel?.draft) || typeof panel.draft.imageId !== 'string') return false;
      images.openPlace(panel.draft.imageId);
      return true;
    },
    applyDraft: (panel) => {
      const current = images.placeDraft;
      if (!isJsonRecord(panel.draft)) return true;
      if (current === null) return false;
      const patched = restoreDraft(panel.draft, current, new Set(['imageId', 'pickingFace']));
      const placement = parsePlacePlacement(panel.draft.placement, current.placement);
      images.updatePlaceDraft({ ...patched, placement, pickingFace: false });
      return true;
    },
  };
}

function imageScaleAdapter(
  images: NonNullable<ExtraToolSessions['projectImages']>,
): ToolPanelAdapter {
  return {
    tools: ['image-scale'],
    capture: () =>
      images.scaleDraft === null
        ? null
        : {
            tool: 'image-scale',
            draft: toWorkspaceJson(images.scaleDraft),
            editingFeatureId: null,
          },
    reopen: (_tool, _feature, panel) => {
      if (!isJsonRecord(panel?.draft) || typeof panel.draft.imageId !== 'string') return false;
      images.openScale(panel.draft.imageId);
      return true;
    },
    applyDraft: (panel) => {
      const current = images.scaleDraft;
      if (!isJsonRecord(panel.draft)) return true;
      if (current === null) return false;
      const dist = panel.draft.distanceMm;
      const p1 = parseScalePoint(panel.draft.point1);
      const p2 = parseScalePoint(panel.draft.point2);
      images.updateScaleDraft({
        ...(typeof dist === 'number' && Number.isFinite(dist) && dist > 0
          ? { distanceMm: dist }
          : {}),
        ...(p1 ? { point1: p1 } : {}),
        ...(p2 ? { point2: p2 } : {}),
      });
      return true;
    },
  };
}

/** Adapters for Move (card + 3D gizmo), Modify / Project sketch artwork tools, and image Place/Scale. */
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
    ...(sessions.projectImages
      ? [imagePlaceAdapter(sessions.projectImages), imageScaleAdapter(sessions.projectImages)]
      : []),
  ];
}
