import type { Feature, NodeId, ProjectDocument, Vec3, Vec3Mm } from '@3da/core';
import type { ToolPreviewSpec, ToolPreviewTone, WorldSolidMesh } from '@3da/render';
import type { ExternalToolPreviewSession } from './externalToolPreviewStore';
import type { BodyMeshView } from './rebuildController';

export type ToolPreviewMeshSource = { readonly mesh: WorldSolidMesh['mesh'] };

export type ToolPreviewSessionState = {
  readonly open: boolean;
  readonly editingFeatureId: NodeId | null;
  readonly tone: ToolPreviewTone | null;
  readonly meshes?: readonly ToolPreviewMeshSource[] | undefined;
  readonly cutMeshes?: readonly ToolPreviewMeshSource[] | undefined;
  readonly offsetMm?: Vec3Mm | undefined;
  readonly rotationDeg?: Vec3 | undefined;
  readonly scale?: Vec3 | undefined;
  readonly pivotMm?: Vec3Mm | undefined;
  readonly overrideFeatures?: readonly Feature[] | undefined;
};

export type PartToolSessionsPreviewInput = {
  readonly extrude: {
    readonly draft: object | null;
    readonly editingFeatureId: NodeId | null;
    readonly toolPreviewTone: ToolPreviewTone | null;
  };
  readonly revolve: {
    readonly open: boolean;
    readonly editingFeatureId: NodeId | null;
    readonly toolPreviewTone: ToolPreviewTone | null;
  };
  readonly fillet: {
    readonly draft: object | null;
    readonly editingFeatureId: NodeId | null;
    readonly toolPreviewTone: ToolPreviewTone | null;
  };
  readonly hole: {
    readonly draft: object | null;
    readonly editingFeatureId: NodeId | null;
    readonly toolPreviewTone: ToolPreviewTone | null;
    readonly meshes?: readonly ToolPreviewMeshSource[] | undefined;
  };
  readonly split: {
    readonly open: boolean;
    readonly editingFeatureId: NodeId | null;
    readonly toolPreviewTone: ToolPreviewTone | null;
    readonly meshes?: readonly ToolPreviewMeshSource[] | undefined;
    readonly cutMeshes?: readonly ToolPreviewMeshSource[] | undefined;
    readonly offsetMm?: Vec3Mm | undefined;
    readonly rotationDeg?: Vec3 | undefined;
    readonly scale?: Vec3 | undefined;
    readonly pivotMm?: Vec3Mm | undefined;
    readonly overrideFeatures?: readonly Feature[] | undefined;
  };
  readonly boolean: {
    readonly open: boolean;
    readonly editingFeatureId: NodeId | null;
    readonly toolPreviewTone: ToolPreviewTone | null;
  };
  readonly bridge?:
    | {
        readonly open: boolean;
        readonly editingFeatureId: NodeId | null;
        readonly toolPreviewTone: ToolPreviewTone | null;
      }
    | undefined;
};

/** Adds the Split (external store) and Boolean overlay states to the in-workspace tool sessions. */
export function partSessionsPreviewInput(
  sessions: Omit<PartToolSessionsPreviewInput, 'split' | 'boolean'> & {
    readonly booleanSession: {
      readonly open: boolean;
      readonly editingFeatureId: NodeId | null;
      readonly toolPreviewTone: ToolPreviewTone | null;
    };
    readonly bridge?:
      | {
          readonly open: boolean;
          readonly editingFeatureId: NodeId | null;
          readonly toolPreviewTone: ToolPreviewTone | null;
        }
      | undefined;
  },
  externalToolPreview: ExternalToolPreviewSession | null,
): PartToolSessionsPreviewInput {
  return {
    extrude: sessions.extrude,
    revolve: sessions.revolve,
    fillet: sessions.fillet,
    hole: sessions.hole,
    split: {
      open: externalToolPreview !== null,
      editingFeatureId: externalToolPreview?.editingFeatureId ?? null,
      toolPreviewTone: externalToolPreview?.tone ?? null,
      meshes: externalToolPreview?.meshes,
      cutMeshes: externalToolPreview?.cutMeshes,
      offsetMm: externalToolPreview?.offsetMm,
      rotationDeg: externalToolPreview?.rotationDeg,
      scale: externalToolPreview?.scale,
      pivotMm: externalToolPreview?.pivotMm,
      overrideFeatures: externalToolPreview?.overrideFeatures,
    },
    boolean: {
      open: sessions.booleanSession.open,
      editingFeatureId: sessions.booleanSession.editingFeatureId,
      toolPreviewTone: sessions.booleanSession.toolPreviewTone,
    },
    bridge: sessions.bridge,
  };
}

/** Returns the first active tool-preview session (at most one Part panel is open at a time). */
export function findActiveToolPreviewSession(
  sessions: readonly ToolPreviewSessionState[],
): ToolPreviewSessionState | null {
  return sessions.find((session) => session.open) ?? null;
}

