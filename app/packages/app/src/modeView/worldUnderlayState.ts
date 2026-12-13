import type {
  ModelSelectionRef,
  WorldImageQuad,
  WorldLineSeg,
  WorldPlanePreview,
  WorldPointMark,
  WorldPolyline,
  WorldSolidMesh,
} from '@3da/render';
import type { SnapTempGridState } from '../../../features/view-cube/src/index';
import type { ghostSketchLinework } from './modeViewScene';
import type {
  buildMovedPlanePreviews,
  buildMovedSketchPreviewLinework,
  buildWorldSketchModel,
} from '../worldSketchBuilder';

type UnderlayDeps = {
  readonly uiMode?: 'sketch' | 'part' | 'cam' | 'scan' | 'mesh' | undefined;
  readonly viewMode: 'sketch' | '3d-view';
  readonly changePlaneOpen?: boolean | undefined;
  readonly newSketchOpen: boolean;
  readonly constructOpen?: boolean | undefined;
  readonly solids?: readonly WorldSolidMesh[] | undefined;
  readonly constructPreviewPlanes?: readonly WorldPlanePreview[] | undefined;
  readonly splitPreviewPlanes?: readonly WorldPlanePreview[] | undefined;
  readonly newSketchPlanePreviews?: ReturnType<typeof buildMovedPlanePreviews> | undefined;
  readonly constructVisuals?:
    | {
        readonly planes: readonly WorldPlanePreview[];
        readonly lines: readonly WorldLineSeg[];
        readonly points: readonly WorldPointMark[];
      }
    | undefined;
  readonly selectedSolids?: readonly ModelSelectionRef[] | undefined;
  readonly moveGizmo?: unknown;
  readonly hoveredSolids?: readonly ModelSelectionRef[] | undefined;
  readonly showGrid?: boolean | undefined;
  readonly snapTempGrid?: SnapTempGridState | null | undefined;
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
    ] as readonly WorldLineSeg[],
    extraPolylines: [
      ...(scene.ghostSketches?.polylines ?? []),
      ...(scene.movedSketches?.polylines ?? []),
    ] as readonly WorldPolyline[],
    extraPoints: deps.constructVisuals?.points ?? [],
    mergedPreviewPlanes: [
      ...(scene.previewPlanes ?? []),
      ...(deps.newSketchPlanePreviews ?? []),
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
  const worldVisible =
    deps.uiMode !== 'sketch' ||
    deps.viewMode === '3d-view' ||
    Boolean(deps.changePlaneOpen) ||
    deps.newSketchOpen ||
    Boolean(deps.constructOpen) ||
    (activeSolids?.length ?? 0) > 0;
  const hideSelectionInSketch =
    deps.uiMode === 'sketch' && !deps.changePlaneOpen && !deps.newSketchOpen;
  return {
    activeSolids,
    worldVisible,
    lines: sketchFaceOnBackdrop
      ? []
      : extraLines.length > 0
        ? [...scene.model.lines, ...extraLines]
        : scene.model.lines,
    polylines: sketchFaceOnBackdrop
      ? []
      : extraPolylines.length > 0
        ? [...scene.model.polylines, ...extraPolylines]
        : scene.model.polylines,
    points: sketchFaceOnBackdrop
      ? []
      : extraPoints.length > 0
        ? [...scene.model.points, ...extraPoints]
        : scene.model.points,
    images: sketchFaceOnBackdrop ? [] : scene.worldImages,
    previewPlanes: sketchFaceOnBackdrop
      ? undefined
      : mergedPreviewPlanes.length > 0
        ? mergedPreviewPlanes
        : undefined,
    selectedSolids: hideSelectionInSketch ? [] : deps.selectedSolids,
    moveGizmo: sketchFaceOnBackdrop ? null : deps.moveGizmo,
    hoveredSolids: hideSelectionInSketch ? [] : deps.hoveredSolids,
    showGrid: sketchFaceOnBackdrop ? false : deps.showGrid,
    tempSnapGrid: sketchFaceOnBackdrop ? null : (deps.snapTempGrid ?? null),
  };
}
