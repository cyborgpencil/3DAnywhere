import type { CameraState, Pcb3dOverlaySpec, RenderLookSpec, Vec3 } from '@3da/core';
import { renderLookSignature } from './renderModeLook';
import type { WorldArtboardSpec } from './artboardLayer';
import type { MoveGizmoRenderState } from '../gizmo/moveGizmoMath';
import type { CamOverlaySpec } from './camToolpathLayer';
import type { DisplayScene } from './displayScene';
import type { WorldPlanePreview } from './planePreview';
import type { PrintabilityOverlayVisual } from './printabilityOverlay';
import type { SelectMode } from './selectionMarksData';
import type { WorldImageQuad } from './retainedImages';
import type { WorldScanCloud } from './retainedPoints';
import type { ToolPreviewSpec } from './toolPreviewSolids';
import type { GhostEmphasis } from './WorldViewCanvas';
import type { ModelSelectionRef, WorldSolidMesh } from './worldSolids';

/** Everything the retained world scene draws (the canvas props without `visible`). */
export type WorldSceneInput = {
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly frame: {
    readonly origin: Vec3;
    readonly normal: Vec3;
    readonly xAxis: Vec3;
    readonly yAxis: Vec3;
  };
  readonly gridSizeMm: number;
  readonly lines: readonly {
    readonly start: Vec3;
    readonly end: Vec3;
    readonly preview?: boolean | undefined;
    readonly dashed?: boolean | undefined;
    readonly color?: number | undefined;
    readonly ghost?: boolean | undefined;
    readonly emphasis?: GhostEmphasis | undefined;
  }[];
  readonly polylines: readonly {
    readonly points: readonly Vec3[];
    readonly preview?: boolean | undefined;
    readonly closed?: boolean | undefined;
    readonly ghost?: boolean | undefined;
    readonly emphasis?: GhostEmphasis | undefined;
    readonly color?: number | undefined;
  }[];
  readonly points: readonly {
    readonly position: Vec3;
    readonly selected?: boolean | undefined;
    readonly color?: number | undefined;
  }[];
  readonly solids?: readonly WorldSolidMesh[] | undefined;
  readonly images?: readonly WorldImageQuad[] | undefined;
  readonly artboards?: readonly WorldArtboardSpec[] | undefined;
  readonly scanClouds?: readonly WorldScanCloud[] | undefined;
  readonly toolPreview?: ToolPreviewSpec | null | undefined;
  readonly previewPlanes?: readonly WorldPlanePreview[] | undefined;
  readonly camOverlay?: CamOverlaySpec | null | undefined;
  readonly pcb3dOverlay?: Pcb3dOverlaySpec | null | undefined;
  readonly renderLook?: RenderLookSpec | null | undefined;
  readonly printabilityOverlay?: PrintabilityOverlayVisual | null | undefined;
  readonly selectedSolids?: readonly ModelSelectionRef[] | undefined;
  readonly ghostOutlines?: readonly WorldSolidMesh[] | undefined;
  readonly hoveredSolids?: readonly ModelSelectionRef[] | undefined;
  readonly moveGizmo?: MoveGizmoRenderState | null | undefined;
  readonly showGrid?: boolean | undefined;
  /** Temporary View Cube snap grid aligned to the snapped view plane (null when hidden). */
  readonly tempSnapGrid?:
    | {
        readonly view: string;
        readonly frame: {
          readonly origin: Vec3;
          readonly normal: Vec3;
          readonly xAxis: Vec3;
          readonly yAxis: Vec3;
        };
      }
    | null
    | undefined;
  /** Part-mode select mode (selection bar); Vertex mode shows every vertex as a dot. */
  readonly selectMode?: SelectMode | undefined;
  /** X-ray: see-through bodies; far-side vertex and edge marks show. */
  readonly xray?: boolean | undefined;
  /** Device pixel ratio the canvas draws at (screen-size dots); defaults to 1. */
  readonly pixelRatio?: number | undefined;
  /** Retained display-scene transforms and visibility (gated by `displaySceneCursor`). */
  readonly displayScene?: DisplayScene | null | undefined;
  /** Optional revision counter to signal display-scene dirty state. */
  readonly displaySceneRevision?: number | undefined;
};

/** Scene layers, each rebuilt only when its own inputs change. */
export type WorldSceneLayer =
  'grid' | 'images' | 'points' | 'sketch' | 'solids' | 'marks' | 'overlay';

export type WorldScenePlan = {
  /** Layers whose objects must be rebuilt. */
  readonly rebuild: readonly WorldSceneLayer[];
  readonly cameraChanged: boolean;
  readonly viewportChanged: boolean;
  /** True when anything visible changed, so one frame must be drawn. */
  readonly redraw: boolean;
  /** True when display-scene mat4 transforms/visibility must be applied without geometry rebuilds. */
  readonly displaySceneDirty?: boolean | undefined;
};

