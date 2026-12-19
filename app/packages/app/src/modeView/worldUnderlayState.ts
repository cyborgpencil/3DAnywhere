import type {
  ModelSelectionRef,
  MoveGizmoRenderState,
  WorldImageQuad,
  WorldLineSeg,
  WorldPlanePreview,
  WorldPointMark,
  WorldPolyline,
  WorldSolidMesh,
} from '@3da/render';
import type { NodeId, ProjectDocument } from '@3da/core';
import {
  collectSuppressedEditingHandles,
  filterRenderedSelectionRefs,
} from '../model/selectionReconcile';
import type { SnapTempGridState } from '../../../features/view-cube/src/index';
import type { ghostSketchLinework } from './modeViewScene';
import type {
  buildMovedPlanePreviews,
  buildMovedSketchPreviewLinework,
  buildWorldSketchModel,
} from '../worldSketchBuilder';

type UnderlayDeps = {
  readonly uiMode?: 'sketch' | 'part' | 'cam' | 'scan' | 'mesh' | 'render' | undefined;
  readonly viewMode: 'sketch' | '3d-view';
  readonly doc?: ProjectDocument | undefined;
  readonly editingParamInstanceId?: NodeId | null | undefined;
  readonly changePlaneOpen?: boolean | undefined;
  readonly newSketchOpen: boolean;
  readonly constructOpen?: boolean | undefined;
  readonly solids?: readonly WorldSolidMesh[] | undefined;
  readonly ghostOutlines?: readonly WorldSolidMesh[] | undefined;
  readonly constructPreviewPlanes?: readonly WorldPlanePreview[] | undefined;
  readonly splitPreviewPlanes?: readonly WorldPlanePreview[] | undefined;
  readonly newSketchPlanePreviews?: ReturnType<typeof buildMovedPlanePreviews> | undefined;
  readonly autoPlanePreview?: WorldPlanePreview | null | undefined;
  readonly constructVisuals?:
    | {
        readonly planes: readonly WorldPlanePreview[];
        readonly lines: readonly WorldLineSeg[];
        readonly points: readonly WorldPointMark[];
      }
    | undefined;
  readonly selectedSolids?: readonly ModelSelectionRef[] | undefined;
  readonly moveGizmo?: MoveGizmoRenderState | null | undefined;
  readonly hoveredSolids?: readonly ModelSelectionRef[] | undefined;
  readonly showGrid?: boolean | undefined;
  readonly snapTempGrid?: SnapTempGridState | null | undefined;
  readonly sketch3dPreview?:
    | {
        readonly lines: readonly WorldLineSeg[];
        readonly polylines: readonly WorldPolyline[];
      }
    | null
    | undefined;
};

type UnderlayScene = {
  readonly model: ReturnType<typeof buildWorldSketchModel>;
  readonly solids: readonly WorldSolidMesh[] | undefined;
  readonly ghostSketches: ReturnType<typeof ghostSketchLinework>;
  readonly movedSketches: ReturnType<typeof buildMovedSketchPreviewLinework> | null;
  readonly previewPlanes: ReturnType<typeof buildMovedPlanePreviews> | undefined;
  readonly worldImages: readonly WorldImageQuad[];
};

function mergeLayerItems(deps: UnderlayDeps, scene: UnderlayScene) {
  return {
    extraLines: [
      ...(scene.ghostSketches?.lines ?? []),
      ...(scene.movedSketches?.lines ?? []),
      ...(deps.constructVisuals?.lines ?? []),
      ...(deps.sketch3dPreview?.lines ?? []),
    ] as readonly WorldLineSeg[],
    extraPolylines: [
      ...(scene.ghostSketches?.polylines ?? []),
      ...(scene.movedSketches?.polylines ?? []),
      ...(deps.sketch3dPreview?.polylines ?? []),
    ] as readonly WorldPolyline[],
    extraPoints: deps.constructVisuals?.points ?? [],
    mergedPreviewPlanes: [
      ...(scene.previewPlanes ?? []),
      ...(deps.newSketchPlanePreviews ?? []),
      ...(deps.autoPlanePreview ? [deps.autoPlanePreview] : []),
      ...(deps.constructVisuals?.planes ?? []),
      ...(deps.constructPreviewPlanes ?? []),
      ...(deps.splitPreviewPlanes ?? []),
    ] as readonly WorldPlanePreview[],
  };
}

