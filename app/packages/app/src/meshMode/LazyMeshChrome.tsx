import { Suspense, lazy, type ComponentProps, type ReactElement } from 'react';
import type { CameraState, DisplayUnit } from '@3da/core';
import type { PolygonMesh } from '@3da/mesh';
import type { MeshReliefPanel } from '../../../features/mesh-mode/src/ui/MeshReliefPanel';
import type {
  MeshAddParams,
  MeshBooleanBodyOption,
  MeshBooleanOp,
  MeshConvertCandidate,
  MeshMergeMode,
  MeshToolId,
} from './meshModeFeature';
import { loadMeshModeFeature } from './meshModeLoader';

const LazyMeshExtrudeHandleOverlay = lazy(() =>
  loadMeshModeFeature().then((mod) => ({ default: mod.MeshExtrudeHandleOverlay })),
);

const LazyEmptyCard = lazy(() =>
  loadMeshModeFeature().then((mod) => ({ default: mod.MeshEmptyCard })),
);
const LazyAddMenu = lazy(() => loadMeshModeFeature().then((mod) => ({ default: mod.MeshAddMenu })));
const LazyExtrudePanel = lazy(() =>
  loadMeshModeFeature().then((mod) => ({ default: mod.MeshExtrudePanel })),
);
const LazySubdividePanel = lazy(() =>
  loadMeshModeFeature().then((mod) => ({ default: mod.MeshSubdividePanel })),
);
const LazyMergePanel = lazy(() =>
  loadMeshModeFeature().then((mod) => ({ default: mod.MeshMergePanel })),
);
const LazyBooleanPanel = lazy(() =>
  loadMeshModeFeature().then((mod) => ({ default: mod.MeshBooleanPanel })),
);
const LazyReliefPanel = lazy(() =>
  loadMeshModeFeature().then((mod) => ({ default: mod.MeshReliefPanel })),
);

export type LazyMeshChromeProps = {
  readonly activeTool: MeshToolId | null;
  readonly meshCount: number;
  readonly activeBodyName: string;
  readonly activeMesh: PolygonMesh | null;
  readonly selectedFaceIndices: readonly number[];
  readonly selectedVertexCount: number;
  readonly convertCandidate: MeshConvertCandidate | null;
  readonly addParams: MeshAddParams;
  readonly extrudeDistanceMm: number;
  readonly extrudeDirection: 'normal' | 'z';
  readonly extrudeFaceMode: 'region' | 'each';
  readonly extrudeStats: {
    readonly beforeFaces: number;
    readonly afterFaces: number;
    readonly beforeVertices: number;
    readonly afterVertices: number;
  };
  readonly subdivideCuts: number;
  readonly subdivideSmoothPct: number;
  readonly subdivideProjectedTris: number;
  readonly subdivideScopeLabel: string;
  readonly mergeMode: MeshMergeMode;
  readonly mergeThresholdMm: number;
  readonly mergePreviewRemovedCount: number;
  readonly booleanOp: MeshBooleanOp;
  readonly booleanTargetId: string;
  readonly booleanToolId: string;
  readonly booleanKeepTool: boolean;
  readonly booleanBodies: readonly MeshBooleanBodyOption[];
  readonly booleanBusy: boolean;
  readonly booleanProgressPct: number;
  readonly booleanError: string | null;
  readonly relief: Omit<ComponentProps<typeof MeshReliefPanel>, 'onClose'>;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly displayUnit: DisplayUnit;
  readonly onOpenAdd: () => void;
  readonly onOpenRelief: () => void;
  readonly onConvertCandidate: () => void;
  readonly onChangeAddParams: (next: MeshAddParams) => void;
  readonly onApplyAdd: () => void;
  readonly onChangeExtrudeDistance: (mm: number) => void;
  readonly onChangeExtrudeDirection: (dir: 'normal' | 'z') => void;
  readonly onChangeExtrudeFaceMode: (mode: 'region' | 'each') => void;
  readonly onApplyExtrude: () => void;
  readonly onChangeSubdivideCuts: (cuts: number) => void;
  readonly onChangeSubdivideSmoothPct: (pct: number) => void;
  readonly onApplySubdivide: () => void;
  readonly onChangeMergeMode: (mode: MeshMergeMode) => void;
  readonly onChangeMergeThresholdMm: (mm: number) => void;
  readonly onApplyMerge: () => void;
  readonly onChangeBooleanOp: (op: MeshBooleanOp) => void;
  readonly onChangeBooleanTargetId: (id: string) => void;
  readonly onChangeBooleanToolId: (id: string) => void;
  readonly onChangeBooleanKeepTool: (keep: boolean) => void;
  readonly onApplyBoolean: () => void;
  readonly onCancelBooleanJob: () => void;
  readonly onCloseTool: () => void;
};

