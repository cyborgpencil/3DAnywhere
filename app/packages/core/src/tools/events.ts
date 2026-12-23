import type { CameraState } from '../document/types';
import { orbitCameraWithPointer } from './orbitTurn';

export type Point2D = {
  readonly x: number;
  readonly y: number;
};

export type InputModifiers = {
  readonly shift: boolean;
  readonly ctrl: boolean;
  readonly alt: boolean;
  readonly meta: boolean;
};

export type ToolEvent =
  | {
      readonly kind: 'tap';
      readonly position: Point2D;
      readonly modifiers: InputModifiers;
      readonly timestampMs: number;
    }
  | {
      readonly kind: 'doubleTap';
      readonly position: Point2D;
      readonly modifiers: InputModifiers;
      readonly timestampMs: number;
    }
  | {
      readonly kind: 'longPress';
      readonly position: Point2D;
      readonly modifiers: InputModifiers;
      readonly timestampMs: number;
    }
  | {
      readonly kind: 'dragStart' | 'dragMove' | 'dragEnd';
      readonly position: Point2D;
      readonly start: Point2D;
      readonly delta: Point2D;
      readonly modifiers: InputModifiers;
      readonly timestampMs: number;
    }
  | {
      readonly kind: 'dragCancel';
      readonly position: Point2D;
      readonly start: Point2D;
      readonly modifiers: InputModifiers;
      readonly timestampMs: number;
    }
  | {
      readonly kind: 'hover';
      readonly position: Point2D;
      readonly modifiers: InputModifiers;
      readonly timestampMs: number;
    }
  | {
      readonly kind: 'hoverEnd';
      readonly timestampMs: number;
    };

export type ViewGestureEvent =
  | {
      readonly kind: 'orbit';
      readonly delta: Point2D;
      readonly position: Point2D;
      readonly modifiers: InputModifiers;
      readonly timestampMs: number;
    }
  | {
      readonly kind: 'pan';
      readonly delta: Point2D;
      readonly center: Point2D;
      readonly modifiers: InputModifiers;
      readonly timestampMs: number;
    }
  | {
      readonly kind: 'zoom';
      readonly scaleFactor: number;
      readonly center: Point2D;
      readonly deltaY?: number | undefined;
      readonly modifiers: InputModifiers;
      readonly timestampMs: number;
    };

export type AppActionId =
  | 'tool.leave'
  | 'edit.undo'
  | 'edit.redo'
  | 'edit.delete'
  | 'edit.duplicate'
  | 'edit.copy'
  | 'edit.paste'
  | 'edit.selectAll'
  | 'tool.line'
  | 'tool.rect'
  | 'tool.circle'
  | 'tool.arc'
  | 'tool.node'
  | 'tool.polygon'
  | 'tool.spline'
  | 'tool.ellipse'
  | 'tool.mirror'
  | 'tool.trim'
  | 'tool.dimension'
  | 'tool.constrain'
  | 'tool.extrude'
  | 'tool.revolve'
  | 'tool.boolean'
  | 'tool.hole'
  | 'tool.fillet'
  | 'tool.chamfer'
  | 'tool.move'
  | 'tool.split'
  | 'tool.pattern'
  | 'tool.shell'
  | 'tool.draft'
  | 'tool.sweep'
  | 'tool.loft'
  | 'tool.bridge'
  | 'tool.circularPattern'
  | 'tool.mirrorBody'
  | 'tool.directEdit'
  | 'tool.offset'
  | 'tool.hatch'
  | 'tool.strokeOutline'
  | 'tool.combineRegions'
  | 'tool.traceImage'
  | 'tool.svgExtrude'
  | 'tool.project'
  | 'tool.break-link'
  | 'sketch.newOnFace'
  | 'sketch.new3d'
  | 'sketch.changePlane'
  | 'command.search'
  | 'tool.measure'
  | 'tool.construct'
  | 'tool.addPlane'
  | 'tool.addAxis'
  | 'tool.addPoint'
  | 'tool.paramAddon'
  | 'tool.bolt'
  | 'tool.nut'
  | 'tool.boltTool'
  | 'project.export'
  | 'machine.export'
  | 'tool.camSetup'
  | 'tool.camToolLibrary'
  | 'tool.camFinishing'
  | 'tool.camRoughing'
  | 'tool.camDrilling'
  | 'tool.camSimulate'
  | 'tool.camPostExport'
  | 'tool.scanImport'
  | 'tool.scanCrop'
  | 'tool.scanClean'
  | 'tool.scanDecimate'
  | 'tool.scanRemesh'
  | 'tool.scanReconstruct'
  | 'tool.scanSlice'
  | 'tool.scanToMesh'
  | 'svg.import'
  | 'svg.export'
  | 'image.place'
  | 'view.toggleProjection'
  | 'view.front'
  | 'view.back'
  | 'view.right'
  | 'view.left'
  | 'view.top'
  | 'view.bottom'
  | 'view.zoomIn'
  | 'view.zoomOut'
  | 'view.fitAll'
  | 'view.frameSelected'
  | 'view.orbitUp'
  | 'view.orbitDown'
  | 'view.orbitLeft'
  | 'view.orbitRight'
  | 'view.orbitOpposite'
  | 'view.panUp'
  | 'view.panDown'
  | 'view.panLeft'
  | 'view.panRight'
  | 'view.rollCcw'
  | 'view.rollCw'
  | 'view.toggleGrid'
  | 'view.toggleSnap'
  | 'help.shortcuts'
  | 'select.vertex'
  | 'select.edge'
  | 'select.face'
  | 'select.toggleBody'
  | 'session.apply'
  | 'session.cancel'
  | 'mode.electronics';

export type NormalizedIntent =
  | { readonly channel: 'tool'; readonly event: ToolEvent }
  | { readonly channel: 'view'; readonly event: ViewGestureEvent }
  | { readonly channel: 'action'; readonly action: AppActionId; readonly timestampMs: number };

const MIN_CAMERA_ZOOM = 0.1;
const MAX_CAMERA_ZOOM = 100;

function roundCameraCoord(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/** Applies a normalized view gesture onto an immutable CameraState. */
export function applyViewGestureToCamera(
  camera: CameraState,
  event: ViewGestureEvent,
): CameraState {
  if (event.kind === 'pan') {
    const scale = 1 / Math.max(camera.zoom, MIN_CAMERA_ZOOM);
    const dx = roundCameraCoord(-event.delta.x * scale);
    const dy = roundCameraCoord(event.delta.y * scale);
    return {
      ...camera,
      position: {
        x: roundCameraCoord(camera.position.x + dx),
        y: roundCameraCoord(camera.position.y + dy),
        z: camera.position.z,
      },
      target: {
        x: roundCameraCoord(camera.target.x + dx),
        y: roundCameraCoord(camera.target.y + dy),
        z: camera.target.z,
      },
    };
  }

  if (event.kind === 'zoom') {
    const nextZoom = Math.min(
      MAX_CAMERA_ZOOM,
      Math.max(MIN_CAMERA_ZOOM, camera.zoom * event.scaleFactor),
    );
    return {
      ...camera,
      zoom: roundCameraCoord(nextZoom),
    };
  }

  return orbitCameraWithPointer(camera, event.delta);
}