/** Collects tool-preview states from Part tool sessions and returns the active one, if any. */
export function activeToolPreviewFromPartSessions(
  sessions: PartToolSessionsPreviewInput,
): ToolPreviewSessionState | null {
  return findActiveToolPreviewSession([
    {
      open: sessions.extrude.draft !== null,
      editingFeatureId: sessions.extrude.editingFeatureId,
      tone: sessions.extrude.toolPreviewTone,
    },
    {
      open: sessions.revolve.open,
      editingFeatureId: sessions.revolve.editingFeatureId,
      tone: sessions.revolve.toolPreviewTone,
    },
    {
      open: sessions.fillet.draft !== null,
      editingFeatureId: sessions.fillet.editingFeatureId,
      tone: sessions.fillet.toolPreviewTone,
    },
    {
      open: sessions.hole.draft !== null,
      editingFeatureId: sessions.hole.editingFeatureId,
      tone: sessions.hole.toolPreviewTone,
      meshes: sessions.hole.meshes,
    },
    {
      open: sessions.split.open,
      editingFeatureId: sessions.split.editingFeatureId,
      tone: sessions.split.toolPreviewTone,
      meshes: sessions.split.meshes,
      cutMeshes: sessions.split.cutMeshes,
      offsetMm: sessions.split.offsetMm,
      rotationDeg: sessions.split.rotationDeg,
      scale: sessions.split.scale,
      pivotMm: sessions.split.pivotMm,
      overrideFeatures: sessions.split.overrideFeatures,
    },
    {
      open: sessions.boolean.open,
      editingFeatureId: sessions.boolean.editingFeatureId,
      tone: sessions.boolean.toolPreviewTone,
    },
    ...(sessions.bridge
      ? [
          {
            open: sessions.bridge.open,
            editingFeatureId: sessions.bridge.editingFeatureId,
            tone: sessions.bridge.toolPreviewTone,
          },
        ]
      : []),
  ]);
}

/** Builds the translucent overlay spec for the active tool-preview session, or null when closed/invalid. */
export function buildToolPreviewSpec(
  active: ToolPreviewSessionState | null,
  toolPreviewMeshes: readonly BodyMeshView[] | null,
): ToolPreviewSpec | null {
  if (!active || active.tone === null) return null;
  const views = active.meshes ?? toolPreviewMeshes ?? [];
  return {
    meshes: views.map((view) => view.mesh),
    ...(active.cutMeshes && active.cutMeshes.length > 0
      ? { cutMeshes: active.cutMeshes.map((view) => view.mesh) }
      : {}),
    tone: active.tone,
    ...(active.offsetMm ? { offsetMm: active.offsetMm } : {}),
    ...(active.rotationDeg ? { rotationDeg: active.rotationDeg } : {}),
    ...(active.scale ? { scale: active.scale } : {}),
    ...(active.pivotMm ? { pivotMm: active.pivotMm } : {}),
  };
}

/**
 * Resolves the opaque world solids to render alongside the optional tool-body overlay:
 * - No v2 tool open: show `previewSolids` (legacy Part tools keep existing preview behaviour).
 * - Re-editing an existing feature with a ready preview: show the rebuilt opaque preview.
 * - Creating a new feature (or waiting for re-edit preview): keep `committedSolids` unchanged.
 */
export function resolveDisplaySolids<TImported>(args: {
  readonly doc: ProjectDocument;
  readonly preview: readonly BodyMeshView[] | null;
  readonly committedViews?: readonly BodyMeshView[] | undefined;
  readonly imported: TImported;
  readonly committedSolids: readonly WorldSolidMesh[];
  readonly previewSolids: readonly WorldSolidMesh[];
  readonly activeToolPreview: ToolPreviewSessionState | null;
  readonly toSolids: (
    doc: ProjectDocument,
    views: readonly BodyMeshView[],
    preview: boolean,
    imported: TImported,
    meshRevision?: number,
    options?: {
      readonly includeHidden?: boolean | undefined;
      readonly overrideFeatures?: readonly Feature[] | undefined;
    },
  ) => WorldSolidMesh[];
  readonly meshRevision?: number | undefined;
}): readonly WorldSolidMesh[] {
  if (!args.activeToolPreview) return args.previewSolids;
  if (
    args.activeToolPreview.editingFeatureId !== null &&
    (args.preview || args.activeToolPreview.overrideFeatures)
  ) {
    return args.toSolids(
      args.doc,
      args.preview ?? args.committedViews ?? [],
      false,
      args.imported,
      args.meshRevision,
      args.activeToolPreview.overrideFeatures
        ? { overrideFeatures: args.activeToolPreview.overrideFeatures }
        : undefined,
    );
  }
  return args.committedSolids;
}
