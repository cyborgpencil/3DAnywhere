import {
  addNodeCommand,
  addSketchEntityCommand,
  createDefaultCamera,
  createDocument,
  createSketchCommand,
  findBasePlaneId,
  setActiveSketchCommand,
} from '@3da/core';
import { describe, expect, it } from 'vitest';
import {
  lookAtFace,
  lookAtPoint,
  resolveLookAtTarget,
  resolveMultiOutlinerLookAtTarget,
  type LookAtSolid,
} from './lookAt';
import {
  applyFaceTapLock,
  applyProjectionChangeLock,
  applyToggleProjectionLock,
  formatLockedFaceName,
} from './viewLock';
import {
  cameraForNamedView,
  classifyNamedView,
  defaultIsoCamera,
  formatViewLabel,
  isExactXyTopOrtho,
  isSketchNormalView,
  lookAtSketchPlane,
  cubePickFromUv,
  namedViewFromCubePick,
  rollCamera,
  setProjection,
  SKETCH_PLANE_NORMALS,
  toggleProjection,
  viewModeFromCamera,
} from './views';

describe('view cube named views and sketch-normal detection', () => {
  it('maps named views, sketch-normal detection, Look at, 90° rolls, and projection toggle', () => {
    const cam = createDefaultCamera();
    expect(classifyNamedView(cam)).toBe('top');
    expect(formatViewLabel(cam)).toBe('Top · Ortho');
    expect(isSketchNormalView(cam, SKETCH_PLANE_NORMALS.xy)).toBe(true);
    expect(isExactXyTopOrtho(cam)).toBe(true);
    expect(viewModeFromCamera(cam, SKETCH_PLANE_NORMALS.xy)).toBe('sketch');

    // Orbiting even 2° off Top must not auto-snap back to Sketch normal or 2D fast path.
    const rad2 = (2 * Math.PI) / 180;
    const tilted2Deg = {
      ...cam,
      position: {
        x: Math.sin(rad2) * 200,
        y: 0,
        z: Math.cos(rad2) * 200,
      },
    };
    expect(isSketchNormalView(tilted2Deg, SKETCH_PLANE_NORMALS.xy)).toBe(false);
    expect(isExactXyTopOrtho(tilted2Deg)).toBe(false);
    expect(viewModeFromCamera(tilted2Deg, SKETCH_PLANE_NORMALS.xy)).toBe('3d-view');

    expect(namedViewFromCubePick('top', 0.5, 0.5)).toBe('top');
    expect(namedViewFromCubePick('front', 0.5, 0.5)).toBe('front');
    expect(namedViewFromCubePick('top', 0.5, 0.05)).toBe('edge-top-front');
    expect(namedViewFromCubePick('top', 0.95, 0.5)).toBe('edge-top-right');
    expect(namedViewFromCubePick('top', 0.95, 0.95)).toBe('iso-ne');
    expect(namedViewFromCubePick('top', 0.05, 0.95)).toBe('iso-nw');
    expect(namedViewFromCubePick('top', 0.95, 0.05)).toBe('iso-se');
    expect(namedViewFromCubePick('front', 0.95, 0.95)).toBe('iso-se');
    expect(cubePickFromUv('top', 0.5, 0.5, false)).toEqual({ kind: 'lock', face: 'top' });
    expect(cubePickFromUv('top', 0.5, 0.5, true)).toEqual({ kind: 'lock', face: 'bottom' });
    expect(cubePickFromUv('top', 0.5, 0.05, false)).toEqual({
      kind: 'snap',
      view: 'edge-top-front',
    });
    expect(cubePickFromUv('top', 0.95, 0.05, true)).toEqual({ kind: 'snap', view: 'iso-se' });

    const iso = cameraForNamedView('iso-ne');
    expect(classifyNamedView(iso)).toBe('iso-ne');
    expect(isSketchNormalView(iso, SKETCH_PLANE_NORMALS.xy)).toBe(false);
    expect(viewModeFromCamera(iso, SKETCH_PLANE_NORMALS.xy)).toBe('3d-view');
    expect(formatViewLabel(iso)).toBe('Iso · Ortho');

    const defaultIso = defaultIsoCamera(cam);
    expect(classifyNamedView(defaultIso)).toBe('iso-se');
    expect(defaultIso.position.x).toBeGreaterThan(0);
    expect(defaultIso.position.y).toBeLessThan(0);
    expect(defaultIso.position.z).toBeGreaterThan(0);
    expect(isSketchNormalView(defaultIso, SKETCH_PLANE_NORMALS.xy)).toBe(false);
    expect(viewModeFromCamera(defaultIso, SKETCH_PLANE_NORMALS.xy)).toBe('3d-view');
    expect(formatViewLabel(defaultIso)).toBe('Iso · Ortho');

    const front = cameraForNamedView('front');
    expect(classifyNamedView(front)).toBe('front');
    expect(isSketchNormalView(front, SKETCH_PLANE_NORMALS.xy)).toBe(false);

    const back = lookAtSketchPlane(iso, 'xy');
    expect(isSketchNormalView(back, SKETCH_PLANE_NORMALS.xy)).toBe(true);
    expect(isExactXyTopOrtho(back)).toBe(true);
    expect(classifyNamedView(back)).toBe('top');
    expect(back.projection).toBe('orthographic');
    expect(viewModeFromCamera(back, SKETCH_PLANE_NORMALS.xy)).toBe('sketch');

    const bottomCam = cameraForNamedView('bottom');
    expect(isExactXyTopOrtho(bottomCam)).toBe(false);

    const once = rollCamera(cam, 1);
    expect(isExactXyTopOrtho(once)).toBe(false);
    expect(once.up.x).not.toBeCloseTo(cam.up.x, 5);
    const backRoll = rollCamera(once, -1);
    expect(backRoll.up.x).toBeCloseTo(cam.up.x, 3);
    expect(backRoll.up.y).toBeCloseTo(cam.up.y, 3);
    const full = rollCamera(rollCamera(rollCamera(once, 1), 1), 1);
    expect(full.up.x).toBeCloseTo(cam.up.x, 3);
    expect(full.up.y).toBeCloseTo(cam.up.y, 3);

    expect(setProjection(cam, 'orthographic')).toBe(cam);
    expect(setProjection(cam, 'perspective').projection).toBe('perspective');

    const topPersp = toggleProjection(cam);
    expect(topPersp.projection).toBe('perspective');
    expect(isSketchNormalView(topPersp, SKETCH_PLANE_NORMALS.xy)).toBe(false);
    expect(viewModeFromCamera(topPersp, SKETCH_PLANE_NORMALS.xy)).toBe('3d-view');
    expect(toggleProjection(topPersp).projection).toBe('orthographic');
    const persp = toggleProjection(iso);
    expect(persp.projection).toBe('perspective');
    expect(toggleProjection(persp).projection).toBe('orthographic');

    // Look at point, face, edge, body, multi-selection, sketch point, Outliner sketch, and origin.
    const doc0 = createDocument({
      idGenerator: (() => {
        let i = 0;
        return () => `id-${String(++i)}`;
      })(),
    });
    const xyId = findBasePlaneId(doc0, 'XY') ?? '';
    const d1 = createSketchCommand({ id: 'sk-1', planeId: xyId, name: 'Sketch 1' }).apply(
      doc0,
    ).nextDoc;
    const d2 = setActiveSketchCommand('sk-1').apply(d1).nextDoc;
    const d3 = addSketchEntityCommand('sk-1', {
      id: 'pt-1',
      kind: 'point',
      xMm: 20,
      yMm: 10,
      construction: false,
    }).apply(d2).nextDoc;
    const doc = addNodeCommand({
      id: 'body-1',
      kind: 'body',
      name: 'Body 1',
      parentId: doc0.activeComponentId,
      visible: true,
      locked: false,
      sourceFeatureId: 'feat-1',
    }).apply(d3).nextDoc;
    const solidTriGroups: LookAtSolid = {
      handleId: 'h-1',
      featureId: 'feat-1',
      mesh: {
        positionsMm: new Float32Array([0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0]),
        normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
        indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
        faceGroups: [{ start: 0, count: 2, faceId: 2 }],
        edgePositionsMm: new Float32Array([10, 0, 0, 10, 10, 0]),
        edgeGroups: [{ start: 0, count: 2, edgeId: 0 }],
      },
    };
    const solidIdxOffsetGroups: LookAtSolid = {
      handleId: 'h-2',
      featureId: 'feat-2',
      mesh: {
        positionsMm: new Float32Array([0, 0, 0, 20, 0, 0, 20, 20, 0, 0, 20, 0]),
        normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
        indices: new Uint32Array([0, 1, 2, 0, 2, 3, 0, 1, 2]),
        faceGroups: [{ start: 0, count: 6, faceId: 4 }],
      },
    };
    expect(
      resolveLookAtTarget({
        doc,
        solids: [],
        selectedSolids: [],
        selectedPointId: null,
        outlinerSelectedNodeId: null,
      }),
    ).toEqual({ kind: 'point', center: { x: 0, y: 0, z: 0 }, label: 'origin' });
    const faceHit = resolveLookAtTarget({
      doc,
      solids: [solidTriGroups],
      selectedSolids: [{ kind: 'face', handleId: 'h-1', faceId: 2 }],
      selectedPointId: null,
      outlinerSelectedNodeId: null,
    });
    expect(faceHit).toEqual({
      kind: 'face',
      center: { x: 5, y: 5, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      label: 'Face 3',
    });
    const idxOffsetFace = resolveLookAtTarget({
      doc,
      solids: [solidIdxOffsetGroups],
      selectedSolids: [{ kind: 'face', handleId: 'h-2', faceId: 4 }],
      selectedPointId: null,
      outlinerSelectedNodeId: null,
    });
    expect(idxOffsetFace).toEqual({
      kind: 'face',
      center: { x: 10, y: 10, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      label: 'Face 5',
    });
    expect(
      resolveLookAtTarget({
        doc,
        solids: [solidTriGroups],
        selectedSolids: [{ kind: 'edge', handleId: 'h-1', edgeId: 0 }],
        selectedPointId: null,
        outlinerSelectedNodeId: null,
      }),
    ).toEqual({ kind: 'point', center: { x: 10, y: 5, z: 0 }, label: 'Edge 1' });
    expect(
      resolveLookAtTarget({
        doc,
        solids: [solidTriGroups],
        selectedSolids: [{ kind: 'body', handleId: 'h-1' }],
        selectedPointId: null,
        outlinerSelectedNodeId: null,
      }),
    ).toEqual({ kind: 'point', center: { x: 5, y: 5, z: 0 }, label: 'Body 1' });
    expect(
      resolveLookAtTarget({
        doc,
        solids: [solidTriGroups],
        selectedSolids: [
          { kind: 'face', handleId: 'h-1', faceId: 2 },
          { kind: 'edge', handleId: 'h-1', edgeId: 0 },
        ],
        selectedPointId: null,
        outlinerSelectedNodeId: null,
      }).label,
    ).toBe('selection');
    expect(
      resolveLookAtTarget({
        doc,
        solids: [],
        selectedSolids: [],
        selectedPointId: 'pt-1',
        outlinerSelectedNodeId: null,
      }),
    ).toEqual({ kind: 'point', center: { x: 20, y: 10, z: 0 }, label: 'Point' });
    expect(
      resolveLookAtTarget({
        doc,
        solids: [],
        selectedSolids: [],
        selectedPointId: null,
        outlinerSelectedNodeId: 'sk-1',
      }),
    ).toEqual({ kind: 'point', center: { x: 20, y: 10, z: 0 }, label: 'Sketch 1' });
    const shifted = lookAtPoint(iso, { x: 20, y: 10, z: 0 });
    expect(shifted.target).toEqual({ x: 20, y: 10, z: 0 });
    expect(shifted.up).toEqual(iso.up);
    const faced = lookAtFace(iso, { x: 5, y: 5, z: 0 }, { x: 0, y: -1, z: 0 });
    expect(faced.target).toEqual({ x: 5, y: 5, z: 0 });
    expect(faced.position.y).toBeLessThan(0);

    // View-lock state machine
    expect(
      (['front', 'back', 'left', 'right', 'top', 'bottom'] as const).map((f) =>
        formatLockedFaceName(f),
      ),
    ).toEqual(['Front', 'Back', 'Left', 'Right', 'Top', 'Bottom']);

    const lockFromPersp = applyFaceTapLock(persp, null, 'front');
    expect(lockFromPersp.lockedFace).toBe('front');
    expect(lockFromPersp.animated).toBe(true);
    expect(lockFromPersp.camera.projection).toBe('orthographic');
    expect(classifyNamedView(lockFromPersp.camera)).toBe('front');

    const relockRight = applyFaceTapLock(lockFromPersp.camera, lockFromPersp.lockedFace, 'right');
    expect(relockRight.lockedFace).toBe('right');
    expect(relockRight.animated).toBe(true);
    expect(relockRight.camera.projection).toBe('orthographic');
    expect(classifyNamedView(relockRight.camera)).toBe('right');

    const unlockSame = applyFaceTapLock(relockRight.camera, relockRight.lockedFace, 'right');
    expect(unlockSame.lockedFace).toBeNull();
    expect(unlockSame.animated).toBe(false);
    expect(unlockSame.camera).toBe(relockRight.camera);

    const keepOrtho = applyProjectionChangeLock(relockRight.camera, 'right', 'orthographic');
    expect(keepOrtho.lockedFace).toBe('right');
    expect(keepOrtho.camera.projection).toBe('orthographic');

    const perspUnlock = applyProjectionChangeLock(relockRight.camera, 'right', 'perspective');
    expect(perspUnlock.lockedFace).toBeNull();
    expect(perspUnlock.camera.projection).toBe('perspective');

    const toggledUnlock = applyToggleProjectionLock(relockRight.camera, 'right');
    expect(toggledUnlock.lockedFace).toBeNull();
    expect(toggledUnlock.camera.projection).toBe('perspective');

    const desk = { width: 1280, height: 720 };
    const framed = applyToggleProjectionLock(relockRight.camera, 'right', desk);
    expect(framed.lockedFace).toBeNull();
    expect(framed.camera.position).toEqual(relockRight.camera.position);
    expect(framed.camera.target).toEqual(relockRight.camera.target);
    expect(framed.camera.up).toEqual(relockRight.camera.up);
    const restored = applyToggleProjectionLock(framed.camera, null, desk);
    expect(restored.camera.projection).toBe('orthographic');
    expect(restored.camera.zoom).toBeCloseTo(relockRight.camera.zoom, 3);
    const faceFromPersp = applyFaceTapLock(framed.camera, null, 'front', desk);
    expect(faceFromPersp.camera.projection).toBe('orthographic');
    expect(faceFromPersp.lockedFace).toBe('front');
  });

  it('averages individual bounding-box centers for multi-object and Outliner Look at', () => {
    const doc = createDocument();
    const wideBox: LookAtSolid = {
      handleId: 'h-wide',
      featureId: 'f-wide',
      mesh: {
        // x in [0, 10], y in [0, 10], z in [0, 10] -> center (5, 5, 5)
        positionsMm: new Float32Array([0, 0, 0, 10, 10, 10]),
        normals: new Float32Array([0, 0, 1, 0, 0, 1]),
        indices: new Uint32Array([0, 1, 0]),
      },
    };
    const smallBox: LookAtSolid = {
      handleId: 'h-small',
      featureId: 'f-small',
      mesh: {
        // x in [90, 92], y in [0, 2], z in [0, 2] -> center (91, 1, 1)
        // Union bbox is x in [0, 92] -> union center x = 46; average of centers = (5 + 91)/2 = 48
        positionsMm: new Float32Array([90, 0, 0, 92, 2, 2]),
        normals: new Float32Array([0, 0, 1, 0, 0, 1]),
        indices: new Uint32Array([0, 1, 0]),
      },
    };

    const single = resolveMultiOutlinerLookAtTarget({
      doc,
      solids: [wideBox, smallBox],
      targetSolids: [wideBox],
      nodeIds: [],
    });
    expect(single?.center).toEqual({ x: 5, y: 5, z: 5 });

    const multi = resolveMultiOutlinerLookAtTarget({
      doc,
      solids: [wideBox, smallBox],
      targetSolids: [wideBox, smallBox],
      nodeIds: [],
      fallbackLabel: 'Group 1',
    });
    expect(multi).toEqual({
      kind: 'point',
      center: { x: 48, y: 3, z: 3 },
      label: 'Group 1',
    });
    expect(multi?.center.x).not.toBe(46);

    const viaSolids = resolveLookAtTarget({
      doc,
      solids: [wideBox, smallBox],
      selectedSolids: [
        { kind: 'body', handleId: 'h-wide' },
        { kind: 'body', handleId: 'h-small' },
      ],
      selectedPointId: null,
      outlinerSelectedNodeId: null,
    });
    expect(viaSolids.center).toEqual({ x: 48, y: 3, z: 3 });
  });
});