const EMPTY_SOLIDS: readonly WorldSolidMesh[] = [];
const EMPTY_REFS: readonly ModelSelectionRef[] = [];
const EMPTY_IMAGES: readonly WorldImageQuad[] = [];
const EMPTY_ARTBOARDS: readonly WorldArtboardSpec[] = [];
const EMPTY_SCANS: readonly WorldScanCloud[] = [];

function artboardEq(a: WorldArtboardSpec, b: WorldArtboardSpec): boolean {
  return (
    a === b ||
    (a.id === b.id &&
      a.name === b.name &&
      a.widthMm === b.widthMm &&
      a.heightMm === b.heightMm &&
      a.active === b.active &&
      a.locked === b.locked &&
      a.background.kind === b.background.kind &&
      a.background.colorHex === b.background.colorHex &&
      a.viewBox.x === b.viewBox.x &&
      a.viewBox.y === b.viewBox.y &&
      a.viewBox.width === b.viewBox.width &&
      a.viewBox.height === b.viewBox.height &&
      frameEq(a.frame, b.frame))
  );
}

function scanTransformEq(a: WorldScanCloud['transform'], b: WorldScanCloud['transform']): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    vecEq(a.positionMm, b.positionMm) &&
    vecEq(a.rotationDeg, b.rotationDeg) &&
    vecEq(a.scale, b.scale)
  );
}

function triMaskKey(list: readonly number[] | undefined): string {
  if (!list || list.length === 0) return '';
  return `${String(list.length)}:${String(list[0] ?? 0)}:${String(list[list.length - 1] ?? 0)}`;
}

function scanEq(a: WorldScanCloud, b: WorldScanCloud): boolean {
  return (
    a === b ||
    (a.id === b.id &&
      a.revision === b.revision &&
      a.visible === b.visible &&
      a.colorHex === b.colorHex &&
      a.opacity === b.opacity &&
      a.highlightColorHex === b.highlightColorHex &&
      triMaskKey(a.selectedTriangleIndices) === triMaskKey(b.selectedTriangleIndices) &&
      triMaskKey(a.hiddenTriangleIndices) === triMaskKey(b.hiddenTriangleIndices) &&
      scanTransformEq(a.transform, b.transform))
  );
}

function imageEq(a: WorldImageQuad, b: WorldImageQuad): boolean {
  return (
    a === b ||
    (a.id === b.id &&
      a.sourceKey === b.sourceKey &&
      a.widthMm === b.widthMm &&
      a.heightMm === b.heightMm &&
      vecEq(a.originMm, b.originMm) &&
      vecEq(a.normal, b.normal) &&
      vecEq(a.xAxis, b.xAxis) &&
      a.rotationDeg === b.rotationDeg &&
      a.opacity === b.opacity &&
      Boolean(a.locked) === Boolean(b.locked) &&
      Boolean(a.preview) === Boolean(b.preview) &&
      Boolean(a.selected) === Boolean(b.selected) &&
      Boolean(a.active) === Boolean(b.active) &&
      Boolean(a.ghost) === Boolean(b.ghost))
  );
}

function vecEq(a: Vec3, b: Vec3): boolean {
  return a === b || (a.x === b.x && a.y === b.y && a.z === b.z);
}

function listEq<T>(a: readonly T[], b: readonly T[], eq: (x: T, y: T) => boolean): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (!eq(a[i] as T, b[i] as T)) return false;
  }
  return true;
}

export function cameraEq(a: CameraState, b: CameraState): boolean {
  return (
    a === b ||
    (vecEq(a.position, b.position) &&
      vecEq(a.target, b.target) &&
      vecEq(a.up, b.up) &&
      a.projection === b.projection &&
      a.zoom === b.zoom)
  );
}

function frameEq(a: WorldSceneInput['frame'], b: WorldSceneInput['frame']): boolean {
  return (
    vecEq(a.origin, b.origin) &&
    vecEq(a.normal, b.normal) &&
    vecEq(a.xAxis, b.xAxis) &&
    vecEq(a.yAxis, b.yAxis)
  );
}

function tempSnapGridEq(
  a: WorldSceneInput['tempSnapGrid'],
  b: WorldSceneInput['tempSnapGrid'],
): boolean {
  if (!a || !b) return !a && !b;
  return a === b || (a.view === b.view && frameEq(a.frame, b.frame));
}

