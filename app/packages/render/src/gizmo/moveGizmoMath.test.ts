import { describe, expect, it } from 'vitest';
import type { CameraState } from '@3da/core';
import type { WorldSolidMesh } from '../scene/worldSolids';
import {
  computeGizmoDragDelta,
  computeGizmoHandleStartHit,
  computeGizmoScaleDrag,
  computeGizmoScreenLayout,
  computeGizmoWorldLength,
  computeSelectionPivot,
  GIZMO_AXIS_DIRS,
  GIZMO_SCREEN_LENGTH_PX,
  pickGizmoHandle,
  projectRayOntoAxis,
  projectRayOntoPlane,
  projectWorldToScreen,
  resolveScaleSnapStep,
  resolveSnapStepMm,
  screenRayAt,
  snapScalarMm,
} from './moveGizmoMath';
import { pickTransformOriginPoint } from './originPick';

const VIEWPORT = { width: 1280, height: 720 };

const ISO_PERSP: CameraState = {
  position: { x: 100, y: -100, z: 100 },
  target: { x: 0, y: 0, z: 0 },
  up: { x: 0, y: 0, z: 1 },
  projection: 'perspective',
  zoom: 1,
};

const ISO_ORTHO: CameraState = {
  ...ISO_PERSP,
  projection: 'orthographic',
  zoom: 2.5,
};

function makeBoxSolid(handleId: string, minX: number, maxX: number): WorldSolidMesh {
  return {
    handleId,
    featureId: `feat-${handleId}`,
    mesh: {
      positionsMm: new Float32Array([minX, 0, 0, maxX, 20, 10]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1]),
      indices: new Uint32Array([0, 1, 0]),
      triangleCount: 1,
    },
  };
}

