import { useCallback, useEffect, useMemo, type ReactNode } from 'react';
import { type BodyNode, type CameraState, type NodeId, type ProjectDocument } from '@3da/core';
import type { ModelSelectionRef } from '@3da/render';
import type { LeftRailPartAction, ModelSelectMode, SelectionBarMode } from '@3da/ui';
import type { ImportedBodyRecord } from '../files/importRegistry';
import type { ShowToast } from '../files/projectFileActions';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { AppRuntime } from '../runtime';
import type { MeshReliefStateSlice } from '../../../features/mesh-mode/src/useMeshReliefState';
import { buildReliefChromeProps, type SendReliefToCamPayload } from './meshReliefHandlers';
import { LazyMeshChrome } from './LazyMeshChrome';
import type {
  MeshAddParams,
  MeshBooleanBodyOption,
  MeshBooleanOp,
  MeshConvertCandidate,
  MeshMergeMode,
  MeshToolId,
} from './meshModeFeature';
import type { MeshModeFeatureModule } from './meshModeLoader';
import type { computeMeshExtrudePreview } from './meshSessionHandlers';
import type { getBodyMeshPolygon } from './meshSessionHelpers';

export type MeshModeSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly modelUi: ModelWorkspace;
  readonly showToast: ShowToast;
  readonly onSendReliefToCam?: ((payload: SendReliefToCamPayload) => void) | undefined;
};

export type MeshUiStateSlice = {
  readonly active: boolean;
  readonly feature: MeshModeFeatureModule | null;
  readonly activeTool: MeshToolId | null;
  readonly setActiveTool: (t: MeshToolId | null) => void;
  readonly setActiveBodyId: (id: NodeId | null) => void;
  readonly addParams: MeshAddParams;
  readonly setAddParams: (p: MeshAddParams) => void;
  readonly extrudeDistanceMm: number;
  readonly setExtrudeDistanceMm: (d: number) => void;
  readonly extrudeDirection: 'normal' | 'z';
  readonly setExtrudeDirection: (d: 'normal' | 'z') => void;
  readonly extrudeFaceMode: 'region' | 'each';
  readonly setExtrudeFaceMode: (m: 'region' | 'each') => void;
  readonly subdivideCuts: number;
  readonly setSubdivideCuts: (c: number) => void;
  readonly subdivideSmoothPct: number;
  readonly setSubdivideSmoothPct: (p: number) => void;
  readonly mergeMode: MeshMergeMode;
  readonly setMergeMode: (m: MeshMergeMode) => void;
  readonly mergeThresholdMm: number;
  readonly setMergeThresholdMm: (t: number) => void;
  readonly booleanOp: MeshBooleanOp;
  readonly setBooleanOp: (op: MeshBooleanOp) => void;
  readonly setBooleanTargetId: (id: string) => void;
  readonly setBooleanToolId: (id: string) => void;
  readonly booleanKeepTool: boolean;
  readonly setBooleanKeepTool: (k: boolean) => void;
};

export type MeshDerivedStateSlice = {
  readonly imported: readonly ImportedBodyRecord[];
  readonly meshBodies: readonly BodyNode[];
  readonly activeBody: BodyNode | null;
  readonly activeMesh: ReturnType<typeof getBodyMeshPolygon>;
  readonly selectedIds: {
    readonly vertices: readonly number[];
    readonly edges: readonly number[];
    readonly faces: readonly number[];
  };
  readonly convertCandidate: MeshConvertCandidate | null;
  readonly booleanBodies: readonly MeshBooleanBodyOption[];
  readonly extrudePreview: ReturnType<typeof computeMeshExtrudePreview>;
};

export type MeshBooleanRunnerSlice = {
  readonly busy: boolean;
  readonly progressPct: number;
  readonly error: string | null;
  readonly cancelJob: () => void;
  readonly runBoolean: (args: {
    readonly mod: MeshModeFeatureModule;
    readonly op: MeshBooleanOp;
    readonly target: BodyNode;
    readonly tool: BodyNode;
    readonly keepTool: boolean;
    readonly onDone: () => void;
  }) => Promise<void>;
};

function isEditableInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function useMeshKeyboardShortcuts(args: {
  readonly active: boolean;
  readonly feature: MeshModeFeatureModule | null;
  readonly activeTool: MeshToolId | null;
  readonly activeBody: BodyNode | null;
  readonly activeMesh: ReturnType<typeof getBodyMeshPolygon>;
  readonly selectedFacesCount: number;
  readonly modelUi: ModelWorkspace;
  readonly altKeyRef: { current: boolean };
  readonly onOpenAdd: () => void;
  readonly onOpenExtrude: () => void;
  readonly onOpenMerge: () => void;
  readonly onDelete: () => void;
  readonly onCloseTool: () => void;
  readonly onToggleTab: () => void;
}): void {
  useEffect(() => {
    if (!args.active) return undefined;
    const onKeyDown = (e: KeyboardEvent): void => {
      args.altKeyRef.current = e.altKey;
      if (e.key === 'Escape' && args.activeTool !== null) {
        e.preventDefault();
        e.stopPropagation();
        args.onCloseTool();
        return;
      }
      if (isEditableInputTarget(e.target)) return;
      const lower = e.key.toLowerCase();
      if (e.shiftKey && lower === 'a') {
        e.preventDefault();
        e.stopPropagation();
        args.onOpenAdd();
      } else if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        lower === 'e' &&
        args.selectedFacesCount > 0
      ) {
        e.preventDefault();
        e.stopPropagation();
        args.onOpenExtrude();
      } else if (e.altKey && lower === 'm' && args.activeBody) {
        e.preventDefault();
        e.stopPropagation();
        args.onOpenMerge();
      } else if ((lower === 'x' || e.key === 'Delete') && args.activeBody) {
        e.preventDefault();
        e.stopPropagation();
        args.onDelete();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        args.onToggleTab();
      } else if ((e.ctrlKey || e.metaKey) && lower === 'a' && args.activeBody && args.activeMesh) {
        e.preventDefault();
        e.stopPropagation();
        const bodyId = args.activeBody.id;
        const mesh = args.activeMesh;
        const feature = args.feature;
        if (!feature) return;
        args.modelUi.setSelectedSolids(() =>
          feature.selectAllMeshElements(mesh, bodyId, args.modelUi.selectMode),
        );
      }
    };
    const onKeyUp = (e: KeyboardEvent): void => {
      args.altKeyRef.current = e.altKey;
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      args.altKeyRef.current = false;
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
    };
  }, [args]);
}

function buildPrimaryChromeHandlers(
  deps: MeshModeSessionDeps,
  s: MeshUiStateSlice,
  d: MeshDerivedStateSlice,
) {
  const { runtime, doc, modelUi, showToast } = deps;
  return {
    onOpenAdd: () => {
      s.setActiveTool('add');
    },
    onOpenRelief: () => {
      s.setActiveTool('relief');
    },
    onConvertCandidate: () => {
      if (!d.convertCandidate || !s.feature) return;
      const id = s.feature.convertBodyCandidateToMesh(
        runtime,
        d.convertCandidate.id,
        modelUi.builtMeshes ?? [],
        d.imported,
        showToast,
      );
      if (id) s.setActiveBodyId(id);
    },
    onChangeAddParams: s.setAddParams,
    onApplyAdd: () => {
      s.feature?.applyMeshAddPrimitive(
        runtime,
        doc,
        s.addParams,
        s.setActiveBodyId,
        modelUi.setSelectedSolids,
        s.setActiveTool,
        showToast,
      );
    },
    onChangeExtrudeDistance: s.setExtrudeDistanceMm,
    onChangeExtrudeDirection: s.setExtrudeDirection,
    onChangeExtrudeFaceMode: s.setExtrudeFaceMode,
    onApplyExtrude: () => {
      s.feature?.applyMeshExtrudeCommit({
        runtime,
        activeBody: d.activeBody,
        activeMesh: d.activeMesh,
        selectedFaces: d.selectedIds.faces,
        distanceMm: s.extrudeDistanceMm,
        direction: s.extrudeDirection,
        faceMode: s.extrudeFaceMode,
        setSelectedSolids: modelUi.setSelectedSolids,
        setActiveTool: s.setActiveTool,
        showToast,
      });
    },
  };
}