function renderMeshSecondaryTool(props: LazyMeshChromeProps): ReactElement | null {
  if (props.activeTool === 'subdivide') {
    return (
      <LazySubdividePanel
        bodyName={props.activeBodyName}
        cuts={props.subdivideCuts}
        smoothnessPct={props.subdivideSmoothPct}
        projectedTriangles={props.subdivideProjectedTris}
        scopeLabel={props.subdivideScopeLabel}
        onChangeCuts={props.onChangeSubdivideCuts}
        onChangeSmoothnessPct={props.onChangeSubdivideSmoothPct}
        onApply={props.onApplySubdivide}
        onCancel={props.onCloseTool}
      />
    );
  }
  if (props.activeTool === 'merge') {
    return (
      <LazyMergePanel
        bodyName={props.activeBodyName}
        mode={props.mergeMode}
        thresholdMm={props.mergeThresholdMm}
        displayUnit={props.displayUnit}
        selectedVertexCount={props.selectedVertexCount}
        previewRemovedCount={props.mergePreviewRemovedCount}
        onChangeMode={props.onChangeMergeMode}
        onChangeThresholdMm={props.onChangeMergeThresholdMm}
        onApply={props.onApplyMerge}
        onCancel={props.onCloseTool}
      />
    );
  }
  if (props.activeTool === 'boolean') {
    return (
      <LazyBooleanPanel
        op={props.booleanOp}
        targetId={props.booleanTargetId}
        toolId={props.booleanToolId}
        keepTool={props.booleanKeepTool}
        bodies={props.booleanBodies}
        busy={props.booleanBusy}
        progressPct={props.booleanProgressPct}
        error={props.booleanError}
        onChangeOp={props.onChangeBooleanOp}
        onChangeTargetId={props.onChangeBooleanTargetId}
        onChangeToolId={props.onChangeBooleanToolId}
        onChangeKeepTool={props.onChangeBooleanKeepTool}
        onApply={props.onApplyBoolean}
        onCancelJob={props.onCancelBooleanJob}
        onClose={props.onCloseTool}
      />
    );
  }
  if (props.activeTool === 'relief') {
    return <LazyReliefPanel {...props.relief} onClose={props.onCloseTool} />;
  }
  if (props.meshCount === 0) {
    return (
      <LazyEmptyCard
        convertCandidate={props.convertCandidate}
        onAddPrimitive={props.onOpenAdd}
        onOpenRelief={props.onOpenRelief}
        onConvertCandidate={props.onConvertCandidate}
      />
    );
  }
  return null;
}

function renderActiveMeshTool(props: LazyMeshChromeProps): ReactElement | null {
  if (props.activeTool === 'add') {
    return (
      <LazyAddMenu
        params={props.addParams}
        displayUnit={props.displayUnit}
        onChangeParams={props.onChangeAddParams}
        onApply={props.onApplyAdd}
        onCancel={props.onCloseTool}
      />
    );
  }
  if (props.activeTool === 'extrude') {
    return (
      <>
        {props.activeMesh && props.selectedFaceIndices.length > 0 ? (
          <LazyMeshExtrudeHandleOverlay
            mesh={props.activeMesh}
            faceIndices={props.selectedFaceIndices}
            distanceMm={props.extrudeDistanceMm}
            direction={props.extrudeDirection}
            camera={props.camera}
            viewport={props.viewport}
            displayUnit={props.displayUnit}
            onChangeDistance={props.onChangeExtrudeDistance}
          />
        ) : null}
        <LazyExtrudePanel
          bodyName={props.activeBodyName}
          distanceMm={props.extrudeDistanceMm}
          displayUnit={props.displayUnit}
          direction={props.extrudeDirection}
          faceMode={props.extrudeFaceMode}
          beforeFaces={props.extrudeStats.beforeFaces}
          afterFaces={props.extrudeStats.afterFaces}
          beforeVertices={props.extrudeStats.beforeVertices}
          afterVertices={props.extrudeStats.afterVertices}
          onChangeDistance={props.onChangeExtrudeDistance}
          onChangeDirection={props.onChangeExtrudeDirection}
          onChangeFaceMode={props.onChangeExtrudeFaceMode}
          onApply={props.onApplyExtrude}
          onCancel={props.onCloseTool}
        />
      </>
    );
  }
  return renderMeshSecondaryTool(props);
}

export function LazyMeshChrome(props: LazyMeshChromeProps): ReactElement | null {
  return <Suspense fallback={null}>{renderActiveMeshTool(props)}</Suspense>;
}