function gridEq(a: WorldSceneInput, b: WorldSceneInput): boolean {
  return (
    (a.showGrid !== false) === (b.showGrid !== false) &&
    a.gridSizeMm === b.gridSizeMm &&
    frameEq(a.frame, b.frame) &&
    tempSnapGridEq(a.tempSnapGrid, b.tempSnapGrid) &&
    listEq(a.artboards ?? EMPTY_ARTBOARDS, b.artboards ?? EMPTY_ARTBOARDS, artboardEq)
  );
}

function sketchEq(a: WorldSceneInput, b: WorldSceneInput): boolean {
  return (
    listEq(
      a.lines,
      b.lines,
      (x, y) =>
        vecEq(x.start, y.start) &&
        vecEq(x.end, y.end) &&
        Boolean(x.preview) === Boolean(y.preview) &&
        Boolean(x.dashed) === Boolean(y.dashed) &&
        x.color === y.color &&
        Boolean(x.ghost) === Boolean(y.ghost) &&
        x.emphasis === y.emphasis,
    ) &&
    listEq(
      a.polylines,
      b.polylines,
      (x, y) =>
        Boolean(x.preview) === Boolean(y.preview) &&
        Boolean(x.ghost) === Boolean(y.ghost) &&
        x.emphasis === y.emphasis &&
        x.color === y.color &&
        Boolean(x.closed) === Boolean(y.closed) &&
        listEq(x.points, y.points, vecEq),
    ) &&
    listEq(
      a.points,
      b.points,
      (x, y) =>
        vecEq(x.position, y.position) &&
        Boolean(x.selected) === Boolean(y.selected) &&
        x.color === y.color,
    )
  );
}

function refEq(a: ModelSelectionRef, b: ModelSelectionRef): boolean {
  return (
    a.kind === b.kind &&
    a.handleId === b.handleId &&
    a.faceId === b.faceId &&
    a.edgeId === b.edgeId &&
    a.vertexId === b.vertexId
  );
}

function solidEq(a: WorldSolidMesh, b: WorldSolidMesh): boolean {
  const sameMesh =
    a.mesh === b.mesh ||
    (a.mesh.meshVersion !== undefined && a.mesh.meshVersion === b.mesh.meshVersion);
  return (
    a === b ||
    (sameMesh &&
      a.handleId === b.handleId &&
      a.featureId === b.featureId &&
      Boolean(a.preview) === Boolean(b.preview) &&
      Boolean(a.ghost) === Boolean(b.ghost) &&
      a.style?.colorHex === b.style?.colorHex &&
      a.style?.roughness === b.style?.roughness &&
      a.style?.metalness === b.style?.metalness)
  );
}

function solidsEq(a: WorldSceneInput, b: WorldSceneInput): boolean {
  return (
    listEq(a.solids ?? EMPTY_SOLIDS, b.solids ?? EMPTY_SOLIDS, solidEq) &&
    listEq(a.selectedSolids ?? EMPTY_REFS, b.selectedSolids ?? EMPTY_REFS, refEq) &&
    listEq(a.hoveredSolids ?? EMPTY_REFS, b.hoveredSolids ?? EMPTY_REFS, refEq) &&
    Boolean(a.xray) === Boolean(b.xray)
  );
}

/** Marks follow the solids layer plus the select mode (resizes update them in place). */
function marksEq(a: WorldSceneInput, b: WorldSceneInput): boolean {
  return (
    (a.selectMode ?? 'body') === (b.selectMode ?? 'body') &&
    (a.pixelRatio ?? 1) === (b.pixelRatio ?? 1) &&
    listEq(a.ghostOutlines ?? EMPTY_SOLIDS, b.ghostOutlines ?? EMPTY_SOLIDS, solidEq)
  );
}

function optionalVecEq(a: Vec3 | undefined, b: Vec3 | undefined): boolean {
  if (!a || !b) return !a && !b;
  return vecEq(a, b);
}

function toolPreviewEq(
  a: ToolPreviewSpec | null | undefined,
  b: ToolPreviewSpec | null | undefined,
): boolean {
  if (!a || !b) return !a && !b;
  return (
    a === b ||
    (a.tone === b.tone &&
      optionalVecEq(a.offsetMm, b.offsetMm) &&
      optionalVecEq(a.rotationDeg, b.rotationDeg) &&
      optionalVecEq(a.scale, b.scale) &&
      optionalVecEq(a.pivotMm, b.pivotMm) &&
      listEq(a.meshes, b.meshes, (x, y) => x === y) &&
      listEq(a.cutMeshes ?? [], b.cutMeshes ?? [], (x, y) => x === y))
  );
}