function buildSecondaryChromeHandlers(
  deps: MeshModeSessionDeps,
  s: MeshUiStateSlice,
  d: MeshDerivedStateSlice,
  boolRunner: MeshBooleanRunnerSlice,
  effectiveTargetId: string,
  effectiveToolId: string,
) {
  const { runtime, modelUi, showToast } = deps;
  return {
    onChangeSubdivideCuts: s.setSubdivideCuts,
    onChangeSubdivideSmoothPct: s.setSubdivideSmoothPct,
    onApplySubdivide: () => {
      s.feature?.applyMeshSubdivideCommit({
        runtime,
        activeBody: d.activeBody,
        activeMesh: d.activeMesh,
        selectedFaces: d.selectedIds.faces,
        cuts: s.subdivideCuts,
        smoothPct: s.subdivideSmoothPct,
        setSelectedSolids: modelUi.setSelectedSolids,
        setActiveTool: s.setActiveTool,
        showToast,
      });
    },
    onChangeMergeMode: s.setMergeMode,
    onChangeMergeThresholdMm: s.setMergeThresholdMm,
    onApplyMerge: () => {
      s.feature?.applyMeshMergeCommit({
        runtime,
        activeBody: d.activeBody,
        activeMesh: d.activeMesh,
        mode: s.mergeMode,
        thresholdMm: s.mergeThresholdMm,
        selectedVertices: d.selectedIds.vertices,
        setSelectedSolids: modelUi.setSelectedSolids,
        setActiveTool: s.setActiveTool,
        showToast,
      });
    },
    onChangeBooleanOp: s.setBooleanOp,
    onChangeBooleanTargetId: s.setBooleanTargetId,
    onChangeBooleanToolId: s.setBooleanToolId,
    onChangeBooleanKeepTool: s.setBooleanKeepTool,
    onApplyBoolean: () => {
      const target = d.meshBodies.find((b) => b.id === effectiveTargetId);
      const tool = d.meshBodies.find((b) => b.id === effectiveToolId);
      if (!target || !tool || !s.feature) return;
      void boolRunner.runBoolean({
        mod: s.feature,
        op: s.booleanOp,
        target,
        tool,
        keepTool: s.booleanKeepTool,
        onDone: () => {
          s.setActiveTool(null);
        },
      });
    },
    onCancelBooleanJob: boolRunner.cancelJob,
    onCloseTool: () => {
      boolRunner.cancelJob();
      s.setActiveTool(null);
    },
  };
}

function buildMeshChromeElement(
  deps: MeshModeSessionDeps,
  s: MeshUiStateSlice,
  d: MeshDerivedStateSlice,
  boolRunner: MeshBooleanRunnerSlice,
  relief: MeshReliefStateSlice,
  exitMeshMode: () => void,
  effectiveTargetId: string,
  effectiveToolId: string,
  mergePreviewRemoved: number,
  subdivideProjectedTris: number,
): ReactNode {
  return (
    <LazyMeshChrome
      activeTool={s.activeTool}
      meshCount={d.meshBodies.length}
      activeBodyName={d.activeBody?.name ?? 'Mesh 1'}
      activeMesh={d.activeMesh}
      selectedFaceIndices={d.selectedIds.faces}
      selectedVertexCount={d.selectedIds.vertices.length}
      convertCandidate={d.convertCandidate}
      addParams={s.addParams}
      extrudeDistanceMm={s.extrudeDistanceMm}
      extrudeDirection={s.extrudeDirection}
      extrudeFaceMode={s.extrudeFaceMode}
      extrudeStats={d.extrudePreview}
      subdivideCuts={s.subdivideCuts}
      subdivideSmoothPct={s.subdivideSmoothPct}
      subdivideProjectedTris={subdivideProjectedTris}
      subdivideScopeLabel={
        d.selectedIds.faces.length > 0
          ? `${String(d.selectedIds.faces.length)} face(s)`
          : 'All faces'
      }
      mergeMode={s.mergeMode}
      mergeThresholdMm={s.mergeThresholdMm}
      mergePreviewRemovedCount={mergePreviewRemoved}
      booleanOp={s.booleanOp}
      booleanTargetId={effectiveTargetId}
      booleanToolId={effectiveToolId}
      booleanKeepTool={s.booleanKeepTool}
      booleanBodies={d.booleanBodies}
      booleanBusy={boolRunner.busy}
      booleanProgressPct={boolRunner.progressPct}
      booleanError={boolRunner.error}
      relief={buildReliefChromeProps({
        feature: s.feature,
        runtime: deps.runtime,
        doc: deps.doc,
        modelUi: deps.modelUi,
        setActiveBodyId: s.setActiveBodyId,
        exitMeshMode,
        relief,
        showToast: deps.showToast,
        onSendReliefToCam: deps.onSendReliefToCam,
      })}
      camera={deps.camera}
      viewport={deps.viewport}
      displayUnit={deps.doc.units.displayUnit}
      {...buildPrimaryChromeHandlers(deps, s, d)}
      {...buildSecondaryChromeHandlers(deps, s, d, boolRunner, effectiveTargetId, effectiveToolId)}
    />
  );
}

