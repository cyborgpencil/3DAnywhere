import {
  WORKSPACE_VERSION,
  type CameraState,
  type ModeId,
  type NodeId,
  type ParamFieldState,
  type ProjectDocument,
  type ProjectWorkspace,
  type WorkspaceJson,
  type WorkspaceMeasurement,
  type WorkspaceNavigation,
  type WorkspaceSketchTool,
  type WorkspaceToolPanel,
} from '@3da/core';

export type WorkspaceCaptureInput = {
  readonly doc: ProjectDocument;
  readonly uiMode: ModeId;
  readonly activeToolId: string | null;
  readonly paramValues: Readonly<Record<string, ParamFieldState>>;
  readonly toolPanel: WorkspaceToolPanel | null;
  readonly modeStates?: Readonly<Record<string, WorkspaceJson>> | undefined;
  readonly outliner: {
    readonly open: boolean;
    readonly docked: boolean;
    readonly selectedNodeId: NodeId | null;
  };
  readonly featuresOpen: boolean;
  readonly camera: CameraState;
  readonly viewLock: string | null;
  readonly selectMode: string;
  readonly xray: boolean;
  readonly selectedSolids: readonly { readonly kind: string; readonly handleId: string }[];
  readonly solids: readonly { readonly handleId: string; readonly featureId: string | null }[];
  readonly sketchEntityIds: readonly NodeId[];
  readonly ghostedIds: Iterable<NodeId>;
  /** Saved 2-point measurements (Part-mode Measure card list). */
  readonly measurements?: readonly WorkspaceMeasurement[] | undefined;
  /** Navigation preset & mouse/touch options (`spb2-13`). */
  readonly navigation?: WorkspaceNavigation | undefined;
};

function captureSketchTool(input: WorkspaceCaptureInput): WorkspaceSketchTool | null {
  if (input.uiMode !== 'sketch' || input.activeToolId === null) return null;
  const lockedParams: Record<string, number | string | boolean> = {};
  for (const [key, field] of Object.entries(input.paramValues)) {
    if (field.locked && field.value !== null) lockedParams[key] = field.value;
  }
  return { id: input.activeToolId, lockedParams };
}

function selectedBodyFeatureIds(input: WorkspaceCaptureInput): NodeId[] {
  const ids: NodeId[] = [];
  for (const item of input.selectedSolids) {
    if (item.kind !== 'body') continue;
    const featureId = input.solids.find((solid) => solid.handleId === item.handleId)?.featureId;
    if (featureId && !ids.includes(featureId)) ids.push(featureId);
  }
  return ids;
}

/** Builds the workspace section from the current screen state (pure, so it is unit tested). */
export function captureWorkspace(input: WorkspaceCaptureInput): ProjectWorkspace {
  return {
    version: WORKSPACE_VERSION,
    mode: input.uiMode,
    sketchTool: captureSketchTool(input),
    toolPanel: input.toolPanel,
    panels: {
      outliner: input.outliner.open,
      outlinerDocked: input.outliner.docked,
      features: input.featuresOpen,
    },
    camera: input.camera,
    viewLock: input.viewLock,
    selection: {
      level: input.selectMode,
      xray: input.xray,
      bodyFeatureIds: selectedBodyFeatureIds(input),
      sketchEntityIds: input.uiMode === 'sketch' ? [...input.sketchEntityIds] : [],
      outlinerNodeId: input.outliner.selectedNodeId,
    },
    ghostedIds: [...input.ghostedIds].sort(),
    ...(input.modeStates ? { modeStates: input.modeStates } : {}),
    ...(input.measurements && input.measurements.length > 0
      ? { measurements: input.measurements }
      : {}),
    ...(input.navigation ? { navigation: input.navigation } : {}),
  };
}

/** Feature ids → model selection refs for the bodies that are built (others wait). */
export function bodyRefsFor(
  featureIds: readonly NodeId[],
  solids: readonly { readonly handleId: string; readonly featureId: string | null }[],
): { readonly kind: 'body'; readonly handleId: string }[] {
  const refs: { readonly kind: 'body'; readonly handleId: string }[] = [];
  for (const id of featureIds) {
    const solid = solids.find((item) => item.featureId === id);
    if (solid) refs.push({ kind: 'body', handleId: solid.handleId });
  }
  return refs;
}
