import {
  addNodeCommand,
  addSketchEntityCommand,
  createDefaultCamera,
  createDocument,
  createSketchCommand,
  findBasePlaneId,
  setNodeVisibilityCommand,
} from '@3da/core';
import { describe, expect, it } from 'vitest';
import { computeZoomAtCursor, screenToSketch, sketchToScreen } from '@3da/ui';
import { fitCameraToBounds, fitCameraToScene } from './fit';
import type { LookAtSolid } from './lookAt';
import { cameraDistance, cameraForNamedView, cameraLookDir } from './views';
import {
  PERSPECTIVE_VERTICAL_FOV_DEG,
  cameraBasis,
  fitCameraToSketchPoints,
  cameraWithProjection,
  lookAtPlaneFrame,
  panCameraInViewPlane,
  visibleHalfHeightMm,
  planeFrameFromNode,
  projectPlaneToScreen,
  projectScreenToPlane,
  sketchToWorld,
  worldToSketch,
  XY_PLANE_FRAME,
  zoomCameraAtCursor,
} from './project';

const VIEW = { width: 752, height: 835 };

describe('plane projection', () => {
  it('matches 2D on Top/XY, round-trips XY/XZ/YZ in 3D, looks at XZ, and matches pan signs', () => {
    const cam = createDefaultCamera();
    const pts = [
      { x: 376, y: 417 },
      { x: 376 + 80, y: 417 },
      { x: 376, y: 417 - 100 },
      { x: 20, y: 800 },
    ];
    for (const pt of pts) {
      const expected = screenToSketch(pt, cam, VIEW);
      const got = projectScreenToPlane(pt, cam, VIEW, XY_PLANE_FRAME);
      expect(got).not.toBeNull();
      expect(got?.x).toBeCloseTo(expected.x, 2);
      expect(got?.y).toBeCloseTo(expected.y, 2);
    }
    const mm = { x: 25, y: 40 };
    const screen = projectPlaneToScreen(mm, cam, VIEW, XY_PLANE_FRAME);
    const expectedScreen = sketchToScreen(mm, cam, VIEW);
    expect(screen.x).toBeCloseTo(expectedScreen.x, 2);
    expect(screen.y).toBeCloseTo(expectedScreen.y, 2);

    const xz = planeFrameFromNode({
      originMm: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 1, z: 0 },
      xAxis: { x: 1, y: 0, z: 0 },
    });
    const yz = planeFrameFromNode({
      originMm: { x: 0, y: 0, z: 0 },
      normal: { x: 1, y: 0, z: 0 },
      xAxis: { x: 0, y: 1, z: 0 },
    });
    const samples = [
      { x: 0, y: 0 },
      { x: 30, y: -12 },
      { x: -8, y: 22.5 },
    ];
    for (const frame of [XY_PLANE_FRAME, xz, yz]) {
      for (const pt of samples) {
        const world = sketchToWorld(pt, frame);
        expect(worldToSketch(world, frame).x).toBeCloseTo(pt.x, 2);
        expect(worldToSketch(world, frame).y).toBeCloseTo(pt.y, 2);
        const iso = cameraForNamedView('iso-se');
        const projScreen = projectPlaneToScreen(pt, iso, VIEW, frame);
        const back = projectScreenToPlane(projScreen, iso, VIEW, frame);
        expect(back).not.toBeNull();
        expect(back?.x).toBeCloseTo(pt.x, 1);
        expect(back?.y).toBeCloseTo(pt.y, 1);
      }
    }

    const xzCam = lookAtPlaneFrame(createDefaultCamera(), xz);
    const mid = { x: Math.floor(VIEW.width / 2), y: Math.floor(VIEW.height / 2) };
    const right = projectScreenToPlane({ x: mid.x + 40, y: mid.y }, xzCam, VIEW, xz);
    const up = projectScreenToPlane({ x: mid.x, y: mid.y - 40 }, xzCam, VIEW, xz);
    expect(right?.x ?? 0).toBeGreaterThan(5);
    expect(Math.abs(right?.y ?? 99)).toBeLessThan(1);
    expect(up?.y ?? 0).toBeGreaterThan(5);
    expect(Math.abs(up?.x ?? 99)).toBeLessThan(1);

    const panned = panCameraInViewPlane(cam, { x: 40, y: -20 });
    expect(panned.target.x).toBeLessThan(cam.target.x);
    expect(panned.target.y).toBeLessThan(cam.target.y);

    // Fit frames solid AABBs (Ortho & Persp) + visible sketches, ignoring hidden sketches.
    const deskVp = { width: 1280, height: 720 };
    const boxBounds = { min: { x: 0, y: 0, z: 0 }, max: { x: 60, y: 40, z: 20 } };
    const isoSeOrtho = cameraForNamedView('iso-se');
    const fitOrtho = fitCameraToBounds(isoSeOrtho, boxBounds, deskVp);
    expect(fitOrtho.target).toEqual({ x: 30, y: 20, z: 10 });
    expect(cameraLookDir(fitOrtho).x).toBeCloseTo(cameraLookDir(isoSeOrtho).x, 3);
    expect(cameraLookDir(fitOrtho).y).toBeCloseTo(cameraLookDir(isoSeOrtho).y, 3);
    expect(cameraLookDir(fitOrtho).z).toBeCloseTo(cameraLookDir(isoSeOrtho).z, 3);
    expect(fitOrtho.zoom).toBeCloseTo(1.8328, 3);

    const isoSePersp = cameraForNamedView('iso-se', { x: 0, y: 0, z: 0 }, 200, 'perspective', 1);
    const fitPersp = fitCameraToBounds(isoSePersp, boxBounds, deskVp);
    expect(fitPersp.target).toEqual({ x: 30, y: 20, z: 10 });
    expect(cameraDistance(fitPersp)).toBeGreaterThan(35);
    const perspBasis = cameraBasis(fitPersp);
    const tanHalfV = Math.tan(((PERSPECTIVE_VERTICAL_FOV_DEG / 2) * Math.PI) / 180);
    const aspect = deskVp.width / deskVp.height;
    for (const cx of [0, 60]) {
      for (const cy of [0, 40]) {
        for (const cz of [0, 20]) {
          const rel = {
            x: cx - fitPersp.position.x,
            y: cy - fitPersp.position.y,
            z: cz - fitPersp.position.z,
          };
          const depth =
            rel.x * perspBasis.look.x + rel.y * perspBasis.look.y + rel.z * perspBasis.look.z;
          const halfH = (depth * tanHalfV) / fitPersp.zoom;
          const halfW = halfH * aspect;
          const pxFrac =
            Math.abs(
              rel.x * perspBasis.right.x + rel.y * perspBasis.right.y + rel.z * perspBasis.right.z,
            ) / halfW;
          const pyFrac =
            Math.abs(rel.x * perspBasis.up.x + rel.y * perspBasis.up.y + rel.z * perspBasis.up.z) /
            halfH;
          expect(pxFrac).toBeLessThanOrEqual(0.73);
          expect(pyFrac).toBeLessThanOrEqual(0.73);
        }
      }
    }

    const doc0 = createDocument({
      idGenerator: (() => {
        let i = 0;
        return () => `id-${String(++i)}`;
      })(),
    });
    const xyId = findBasePlaneId(doc0, 'XY') ?? '';
    const d1 = createSketchCommand({ id: 'sk-hid', planeId: xyId }).apply(doc0).nextDoc;
    const d1Hidden = setNodeVisibilityCommand('sk-hid', false).apply(d1).nextDoc;
    const docWithHiddenSketch = addSketchEntityCommand('sk-hid', {
      id: 'pt-far',
      kind: 'point',
      xMm: 500,
      yMm: 500,
      construction: false,
    }).apply(d1Hidden).nextDoc;
    const solid: LookAtSolid = {
      handleId: 'h-box',
      featureId: 'f-box',
      mesh: {
        positionsMm: new Float32Array([0, 0, 0, 60, 0, 0, 60, 40, 20, 0, 40, 20]),
        normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
        indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
      },
    };
    const docPart = addNodeCommand({
      id: 'body-box',
      kind: 'body',
      name: 'Body 1',
      parentId: doc0.activeComponentId,
      visible: true,
      locked: false,
      sourceFeatureId: 'f-box',
    }).apply(docWithHiddenSketch).nextDoc;
    const fitSolidScene = fitCameraToScene(isoSeOrtho, docPart, [solid], deskVp);
    expect(fitSolidScene.target).toEqual({ x: 30, y: 20, z: 10 });
    expect(fitSolidScene.zoom).toBeCloseTo(fitOrtho.zoom, 3);

    const fitEmptyScene = fitCameraToScene(isoSeOrtho, doc0, [], deskVp);
    const fitEmptyLegacy = fitCameraToSketchPoints(isoSeOrtho, XY_PLANE_FRAME, [], deskVp);
    expect(fitEmptyScene).toEqual(fitEmptyLegacy);

    const desk = { width: 1280, height: 720 };
    const ortho = createDefaultCamera();
    const halfOrtho = visibleHalfHeightMm(ortho, desk);
    const persp = cameraWithProjection(ortho, 'perspective', desk);
    expect(persp.projection).toBe('perspective');
    expect(persp.position).toEqual(ortho.position);
    expect(persp.target).toEqual(ortho.target);
    expect(persp.up).toEqual(ortho.up);
    expect(visibleHalfHeightMm(persp, desk)).toBeCloseTo(halfOrtho, 2);
    const roundTrip = cameraWithProjection(persp, 'orthographic', desk);
    expect(roundTrip.zoom).toBeCloseTo(ortho.zoom, 3);
    expect(roundTrip.position).toEqual(ortho.position);
    let toggled = { ...persp, zoom: 2.5 };
    for (let i = 0; i < 6; i += 1) {
      const next = i % 2 === 0 ? 'orthographic' : 'perspective';
      toggled = cameraWithProjection(toggled, next, desk);
    }
    expect(toggled.zoom).toBeCloseTo(2.5, 3);
    const zoomed = { ...persp, zoom: persp.zoom * 1.15 };
    expect(visibleHalfHeightMm(zoomed, desk)).toBeCloseTo(
      visibleHalfHeightMm(persp, desk) / 1.15,
      3,
    );
    const orthoZoomed = cameraWithProjection(zoomed, 'orthographic', desk);
    expect(visibleHalfHeightMm(orthoZoomed, desk)).toBeCloseTo(
      visibleHalfHeightMm(zoomed, desk),
      2,
    );
    const wide = { width: 1920, height: 720 };
    expect(visibleHalfHeightMm(cameraWithProjection(ortho, 'perspective', wide), wide)).toBeCloseTo(
      visibleHalfHeightMm(ortho, wide),
      2,
    );

    // zoomCameraAtCursor matches 2D cursor zoom on Top/Ortho and preserves a 2° tilt without snapping.
    const cursor = { x: 480, y: 260 };
    const expectedTopZoom = computeZoomAtCursor(ortho, 1.25, cursor, desk, 4);
    const gotTopZoom = zoomCameraAtCursor(ortho, 1.25, cursor, desk, 4);
    expect(gotTopZoom).toEqual(expectedTopZoom);

    const rad2 = (2 * Math.PI) / 180;
    const tilted2 = {
      ...ortho,
      position: { x: Math.sin(rad2) * 200, y: 0, z: Math.cos(rad2) * 200 },
    };
    const zoomedTilted = zoomCameraAtCursor(tilted2, 1.25, cursor, desk, 4);
    const pannedTilted = panCameraInViewPlane(zoomedTilted, { x: 45, y: -25 }, 4);
    expect(cameraLookDir(zoomedTilted).x).toBeCloseTo(cameraLookDir(tilted2).x, 4);
    expect(cameraLookDir(zoomedTilted).z).toBeCloseTo(cameraLookDir(tilted2).z, 4);
    expect(cameraLookDir(pannedTilted).x).toBeCloseTo(cameraLookDir(tilted2).x, 4);
    expect(cameraLookDir(pannedTilted).z).toBeCloseTo(cameraLookDir(tilted2).z, 4);
  });
});