/**
 * Computes WebGL underlay visibility and layer inputs so visible 3D bodies render as
 * translucent ghosts behind face-on and off-axis Sketch views without duplicate grids or selections.
 */
export function resolveWorldUnderlayState(deps: UnderlayDeps, scene: UnderlayScene) {
  const { extraLines, extraPolylines, extraPoints, mergedPreviewPlanes } = mergeLayerItems(
    deps,
    scene,
  );
  const activeSolids = deps.changePlaneOpen || deps.newSketchOpen ? deps.solids : scene.solids;
  const sketchFaceOnBackdrop =
    deps.uiMode === 'sketch' &&
    deps.viewMode === 'sketch' &&
    !deps.changePlaneOpen &&
    !deps.newSketchOpen &&
    !deps.constructOpen;
  const hasSelectedImage = scene.worldImages.some((img) => img.selected || img.ghost);
  const worldVisible =
    deps.uiMode !== 'sketch' ||
    deps.viewMode === '3d-view' ||
    Boolean(deps.changePlaneOpen) ||
    deps.newSketchOpen ||
    Boolean(deps.constructOpen) ||
    (activeSolids?.length ?? 0) > 0 ||
    (deps.ghostOutlines?.length ?? 0) > 0 ||
    hasSelectedImage ||
    extraLines.length > 0 ||
    extraPolylines.length > 0 ||
    extraPoints.length > 0 ||
    mergedPreviewPlanes.length > 0;
  const suppressed = collectSuppressedEditingHandles({
    doc: deps.doc,
    solids: activeSolids,
    editingParamInstanceId: deps.editingParamInstanceId,
    moveGizmo: deps.moveGizmo,
  });
  const baseSelected = filterRenderedSelectionRefs(deps.selectedSolids, suppressed);
  const baseHovered = filterRenderedSelectionRefs(deps.hoveredSolids, suppressed);
  const hideSelectionInSketch =
    deps.uiMode === 'sketch' && !deps.changePlaneOpen && !deps.newSketchOpen;
  const preservedBodyRefs =
    hideSelectionInSketch && (activeSolids?.length ?? 0) > 0
      ? baseSelected?.filter((ref) => ref.kind === 'body')
      : undefined;
  return {
    activeSolids,
    worldVisible,
    lines: sketchFaceOnBackdrop
      ? extraLines
      : extraLines.length > 0
        ? [...scene.model.lines, ...extraLines]
        : scene.model.lines,
    polylines: sketchFaceOnBackdrop
      ? extraPolylines
      : extraPolylines.length > 0
        ? [...scene.model.polylines, ...extraPolylines]
        : scene.model.polylines,
    points: sketchFaceOnBackdrop
      ? extraPoints
      : extraPoints.length > 0
        ? [...scene.model.points, ...extraPoints]
        : scene.model.points,
    images: sketchFaceOnBackdrop ? [] : scene.worldImages,
    previewPlanes: mergedPreviewPlanes.length > 0 ? mergedPreviewPlanes : undefined,
    selectedSolids: hideSelectionInSketch ? (preservedBodyRefs ?? []) : baseSelected,
    moveGizmo: sketchFaceOnBackdrop ? null : deps.moveGizmo,
    hoveredSolids: hideSelectionInSketch ? [] : baseHovered,
    showGrid: sketchFaceOnBackdrop ? false : deps.showGrid,
    tempSnapGrid: sketchFaceOnBackdrop ? null : (deps.snapTempGrid ?? null),
  };
}
