import {
  createDefaultCamera,
  getSketchNode,
  is3DSketch,
  type CameraState,
  type Point2D,
  type ProjectDocument,
  type Vec2Mm,
} from '@3da/core';
import { screenToSketch, sketchToScreen } from '@3da/ui';
import {
  XY_PLANE_FRAME,
  isExactXyTopOrtho,
  isSketchNormalView,
  planeFrameFromNode,
  projectPlaneToScreen,
  projectScreenToPlane,
  type PlaneFrame,
} from '../../features/view-cube/src/index';
import { resolveConstructionPlane } from '../../features/add-plane/src/index';
import { resolveFacePlane, type BuiltFaceResults } from '../../features/sketch-on-face/src/index';

export const CANVAS_PX_PER_MM = 4;

let activeBuiltResults: BuiltFaceResults | null = null;

/** Updates the built-feature cache used to resolve face-based sketch planes synchronously. */
export function setActiveBuiltResults(built: BuiltFaceResults | null): void {
  activeBuiltResults = built;
}

/** True when a non-suppressed Move feature has already moved this plane or a sketch using it. */
export function isFacePlaneDetachedByMove(doc: ProjectDocument, planeId: string): boolean {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'component') continue;
    for (const feature of node.features) {
      if (feature.suppressed || feature.kind !== 'move') continue;
      if (feature.targetKind === 'plane' && feature.targetIds.includes(planeId)) return true;
      if (
        feature.targetKind === 'sketch' &&
        feature.targetIds.some((sid) => {
          const sk = doc.nodes[sid];
          return sk?.kind === 'sketch' && sk.planeId === planeId;
        })
      ) {
        return true;
      }
    }
  }
  return false;
}

/** Resolves a plane node's live frame, including face-based planes from built feature output. */
export function resolvePlaneNodeFrame(
  doc: ProjectDocument,
  planeId: string,
  built?: BuiltFaceResults | null,
): PlaneFrame {
  const node = doc.nodes[planeId];
  if (node?.kind !== 'plane') return XY_PLANE_FRAME;
  if (
    (node.source.kind === 'face' ||
      (node.source.kind === 'offset' && node.source.face !== undefined)) &&
    isFacePlaneDetachedByMove(doc, node.id)
  ) {
    return planeFrameFromNode(node);
  }
  if (node.source.kind === 'face') {
    const resolved = resolveFacePlane(doc, built ?? activeBuiltResults, node.source);
    if (resolved !== null) {
      return planeFrameFromNode({
        originMm: resolved.originMm,
        normal: resolved.normal,
        xAxis: resolved.xAxis,
      });
    }
  }
  if (node.source.kind === 'offset' || node.source.kind === 'angle') {
    const faceResults = built ?? activeBuiltResults;
    const resolved = resolveConstructionPlane(doc, node, (face) => {
      const r = resolveFacePlane(doc, faceResults, face);
      return r
        ? planeFrameFromNode({ originMm: r.originMm, normal: r.normal, xAxis: r.xAxis })
        : null;
    });
    return resolved.frame;
  }
  return planeFrameFromNode(node);
}

/** Plane frame of the open sketch, or the XY origin frame when none is open. */
export function getActivePlaneFrame(
  doc: ProjectDocument,
  built?: BuiltFaceResults | null,
): PlaneFrame {
  const sketch = doc.activeSketchId !== null ? getSketchNode(doc, doc.activeSketchId) : undefined;
  if (!sketch) return XY_PLANE_FRAME;
  return resolvePlaneNodeFrame(doc, sketch.planeId, built);
}

export function isActiveSketchNormal(camera: CameraState, doc: ProjectDocument): boolean {
  const sketch = doc.activeSketchId !== null ? doc.nodes[doc.activeSketchId] : undefined;
  if (is3DSketch(sketch)) return false;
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
    frame.origin.y === 0 &&
    frame.origin.z === 0
  );
}

/** CSS-pixel canvas coordinates to 2D sketch millimetres on the given (or XY) plane. */
export function projectCanvasToSketch(
  point: Point2D,
  size: { readonly width: number; readonly height: number },
  camera: CameraState = createDefaultCamera(),
  frame: PlaneFrame = XY_PLANE_FRAME,
): Vec2Mm {
  if (isDefaultXyFrame(frame) && isExactXyTopOrtho(camera)) {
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
  if (isDefaultXyFrame(frame) && isExactXyTopOrtho(camera)) {
    return sketchToScreen(point, camera, size, CANVAS_PX_PER_MM);
  }
  return projectPlaneToScreen(point, camera, size, frame, CANVAS_PX_PER_MM);
}
