import {
  createDefaultCamera,
  getSketchNode,
  type CameraState,
  type Point2D,
  type ProjectDocument,
  type Vec2Mm,
} from '@3da/core';
import { screenToSketch, sketchToScreen } from '@3da/ui';
import {
  XY_PLANE_FRAME,
  isSketchNormalView,
  planeFrameFromNode,
  projectPlaneToScreen,
  projectScreenToPlane,
  type PlaneFrame,
} from '../../features/view-cube/src/index';

export const CANVAS_PX_PER_MM = 4;

/** Plane frame of the open sketch, or the XY origin frame when none is open. */
export function getActivePlaneFrame(doc: ProjectDocument): PlaneFrame {
  const sketch = doc.activeSketchId !== null ? getSketchNode(doc, doc.activeSketchId) : undefined;
  if (!sketch) return XY_PLANE_FRAME;
  const node = doc.nodes[sketch.planeId];
  if (node?.kind !== 'plane') return XY_PLANE_FRAME;
  return planeFrameFromNode(node);
}

export function isActiveSketchNormal(camera: CameraState, doc: ProjectDocument): boolean {
  return isSketchNormalView(camera, getActivePlaneFrame(doc).normal);
}

function isDefaultXyFrame(frame: PlaneFrame): boolean {
  return (
    frame.normal.x === 0 &&
    frame.normal.y === 0 &&
    frame.normal.z === 1 &&
    frame.xAxis.x === 1 &&
    frame.xAxis.y === 0 &&
    frame.xAxis.z === 0 &&
    frame.origin.x === 0 &&
    frame.origin.y === 0
  );
}

/** CSS-pixel canvas coordinates to 2D sketch millimetres on the given (or XY) plane. */
export function projectCanvasToSketch(
  point: Point2D,
  size: { readonly width: number; readonly height: number },
  camera: CameraState = createDefaultCamera(),
  frame: PlaneFrame = XY_PLANE_FRAME,
): Vec2Mm {
  const useFastXy =
    isDefaultXyFrame(frame) &&
    isSketchNormalView(camera, frame.normal) &&
    camera.projection === 'orthographic';
  if (useFastXy) {
    return screenToSketch(point, camera, size, CANVAS_PX_PER_MM);
  }
  return projectScreenToPlane(point, camera, size, frame, CANVAS_PX_PER_MM) ?? { x: 0, y: 0 };
}

/** Sketch millimetres on a plane to CSS-pixel canvas coordinates. */
export function projectSketchToCanvas(
  point: Vec2Mm,
  size: { readonly width: number; readonly height: number },
  camera: CameraState,
  frame: PlaneFrame = XY_PLANE_FRAME,
): Point2D {
  const useFastXy =
    isDefaultXyFrame(frame) &&
    isSketchNormalView(camera, frame.normal) &&
    camera.projection === 'orthographic';
  if (useFastXy) {
    return sketchToScreen(point, camera, size, CANVAS_PX_PER_MM);
  }
  return projectPlaneToScreen(point, camera, size, frame, CANVAS_PX_PER_MM);
}
