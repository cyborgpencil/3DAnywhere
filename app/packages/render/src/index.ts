export {
  syncThreeCamera,
  createMatchedThreeCamera,
  WORLD_VIEW_FOV_DEG,
} from './camera/syncThreeCamera';
export {
  WorldViewCanvas,
  type WorldViewCanvasProps,
  type WorldLineSeg,
  type WorldPolyline,
  type WorldPointMark,
  type RenderPlaneFrame,
} from './scene/WorldViewCanvas';

export {
  addWorldSolids,
  type WorldSolidMesh,
  type ModelSelectionRef,
  type SolidMoveOffset,
} from './scene/worldSolids';
export {
  pickWorldSolid,
  boxSelectWorldSolids,
  type WorldPickFilters,
  type WorldPickHit,
} from './scene/worldPick';
export {
  GIZMO_AXIS_DIRS,
  GIZMO_COLORS,
  GIZMO_PLANE_SPECS,
  GIZMO_SCREEN_LENGTH_PX,
  computeGizmoDragDelta,
  computeGizmoHandleStartHit,
  computeGizmoScreenLayout,
  computeGizmoWorldLength,
  computeSelectionPivot,
  pickGizmoHandle,
  projectRayOntoAxis,
  projectRayOntoPlane,
  projectWorldToScreen,
  resolveSnapStepMm,
  screenRayAt,
  snapScalarMm,
  type GizmoAxis,
  type GizmoHandleId,
  type GizmoModifiers,
  type GizmoPlane,
  type GizmoRay,
  type GizmoScreenLayout,
  type GizmoScreenPoint,
  type GizmoSnapMode,
  type MoveGizmoRenderState,
} from './gizmo/moveGizmoMath';