export function useMeshChromeRenderer(
  deps: MeshModeSessionDeps,
  s: MeshUiStateSlice,
  d: MeshDerivedStateSlice,
  boolRunner: MeshBooleanRunnerSlice,
  relief: MeshReliefStateSlice,
  exitMeshMode: () => void,
  effectiveTargetId: string,
  effectiveToolId: string,
): () => ReactNode {
  const mergePreviewRemoved = useMemo(() => {
    if (
      !s.active ||
      !s.feature ||
      s.activeTool !== 'merge' ||
      !d.activeMesh ||
      s.mergeMode !== 'distance'
    ) {
      return 0;
    }
    return s.feature.mergeVerticesByDistance(
      d.activeMesh,
      s.mergeThresholdMm,
      d.selectedIds.vertices.length >= 2 ? d.selectedIds.vertices : undefined,
    ).removedCount;
  }, [
    d.activeMesh,
    d.selectedIds.vertices,
    s.active,
    s.activeTool,
    s.feature,
    s.mergeMode,
    s.mergeThresholdMm,
  ]);
  const subdivideProjectedTris = useMemo(
    () =>
      s.feature
        ? s.feature.estimateSubdivideTriangles(d.activeMesh, d.selectedIds.faces, s.subdivideCuts)
        : 0,
    [d.activeMesh, d.selectedIds.faces, s.feature, s.subdivideCuts],
  );
  return useCallback(
    (): ReactNode =>
      !s.active
        ? null
        : buildMeshChromeElement(
            deps,
            s,
            d,
            boolRunner,
            relief,
            exitMeshMode,
            effectiveTargetId,
            effectiveToolId,
            mergePreviewRemoved,
            subdivideProjectedTris,
          ),
    [
      boolRunner,
      d,
      deps,
      effectiveTargetId,
      effectiveToolId,
      exitMeshMode,
      mergePreviewRemoved,
      relief,
      s,
      subdivideProjectedTris,
    ],
  );
}

export function useMeshRailActions(
  s: MeshUiStateSlice,
  d: MeshDerivedStateSlice,
  deleteSelected: () => void,
  onOpenBoolean: () => void,
): readonly LeftRailPartAction[] {
  return useMemo<readonly LeftRailPartAction[]>(() => {
    if (!s.feature) return [];
    return s.feature.buildMeshModeRailActions({
      activeTool: s.activeTool,
      meshCount: d.meshBodies.length,
      selectedFaceCount: d.selectedIds.faces.length,
      selectedVertexCount: d.selectedIds.vertices.length,
      selectedEdgeCount: d.selectedIds.edges.length,
      hasActiveMesh: d.activeBody !== null,
      onOpenAdd: () => {
        s.setActiveTool('add');
      },
      onOpenExtrude: () => {
        s.setActiveTool('extrude');
      },
      onOpenSubdivide: () => {
        s.setActiveTool('subdivide');
      },
      onOpenMerge: () => {
        s.setActiveTool('merge');
      },
      onDeleteSelected: deleteSelected,
      onOpenBoolean,
      onOpenRelief: () => {
        s.setActiveTool('relief');
      },
    });
  }, [
    d.activeBody,
    d.meshBodies.length,
    d.selectedIds.edges.length,
    d.selectedIds.faces.length,
    d.selectedIds.vertices.length,
    deleteSelected,
    onOpenBoolean,
    s,
  ]);
}

export type MeshSelectionCallbacks = {
  readonly onSelectModeConvert: (nextMode: SelectionBarMode) => void;
  readonly onSelectHits: (
    hits: readonly ModelSelectionRef[],
    mode: ModelSelectMode,
    fromBox?: boolean,
  ) => void;
};
