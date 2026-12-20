import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  BasePlaneName,
  CameraState,
  ProjectDocument,
  SketchBasePlaneChoice,
  ToolEvent,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef, WorldPlanePreview, WorldSolidMesh } from '@3da/render';
import type { OpenMenuKind } from '@3da/ui';
import {
  buildCameraViewPlaneFrame,
  evaluateSelectedFaceForSketch,
  extractFaceBoundarySegments,
  findFaceIdForPlane,
  pickPlanePreviewQuad,
  type PickablePlaneQuad,
} from '../../../features/sketch-on-face/src/index';
import { useImperativeHostCamera } from '../camera/useCameraSelectors';
import type { BodyMeshView } from '../model/rebuildController';
import { filtersForMode } from '../model/selectionFilters';
import type { AppRuntime } from '../runtime';
import {
  createSketchOnBasePlane,
  createSketchOnFace,
  createSketchOnViewPlane,
} from '../sketchViewCubeHandlers';
import { getLoadedWorldView, loadWorldView, type WorldViewModule } from '../world/worldViewLoader';

const QUAD_SIZE_MM = 80;
const VIEW_QUAD_SIZE_MM = 88;
const VIEW_PLANE_COLOR = 0xffd166;

const BASE_QUADS: readonly {
  readonly plane: BasePlaneName;
  readonly tintColor: number;
  readonly frame: PickablePlaneQuad['frame'];
}[] = [
  {
    plane: 'XY',
    tintColor: 0x539bf5,
    frame: {
      origin: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
      yAxis: { x: 0, y: 1, z: 0 },
    },
  },
  {
    plane: 'XZ',
    tintColor: 0x57ab5a,
    frame: {
      origin: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 1, z: 0 },
      xAxis: { x: 1, y: 0, z: 0 },
      yAxis: { x: 0, y: 0, z: 1 },
    },
  },
  {
    plane: 'YZ',
    tintColor: 0xe5534b,
    frame: {
      origin: { x: 0, y: 0, z: 0 },
      normal: { x: 1, y: 0, z: 0 },
      xAxis: { x: 0, y: 1, z: 0 },
      yAxis: { x: 0, y: 0, z: 1 },
    },
  },
];

const PICKABLE_BASE_QUADS: readonly PickablePlaneQuad[] = BASE_QUADS.map((q) => ({
  id: q.plane,
  frame: q.frame,
  sizeMm: QUAD_SIZE_MM,
}));

/** Builds translucent 3D XY/XZ/YZ origin quads and optional camera View plane quad (`spb-02`). */
export function buildNewSketchPlanePreviews(args: {
  readonly open: boolean;
  readonly camera: CameraState;
  readonly hoveredQuad: SketchBasePlaneChoice | null;
  readonly viewPlaneHovered: boolean;
}): readonly WorldPlanePreview[] {
  if (!args.open) return [];
  // Each quad is a coplanar pair (e.g. XY and XY-); the hovered one lights both.
  const hoveredBase = args.hoveredQuad ? args.hoveredQuad.replace('-', '') : null;
  const out: WorldPlanePreview[] = BASE_QUADS.map((q) => ({
    id: `base-${q.plane}`,
    frame: q.frame,
    sizeMm: QUAD_SIZE_MM,
    tintColor: q.tintColor,
    fillOpacity: 0.14,
    hovered: hoveredBase === q.plane,
  }));
  if (args.viewPlaneHovered) {
    out.push({
      id: 'view-plane',
      frame: buildCameraViewPlaneFrame(args.camera),
      sizeMm: VIEW_QUAD_SIZE_MM,
      tintColor: VIEW_PLANE_COLOR,
      fillOpacity: 0.22,
      hovered: true,
    });
  }
  return out;
}

/**
 * Plane of a coplanar pair that faces the camera: camera on the +normal side picks the document
 * plane (e.g. Top), camera on the -normal side picks its opposite (Bottom).
 */
export function baseQuadSideForCamera(
  plane: BasePlaneName,
  camera: CameraState,
): SketchBasePlaneChoice {
  const quad = BASE_QUADS.find((q) => q.plane === plane);
  if (!quad) return plane;
  const n = quad.frame.normal;
  const side =
    (camera.position.x - camera.target.x) * n.x +
    (camera.position.y - camera.target.y) * n.y +
    (camera.position.z - camera.target.z) * n.z;
  if (side >= 0) return plane;
  return `${plane}-` as SketchBasePlaneChoice;
}

/** Ray-picks one of the three origin plane quads at `point`; returns the side facing the camera. */
export function hitTestNewSketchBaseQuad(
  mod: Pick<WorldViewModule, 'screenRayAt'>,
  args: {
    readonly camera: CameraState;
    readonly viewport: { readonly width: number; readonly height: number };
    readonly point: { readonly x: number; readonly y: number };
  },
): SketchBasePlaneChoice | null {
  const ray = mod.screenRayAt(args.point, args.camera, args.viewport);
  const hit = pickPlanePreviewQuad(ray, PICKABLE_BASE_QUADS);
  return hit === 'XY' || hit === 'XZ' || hit === 'YZ'
    ? baseQuadSideForCamera(hit, args.camera)
    : null;
}

type NewSketchPickerDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly openMenu: OpenMenuKind;
  readonly setOpenMenu: (menu: OpenMenuKind) => void;
  readonly built: RebuildResult | null;
  readonly builtMeshes: readonly BodyMeshView[];
  readonly solids?: readonly WorldSolidMesh[] | undefined;
  readonly setSelectedSolids: (
    updater: (prev: readonly ModelSelectionRef[]) => readonly ModelSelectionRef[],
  ) => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

function pickFaceForNewSketch(
  deps: NewSketchPickerDeps,
  mod: WorldViewModule,
  point: { readonly x: number; readonly y: number },
): boolean {
  const pickSolids =
    deps.solids && deps.solids.length > 0
      ? deps.solids.filter((s) => !s.preview)
      : deps.builtMeshes;
  const hit = mod.pickWorldSolid({
    camera: deps.runtime.store.getCamera(),
    viewport: deps.viewport,
    pointerPx: point,
    solids: pickSolids,
    filters: filtersForMode('face'),
  });
  if (hit?.kind !== 'face') return false;
  deps.setSelectedSolids(() => [hit]);
  const evalRes = evaluateSelectedFaceForSketch({
    doc: deps.doc,
    built: deps.built,
    solids: pickSolids,
    selectedSolids: [hit],
  });
  if (!evalRes.ok) {
    deps.showToast(evalRes.reason, 'warn');
    return true;
  }
  const found = findFaceIdForPlane(pickSolids, evalRes.featureId, evalRes.plane);
  const worldSegs = found ? extractFaceBoundarySegments(found.solid, found.faceId) : undefined;
  createSketchOnFace(deps.runtime, evalRes, worldSegs);
  deps.setOpenMenu('none');
  return true;
}

function useNewSketchCanvasHandlers(
  deps: NewSketchPickerDeps,
  newSketchOpen: boolean,
  setHoveredQuad: (q: SketchBasePlaneChoice | null) => void,
) {
  const onCanvasHover = useCallback(
    (point: { readonly x: number; readonly y: number }) => {
      if (!newSketchOpen) return;
      const mod = getLoadedWorldView();
      if (!mod) return;
      setHoveredQuad(
        hitTestNewSketchBaseQuad(mod, {
          camera: deps.runtime.store.getCamera(),
          viewport: deps.viewport,
          point,
        }),
      );
    },
    [deps.runtime, deps.viewport, newSketchOpen, setHoveredQuad],
  );

  const onCanvasTap = useCallback(
    (point: { readonly x: number; readonly y: number }): boolean => {
      if (!newSketchOpen) return false;
      const mod = getLoadedWorldView();
      if (!mod) {
        void loadWorldView().catch(() => undefined);
        return true;
      }
      const quad = hitTestNewSketchBaseQuad(mod, {
        camera: deps.runtime.store.getCamera(),
        viewport: deps.viewport,
        point,
      });
      if (quad) {
        createSketchOnBasePlane(deps.runtime, quad);
        deps.setOpenMenu('none');
        return true;
      }
      return pickFaceForNewSketch(deps, mod, point);
    },
    [deps, newSketchOpen],
  );

  const onAuxEvent = useCallback(
    (event: ToolEvent): boolean => {
      if (!newSketchOpen) return false;
      if (event.kind === 'hover') {
        onCanvasHover(event.position);
        return false;
      }
      return event.kind === 'tap' ? onCanvasTap(event.position) : false;
    },
    [newSketchOpen, onCanvasHover, onCanvasTap],
  );
  return { onCanvasHover, onCanvasTap, onAuxEvent };
}

/** Manages 3D origin plane quad picking + camera View plane hover/create while New sketch is open. */
export function useNewSketchPicker(deps: NewSketchPickerDeps) {
  const newSketchOpen = deps.openMenu === 'new-sketch';
  const [hoveredQuad, setHoveredQuad] = useState<SketchBasePlaneChoice | null>(null);
  const [viewPlaneHovered, setViewPlaneHovered] = useState(false);

  useEffect(() => {
    if (!newSketchOpen) {
      setHoveredQuad(null);
      setViewPlaneHovered(false);
      return;
    }
    void loadWorldView().catch(() => undefined);
  }, [newSketchOpen]);

  const onCreateSketchOnViewPlane = useCallback(() => {
    createSketchOnViewPlane(deps.runtime);
    deps.setOpenMenu('none');
  }, [deps]);

  const liveCamera = useImperativeHostCamera(
    deps.runtime.imperativeCamera,
    deps.camera,
    newSketchOpen,
  );
  const canvasHandlers = useNewSketchCanvasHandlers(deps, newSketchOpen, setHoveredQuad);
  const planePreviews = useMemo(
    () =>
      buildNewSketchPlanePreviews({
        open: newSketchOpen,
        camera: liveCamera,
        hoveredQuad,
        viewPlaneHovered,
      }),
    [hoveredQuad, liveCamera, newSketchOpen, viewPlaneHovered],
  );

  return {
    planePreviews,
    onCreateSketchOnViewPlane,
    onHoverViewPlane: setViewPlaneHovered,
    ...canvasHandlers,
  };
}
