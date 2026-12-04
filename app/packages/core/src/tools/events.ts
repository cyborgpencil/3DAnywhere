import type { CameraState, Vec3 } from '../document/types';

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
  | 'sketch.newOnFace'
  | 'command.search'
  | 'tool.measure'
  | 'tool.construct'
  | 'project.export'
  | 'svg.import'
  | 'svg.export'
  | 'view.toggleProjection'
  | 'view.zoomIn'
  | 'view.zoomOut'
  | 'view.fitAll'
  | 'view.toggleGrid'
  | 'view.toggleSnap'
  | 'help.shortcuts'
  | 'select.vertex'
  | 'select.edge'
  | 'select.face'
  | 'select.toggleBody'
  | 'session.apply'
  | 'session.cancel';

export type NormalizedIntent =
  | { readonly channel: 'tool'; readonly event: ToolEvent }
  | { readonly channel: 'view'; readonly event: ViewGestureEvent }
  | { readonly channel: 'action'; readonly action: AppActionId; readonly timestampMs: number };

const MIN_CAMERA_ZOOM = 0.1;
const MAX_CAMERA_ZOOM = 100;
const ORBIT_SENSITIVITY_RAD = 0.005;

function roundCameraCoord(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function rotateOrbitVector(offset: Vec3, yawRad: number, pitchRad: number): Vec3 {
  const cosYaw = Math.cos(yawRad);
  const sinYaw = Math.sin(yawRad);
  const xYaw = offset.x * cosYaw - offset.z * sinYaw;
  const zYaw = offset.x * sinYaw + offset.z * cosYaw;

  const cosPitch = Math.cos(pitchRad);
  const sinPitch = Math.sin(pitchRad);
  const yPitch = offset.y * cosPitch - zYaw * sinPitch;
  const zPitch = offset.y * sinPitch + zYaw * cosPitch;

  return {
    x: roundCameraCoord(xYaw),
    y: roundCameraCoord(yPitch),
    z: roundCameraCoord(zPitch),
  };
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

  const offset: Vec3 = {
    x: camera.position.x - camera.target.x,
    y: camera.position.y - camera.target.y,
    z: camera.position.z - camera.target.z,
  };
  const yaw = -event.delta.x * ORBIT_SENSITIVITY_RAD;
  const pitch = -event.delta.y * ORBIT_SENSITIVITY_RAD;
  const rotated = rotateOrbitVector(offset, yaw, pitch);
  const nextUp = rotateOrbitVector(camera.up, yaw, pitch);
  const upLen = Math.hypot(nextUp.x, nextUp.y, nextUp.z) || 1;
  return {
    ...camera,
    position: {
      x: roundCameraCoord(camera.target.x + rotated.x),
      y: roundCameraCoord(camera.target.y + rotated.y),
      z: roundCameraCoord(camera.target.z + rotated.z),
    },
    up: {
      x: roundCameraCoord(nextUp.x / upLen),
      y: roundCameraCoord(nextUp.y / upLen),
      z: roundCameraCoord(nextUp.z / upLen),
    },
  };
}