describe('move gizmo math', () => {
  it('computes constant screen size, axis/plane projection, snapping, pivot, and handle picking', () => {
    // 1. Constant screen size in Ortho and Persp across distances and zooms
    const pivot = { x: 15, y: 10, z: 5 };
    const orthoLen = computeGizmoWorldLength(pivot, ISO_ORTHO, VIEWPORT);
    expect(orthoLen).toBeCloseTo(GIZMO_SCREEN_LENGTH_PX / (ISO_ORTHO.zoom * 4), 5);
    const orthoZoomedOut = computeGizmoWorldLength(pivot, { ...ISO_ORTHO, zoom: 0.5 }, VIEWPORT);
    expect(orthoZoomedOut).toBeCloseTo(orthoLen * 5, 5);

    const perspLenNear = computeGizmoWorldLength(pivot, ISO_PERSP, VIEWPORT);
    const perspFarCam: CameraState = {
      ...ISO_PERSP,
      position: { x: 200, y: -200, z: 200 },
    };
    const perspLenFar = computeGizmoWorldLength(pivot, perspFarCam, VIEWPORT);
    expect(perspLenFar).toBeGreaterThan(perspLenNear * 1.8);
    // Verify projected screen length of an axis perpendicular to the camera stays close to GIZMO_SCREEN_LENGTH_PX
    const frontCam: CameraState = {
      position: { x: 0, y: -120, z: 0 },
      target: { x: 0, y: 0, z: 0 },
      up: { x: 0, y: 0, z: 1 },
      projection: 'perspective',
      zoom: 1.5,
    };
    const frontLen = computeGizmoWorldLength({ x: 0, y: 0, z: 0 }, frontCam, VIEWPORT);
    const p0 = projectWorldToScreen({ x: 0, y: 0, z: 0 }, frontCam, VIEWPORT);
    const p1 = projectWorldToScreen({ x: frontLen, y: 0, z: 0 }, frontCam, VIEWPORT);
    expect(Math.hypot(p1.x - p0.x, p1.y - p0.y)).toBeCloseTo(GIZMO_SCREEN_LENGTH_PX, 1);

    // 2. Selection pivot computes AABB center across selected solids only
    const solids = [makeBoxSolid('h1', 0, 30), makeBoxSolid('h2', 100, 120)];
    expect(computeSelectionPivot(solids, [{ kind: 'body', handleId: 'h1' }])).toEqual({
      x: 15,
      y: 10,
      z: 5,
    });
    expect(
      computeSelectionPivot(solids, [
        { kind: 'body', handleId: 'h1' },
        { kind: 'body', handleId: 'h2' },
      ]),
    ).toEqual({ x: 60, y: 10, z: 5 });
    expect(computeSelectionPivot(solids, [])).toBeNull();

    // 3. Axis and plane ray projections
    const rayRight = { origin: { x: 22, y: -50, z: 0 }, dir: { x: 0, y: 1, z: 0 } };
    expect(projectRayOntoAxis(rayRight, { x: 0, y: 0, z: 0 }, GIZMO_AXIS_DIRS.x)).toBeCloseTo(
      22,
      5,
    );
    expect(
      projectRayOntoAxis(
        { origin: { x: 0, y: 0, z: 0 }, dir: { x: 1, y: 0, z: 0 } },
        { x: 0, y: 0, z: 0 },
        GIZMO_AXIS_DIRS.x,
      ),
    ).toBeNull();

    const hitXY = projectRayOntoPlane(
      { origin: { x: 12, y: -8, z: 40 }, dir: { x: 0, y: 0, z: -1 } },
      { x: 0, y: 0, z: 5 },
      { x: 0, y: 0, z: 1 },
      true,
    );
    expect(hitXY).toEqual({ x: 12, y: -8, z: 5 });
    expect(
      projectRayOntoPlane(
        { origin: { x: 0, y: 0, z: 0 }, dir: { x: 1, y: 0, z: 0 } },
        { x: 0, y: 0, z: 5 },
        { x: 0, y: 0, z: 1 },
      ),
    ).toBeNull();

    // 4. Snapping modes + Ctrl toggle + Shift fine 0.1 mm + -0 safety
    expect(resolveSnapStepMm('1mm', 5, { ctrl: false, shift: false })).toBe(1);
    expect(resolveSnapStepMm('1mm', 5, { ctrl: true, shift: false })).toBeNull();
    expect(resolveSnapStepMm('1mm', 5, { ctrl: false, shift: true })).toBe(0.1);
    expect(resolveSnapStepMm('grid', 5, { ctrl: false, shift: false })).toBe(5);
    expect(resolveSnapStepMm('grid', 5, { ctrl: true, shift: false })).toBeNull();
    expect(resolveSnapStepMm('grid', 5, { ctrl: false, shift: true })).toBe(0.1);
    expect(resolveSnapStepMm('off', 5, { ctrl: false, shift: false })).toBeNull();
    expect(resolveSnapStepMm('off', 5, { ctrl: true, shift: false })).toBe(1);
    expect(resolveSnapStepMm('off', 5, { ctrl: false, shift: true })).toBe(0.1);

    expect(snapScalarMm(19.6, 1)).toBe(20);
    expect(snapScalarMm(19.6, 5)).toBe(20);
    expect(snapScalarMm(19.64, 0.1)).toBe(19.6);
    expect(Object.is(snapScalarMm(-0.00001, 1), 0)).toBe(true);
    expect(snapScalarMm(12.34567, null)).toBe(12.3457);

    // 5. Screen layout & handle hit-testing (center, planes, axes, empty)
    const layout = computeGizmoScreenLayout(pivot, ISO_PERSP, VIEWPORT);
    expect(
      pickGizmoHandle({
        pointerPx: layout.center,
        pivotMm: pivot,
        camera: ISO_PERSP,
        viewport: VIEWPORT,
      }),
    ).toBe('center');
    expect(
      pickGizmoHandle({
        pointerPx: layout.planeXY,
        pivotMm: pivot,
        camera: ISO_PERSP,
        viewport: VIEWPORT,
      }),
    ).toBe('plane-xy');
    expect(
      pickGizmoHandle({
        pointerPx: layout.planeYZ,
        pivotMm: pivot,
        camera: ISO_PERSP,
        viewport: VIEWPORT,
      }),
    ).toBe('plane-yz');
    expect(
      pickGizmoHandle({
        pointerPx: layout.planeZX,
        pivotMm: pivot,
        camera: ISO_PERSP,
        viewport: VIEWPORT,
      }),
    ).toBe('plane-zx');
    expect(
      pickGizmoHandle({
        pointerPx: layout.xTip,
        pivotMm: pivot,
        camera: ISO_PERSP,
        viewport: VIEWPORT,
      }),
    ).toBe('axis-x');
    expect(
      pickGizmoHandle({
        pointerPx: layout.yTip,
        pivotMm: pivot,
        camera: ISO_PERSP,
        viewport: VIEWPORT,
      }),
    ).toBe('axis-y');
    expect(
      pickGizmoHandle({
        pointerPx: layout.zTip,
        pivotMm: pivot,
        camera: ISO_PERSP,
        viewport: VIEWPORT,
      }),
    ).toBe('axis-z');
    expect(
      pickGizmoHandle({
        pointerPx: { x: 10, y: 10 },
        pivotMm: pivot,
        camera: ISO_PERSP,
        viewport: VIEWPORT,
      }),
    ).toBeNull();

    // 6. Drag delta computation along X axis (snapped 1 mm) and XY plane (snapped 5 mm) and center
    const startPt = projectWorldToScreen(pivot, ISO_PERSP, VIEWPORT);
    const targetXPt = projectWorldToScreen(
      { x: pivot.x + 19.7, y: pivot.y, z: pivot.z },
      ISO_PERSP,
      VIEWPORT,
    );
    const startRayX = screenRayAt(startPt, ISO_PERSP, VIEWPORT);
    const startHitX = computeGizmoHandleStartHit({
      handle: 'axis-x',
      ray: startRayX,
      pivotMm: pivot,
      camera: ISO_PERSP,
    });
    expect(startHitX).not.toBeNull();
    if (startHitX) {
      const deltaX = computeGizmoDragDelta({
        handle: 'axis-x',
        startDeltaMm: { x: 0, y: 0, z: 0 },
        startHitWorldMm: startHitX,
        pivotAtDragStartMm: pivot,
        currentRay: screenRayAt(targetXPt, ISO_PERSP, VIEWPORT),
        camera: ISO_PERSP,
        snapStepMm: 1,
      });
      expect(deltaX).toEqual({ x: 20, y: 0, z: 0 });
    }

    const targetXYPt = projectWorldToScreen(
      { x: pivot.x + 34.4, y: pivot.y - 11.2, z: pivot.z },
      ISO_PERSP,
      VIEWPORT,
    );
    const startHitXY = computeGizmoHandleStartHit({
      handle: 'plane-xy',
      ray: startRayX,
      pivotMm: pivot,
      camera: ISO_PERSP,
    });
    expect(startHitXY).not.toBeNull();
    if (startHitXY) {
      const deltaXY = computeGizmoDragDelta({
        handle: 'plane-xy',
        startDeltaMm: { x: 0, y: 0, z: 3 },
        startHitWorldMm: startHitXY,
        pivotAtDragStartMm: pivot,
        currentRay: screenRayAt(targetXYPt, ISO_PERSP, VIEWPORT),
        camera: ISO_PERSP,
        snapStepMm: 5,
      });
      expect(deltaXY).toEqual({ x: 35, y: -10, z: 3 });
    }
  });

  it('isolates pickGizmoHandle strictly to move, rotate, or scale handles and computes uniform vs per-axis scale drags', () => {
    const pivot = { x: 10, y: 10, z: 10 };
    const layout = computeGizmoScreenLayout(pivot, ISO_PERSP, VIEWPORT);

    // Move mode ignores rotation rings and picks X tip + plane XY + center
    expect(
      pickGizmoHandle({
        pointerPx: layout.rotZ,
        pivotMm: pivot,
        camera: ISO_PERSP,
        viewport: VIEWPORT,
        mode: 'move',
      }),
    ).toBeNull();
    expect(
      pickGizmoHandle({
        pointerPx: layout.xTip,
        pivotMm: pivot,
        camera: ISO_PERSP,
        viewport: VIEWPORT,
        mode: 'move',
      }),
    ).toBe('axis-x');

    // Rotate mode picks rot-z ring and ignores move arrow tips & center handle
    expect(
      pickGizmoHandle({
        pointerPx: layout.rotZ,
        pivotMm: pivot,
        camera: ISO_PERSP,
        viewport: VIEWPORT,
        mode: 'rotate',
      }),
    ).toBe('rot-z');
    expect(
      pickGizmoHandle({
        pointerPx: layout.xTip,
        pivotMm: pivot,
        camera: ISO_PERSP,
        viewport: VIEWPORT,
        mode: 'rotate',
      }),
    ).toBeNull();
    expect(
      pickGizmoHandle({
        pointerPx: layout.center,
        pivotMm: pivot,
        camera: ISO_PERSP,
        viewport: VIEWPORT,
        mode: 'rotate',
      }),
    ).toBeNull();

    // Scale mode picks scale-uniform center and scale-x tip, ignoring rotate rings
    expect(
      pickGizmoHandle({
        pointerPx: layout.center,
        pivotMm: pivot,
        camera: ISO_PERSP,
        viewport: VIEWPORT,
        mode: 'scale',
      }),
    ).toBe('scale-uniform');
    expect(
      pickGizmoHandle({
        pointerPx: layout.xTip,
        pivotMm: pivot,
        camera: ISO_PERSP,
        viewport: VIEWPORT,
        mode: 'scale',
      }),
    ).toBe('scale-x');
    expect(
      pickGizmoHandle({
        pointerPx: layout.rotZ,
        pivotMm: pivot,
        camera: ISO_PERSP,
        viewport: VIEWPORT,
        mode: 'scale',
      }),
    ).toBeNull();

    // Scale snap steps + uniform vs per-axis drags
    expect(resolveScaleSnapStep('1mm', { ctrl: false, shift: false })).toBe(0.05);
    expect(resolveScaleSnapStep('1mm', { ctrl: true, shift: false })).toBeNull();
    expect(resolveScaleSnapStep('1mm', { ctrl: false, shift: true })).toBe(0.01);

    const worldLen = computeGizmoWorldLength(pivot, ISO_PERSP, VIEWPORT);
    const startPt = projectWorldToScreen(pivot, ISO_PERSP, VIEWPORT);
    const draggedPt = projectWorldToScreen(
      { x: pivot.x + worldLen * 0.5, y: pivot.y, z: pivot.z },
      ISO_PERSP,
      VIEWPORT,
    );
    const startRay = screenRayAt(startPt, ISO_PERSP, VIEWPORT);
    const startHit = computeGizmoHandleStartHit({
      handle: 'scale-x',
      ray: startRay,
      pivotMm: pivot,
      camera: ISO_PERSP,
    });
    expect(startHit).not.toBeNull();
    if (startHit) {
      const uniform = computeGizmoScaleDrag({
        handle: 'scale-x',
        startScale: { x: 1, y: 1, z: 1 },
        startHitWorldMm: startHit,
        pivotAtDragStartMm: pivot,
        currentRay: screenRayAt(draggedPt, ISO_PERSP, VIEWPORT),
        camera: ISO_PERSP,
        viewport: VIEWPORT,
        snapStep: 0.05,
        uniform: true,
      });
      expect(uniform.x).toBeGreaterThan(1.4);
      expect(uniform.y).toBe(uniform.x);
      expect(uniform.z).toBe(uniform.x);

      const perAxis = computeGizmoScaleDrag({
        handle: 'scale-x',
        startScale: { x: 1, y: 1, z: 1 },
        startHitWorldMm: startHit,
        pivotAtDragStartMm: pivot,
        currentRay: screenRayAt(draggedPt, ISO_PERSP, VIEWPORT),
        camera: ISO_PERSP,
        viewport: VIEWPORT,
        snapStep: 0.05,
        uniform: false,
      });
      expect(perAxis.x).toBe(uniform.x);
      expect(perAxis.y).toBe(1);
      expect(perAxis.z).toBe(1);
    }

    // 7. Sub-element selection pivot (face, edge, vertex) + pickTransformOriginPoint
    const faceSolid: WorldSolidMesh = {
      handleId: 'h-sub',
      featureId: 'f-sub',
      mesh: {
        positionsMm: new Float32Array([
          0, 0, 0, 20, 0, 0, 20, 20, 0, 0, 20, 0, 0, 0, 10, 20, 0, 10, 20, 20, 10, 0, 20, 10,
        ]),
        normals: new Float32Array(24),
        indices: new Uint32Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]),
        triangleCount: 4,
        faceGroups: [
          { start: 0, count: 2, faceId: 1 },
          { start: 2, count: 2, faceId: 2 },
        ],
        edgePositionsMm: new Float32Array([0, 0, 10, 20, 0, 10]),
        edgeGroups: [{ start: 0, count: 2, edgeId: 5 }],
      },
    };
    expect(
      computeSelectionPivot([faceSolid], [{ kind: 'face', handleId: 'h-sub', faceId: 2 }]),
    ).toEqual({
      x: 10,
      y: 10,
      z: 10,
    });
    expect(
      computeSelectionPivot([faceSolid], [{ kind: 'edge', handleId: 'h-sub', edgeId: 5 }]),
    ).toEqual({
      x: 10,
      y: 0,
      z: 10,
    });
    expect(
      computeSelectionPivot(
        [faceSolid],
        [{ kind: 'vertex', handleId: 'h-sub', vertexId: 7, pointMm: { x: 0, y: 20, z: 10 } }],
      ),
    ).toEqual({ x: 0, y: 20, z: 10 });

    const topCam: CameraState = {
      position: { x: 0, y: 0, z: 200 },
      target: { x: 0, y: 0, z: 0 },
      up: { x: 0, y: 1, z: 0 },
      projection: 'perspective',
      zoom: 1,
    };
    const originScreen = projectWorldToScreen({ x: 0, y: 0, z: 0 }, topCam, VIEWPORT);
    const pickedOrigin = pickTransformOriginPoint({
      pointerPx: { x: originScreen.x, y: originScreen.y },
      camera: topCam,
      viewport: VIEWPORT,
      solids: [],
    });
    expect(pickedOrigin).toEqual({ pointMm: { x: 0, y: 0, z: 0 }, label: 'World origin' });

    const pickedPlane = pickTransformOriginPoint({
      pointerPx: { x: originScreen.x + 80, y: originScreen.y - 40 },
      camera: topCam,
      viewport: VIEWPORT,
      solids: [],
      fallbackPlaneZMm: 12,
    });
    expect(pickedPlane?.label).toBe('Custom point');
    expect(pickedPlane?.pointMm.z).toBeCloseTo(12, 4);
  });
});
