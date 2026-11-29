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

export { addWorldSolids, type WorldSolidMesh, type ModelSelectionRef } from './scene/worldSolids';
export {
  pickWorldSolid,
  boxSelectWorldSolids,
  type WorldPickFilters,
  type WorldPickHit,
} from './scene/worldPick';