function planeEq(a: WorldPlanePreview, b: WorldPlanePreview): boolean {
  return (
    a === b ||
    (a.id === b.id &&
      Boolean(a.ghost) === Boolean(b.ghost) &&
      Boolean(a.hovered) === Boolean(b.hovered) &&
      a.tintColor === b.tintColor &&
      a.fillOpacity === b.fillOpacity &&
      a.sizeMm === b.sizeMm &&
      vecEq(a.frame.origin, b.frame.origin) &&
      vecEq(a.frame.normal, b.frame.normal) &&
      vecEq(a.frame.xAxis, b.frame.xAxis) &&
      vecEq(a.frame.yAxis, b.frame.yAxis))
  );
}

function previewPlanesEq(
  a: readonly WorldPlanePreview[] | undefined,
  b: readonly WorldPlanePreview[] | undefined,
): boolean {
  return listEq(a ?? [], b ?? [], planeEq);
}

function gizmoEq(
  a: MoveGizmoRenderState | null | undefined,
  b: MoveGizmoRenderState | null | undefined,
): boolean {
  if (!a || !b) return !a && !b;
  return (
    a === b ||
    ((a.mode ?? 'move') === (b.mode ?? 'move') &&
      vecEq(a.pivotMm, b.pivotMm) &&
      vecEq(a.deltaMm, b.deltaMm) &&
      optionalVecEq(a.rotationDeg, b.rotationDeg) &&
      optionalVecEq(a.scale, b.scale) &&
      Boolean(a.zLocked) === Boolean(b.zLocked) &&
      listEq(a.movingHandleIds, b.movingHandleIds, (x, y) => x === y) &&
      a.hoveredHandle === b.hoveredHandle &&
      a.activeHandle === b.activeHandle &&
      a.snapStepMm === b.snapStepMm)
  );
}

/**
 * Compares two inputs and says which layers to rebuild and whether to draw a frame.
 * The Move overlay (gizmo and ghosts) is sized on screen, so it follows the camera too.
 */
export function planWorldSceneUpdate(
  prev: WorldSceneInput | null,
  next: WorldSceneInput,
): WorldScenePlan {
  const displaySceneDirty =
    Boolean(next.displayScene) &&
    (prev === null ||
      prev.displayScene !== next.displayScene ||
      prev.displaySceneRevision !== next.displaySceneRevision ||
      Boolean(next.displayScene?.isDirty()));
  if (!prev) {
    return {
      rebuild: ['grid', 'images', 'points', 'sketch', 'solids', 'marks', 'overlay'],
      cameraChanged: true,
      viewportChanged: true,
      redraw: true,
      ...(displaySceneDirty ? { displaySceneDirty: true } : {}),
    };
  }
  const cameraChanged = !cameraEq(prev.camera, next.camera);
  const viewportChanged =
    prev.viewport.width !== next.viewport.width || prev.viewport.height !== next.viewport.height;
  const rebuild: WorldSceneLayer[] = [];
  const renderLookChanged =
    renderLookSignature(prev.renderLook) !== renderLookSignature(next.renderLook);
  if (!gridEq(prev, next) || renderLookChanged) rebuild.push('grid');
  if (!listEq(prev.images ?? EMPTY_IMAGES, next.images ?? EMPTY_IMAGES, imageEq)) {
    rebuild.push('images');
  }
  if (!listEq(prev.scanClouds ?? EMPTY_SCANS, next.scanClouds ?? EMPTY_SCANS, scanEq)) {
    rebuild.push('points');
  }
  if (!sketchEq(prev, next)) rebuild.push('sketch');
  const solidsChanged = !solidsEq(prev, next);
  if (solidsChanged || renderLookChanged) rebuild.push('solids');
  if (solidsChanged || !marksEq(prev, next)) rebuild.push('marks');
  const toolPreviewChanged =
    !toolPreviewEq(prev.toolPreview, next.toolPreview) ||
    !previewPlanesEq(prev.previewPlanes, next.previewPlanes) ||
    prev.camOverlay !== next.camOverlay ||
    prev.pcb3dOverlay !== next.pcb3dOverlay ||
    renderLookChanged ||
    (prev.printabilityOverlay?.revision ?? null) !== (next.printabilityOverlay?.revision ?? null);
  const hasOverlay = Boolean(prev.moveGizmo) || Boolean(next.moveGizmo);
  const gizmoNeedsRebuild =
    hasOverlay &&
    (!gizmoEq(prev.moveGizmo, next.moveGizmo) || solidsChanged || cameraChanged || viewportChanged);
  if (toolPreviewChanged || gizmoNeedsRebuild) {
    rebuild.push('overlay');
  }
  return {
    rebuild,
    cameraChanged,
    viewportChanged,
    redraw: rebuild.length > 0 || cameraChanged || viewportChanged || displaySceneDirty,
    ...(displaySceneDirty ? { displaySceneDirty: true } : {}),
  };
}
