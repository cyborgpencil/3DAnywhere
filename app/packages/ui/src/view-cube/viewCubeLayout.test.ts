import { applyViewGestureToCamera, type CameraState } from '@3da/core';
import { describe, expect, it } from 'vitest';
import { computeShellScale, TOP_CLEAR_Y } from '../shell/layout';
import {
  CUBE_SVG_CENTER,
  CUBE_SVG_SCALE,
  CUBE_SVG_SIZE,
  cameraRotationBasis,
  cameraRotationKey,
  faceUvAt,
  projectCubeFaces,
} from './cubeProjection';
import {
  CARD_SIZE,
  CUBE_DRAG_THRESHOLD_PX,
  CUBE_ORIGIN_IN_CARD,
  CUBE_SCENE_PX,
  VIEW_CUBE_CORNER,
  VIEW_CUBE_FAN_SLOTS,
  VIEW_CUBE_PROJECTION_SLOT,
  clampCardPosition,
  exceedsCubeDragThreshold,
  getViewCubeLayout,
} from './viewCubeLayout';

const INNER = { width: 752, height: 835 };
const COVER = { width: 360, height: 787 };
const DESKTOP = { width: 1280, height: 720 };
const DESKTOP_TARGET = { width: 2560, height: 1600 };

function inside(pos: { x: number; y: number }, vp: { width: number; height: number }): boolean {
  return (
    pos.x >= 0 &&
    pos.y >= 0 &&
    pos.x + CARD_SIZE.width <= vp.width &&
    pos.y + CARD_SIZE.height <= vp.height
  );
}

describe('view cube layout, drag threshold, fan slots, and clamping', () => {
  it('enforces 4 px drag threshold, default corner/fan placement, and viewport clamping', () => {
    expect(CUBE_DRAG_THRESHOLD_PX).toBe(4);
    expect(exceedsCubeDragThreshold({ x: 0, y: 0 }, { x: 3, y: 0 })).toBe(false);
    expect(exceedsCubeDragThreshold({ x: 0, y: 0 }, { x: 2, y: 2 })).toBe(false);
    expect(exceedsCubeDragThreshold({ x: 0, y: 0 }, { x: 4, y: 0 })).toBe(true);
    expect(exceedsCubeDragThreshold({ x: 10, y: 10 }, { x: 13, y: 13 })).toBe(true);

    for (const vp of [INNER, COVER, DESKTOP, DESKTOP_TARGET]) {
      const { cubeX, cubeY } = getViewCubeLayout(vp);
      expect(cubeY).toBeGreaterThanOrEqual(TOP_CLEAR_Y);
      expect(inside({ x: cubeX, y: cubeY }, vp)).toBe(true);
    }
    const inner = getViewCubeLayout(INNER);
    expect(inner.cubeX).toBeGreaterThan(376);
    expect(inner.cubeX + CARD_SIZE.width).toBeLessThanOrEqual(752 - 10 - 68 - 16);
    expect(inner.cubeY).toBeGreaterThanOrEqual(552);
    expect(CUBE_SCENE_PX).toBe(128);
    expect(CUBE_SVG_SIZE).toBe(128);
    expect(CUBE_SVG_CENTER).toBe(64);
    expect(CUBE_SVG_SCALE).toBe(36);

    for (const vp of [{ width: 1024, height: 640 }, DESKTOP, DESKTOP_TARGET]) {
      const s = computeShellScale(vp);
      const laid = getViewCubeLayout(vp);
      const rightRailLeft = vp.width - (8 + 74) * s;
      expect(laid.cubeX + CARD_SIZE.width).toBeLessThanOrEqual(rightRailLeft - 38 * s);
      expect(laid.cubeY).toBeGreaterThanOrEqual(vp.height - 326 * s);
    }

    expect(VIEW_CUBE_CORNER).toBe('bottom-right');
    expect(inner.cubeY).toBeGreaterThan(INNER.height / 2);
    expect(inner.cubeY + CARD_SIZE.height).toBeLessThanOrEqual(INNER.height - 56);
    for (const corner of ['bottom-right', 'top-right', 'bottom-left', 'top-left'] as const) {
      const laid = getViewCubeLayout(DESKTOP, corner);
      expect(inside({ x: laid.cubeX, y: laid.cubeY }, DESKTOP)).toBe(true);
    }
    expect(getViewCubeLayout(DESKTOP, 'top-left').cubeX).toBeLessThan(
      getViewCubeLayout(DESKTOP, 'top-right').cubeX,
    );

    expect(VIEW_CUBE_FAN_SLOTS.map((s) => s.id)).toEqual([
      'look-at',
      'fit',
      'roll-left',
      'roll-right',
    ]);
    expect(VIEW_CUBE_PROJECTION_SLOT.x).toBeGreaterThanOrEqual(0);
    expect(VIEW_CUBE_PROJECTION_SLOT.y).toBeGreaterThanOrEqual(0);
    expect(VIEW_CUBE_PROJECTION_SLOT.x + VIEW_CUBE_PROJECTION_SLOT.width).toBeLessThanOrEqual(
      CARD_SIZE.width,
    );
    expect(VIEW_CUBE_PROJECTION_SLOT.y + VIEW_CUBE_PROJECTION_SLOT.height).toBeLessThanOrEqual(
      CARD_SIZE.height,
    );
    expect(VIEW_CUBE_PROJECTION_SLOT.height).toBeGreaterThanOrEqual(24);
    for (const slot of VIEW_CUBE_FAN_SLOTS) {
      expect(slot.x).toBeGreaterThanOrEqual(0);
      expect(slot.y).toBeGreaterThanOrEqual(0);
      expect(slot.x + slot.sizePx).toBeLessThanOrEqual(CARD_SIZE.width);
      expect(slot.y + slot.sizePx).toBeLessThanOrEqual(CARD_SIZE.height);
      const overlapsProj =
        slot.x < VIEW_CUBE_PROJECTION_SLOT.x + VIEW_CUBE_PROJECTION_SLOT.width &&
        slot.x + slot.sizePx > VIEW_CUBE_PROJECTION_SLOT.x &&
        slot.y < VIEW_CUBE_PROJECTION_SLOT.y + VIEW_CUBE_PROJECTION_SLOT.height &&
        slot.y + slot.sizePx > VIEW_CUBE_PROJECTION_SLOT.y;
      expect(overlapsProj).toBe(false);
    }
    const cubeCoreLeft = CUBE_ORIGIN_IN_CARD.x + 8;
    const cubeCoreTop = CUBE_ORIGIN_IN_CARD.y + 8;
    const cubeCoreRight = CUBE_ORIGIN_IN_CARD.x + CUBE_SCENE_PX - 8;
    const cubeCoreBottom = CUBE_ORIGIN_IN_CARD.y + CUBE_SCENE_PX - 8;
    expect(
      VIEW_CUBE_PROJECTION_SLOT.x < cubeCoreRight &&
        VIEW_CUBE_PROJECTION_SLOT.x + VIEW_CUBE_PROJECTION_SLOT.width > cubeCoreLeft &&
        VIEW_CUBE_PROJECTION_SLOT.y < cubeCoreBottom &&
        VIEW_CUBE_PROJECTION_SLOT.y + VIEW_CUBE_PROJECTION_SLOT.height > cubeCoreTop,
    ).toBe(false);
    for (let i = 0; i < VIEW_CUBE_FAN_SLOTS.length; i += 1) {
      const a = VIEW_CUBE_FAN_SLOTS[i];
      if (!a) throw new Error('missing slot');
      const acx = a.x + a.sizePx / 2;
      const acy = a.y + a.sizePx / 2;
      for (let j = i + 1; j < VIEW_CUBE_FAN_SLOTS.length; j += 1) {
        const b = VIEW_CUBE_FAN_SLOTS[j];
        if (!b) throw new Error('missing slot');
        const bcx = b.x + b.sizePx / 2;
        const bcy = b.y + b.sizePx / 2;
        expect(Math.hypot(acx - bcx, acy - bcy)).toBeGreaterThanOrEqual((a.sizePx + b.sizePx) / 2);
      }
      const closestX = Math.max(cubeCoreLeft, Math.min(acx, cubeCoreRight));
      const closestY = Math.max(cubeCoreTop, Math.min(acy, cubeCoreBottom));
      expect(Math.hypot(acx - closestX, acy - closestY)).toBeGreaterThanOrEqual(a.sizePx / 2 - 4);
    }

    for (const vp of [INNER, COVER, DESKTOP, { width: 1024, height: 640 }, DESKTOP_TARGET]) {
      expect(inside(clampCardPosition({ x: 5000, y: 5000 }, vp), vp)).toBe(true);
      expect(inside(clampCardPosition({ x: -300, y: -300 }, vp), vp)).toBe(true);
      expect(clampCardPosition({ x: -300, y: -300 }, vp).y).toBeGreaterThanOrEqual(TOP_CLEAR_Y);
      expect(inside(clampCardPosition({ x: Number.NaN, y: Number.NaN }, vp), vp)).toBe(true);
    }
    for (const vp of [INNER, COVER, DESKTOP]) {
      expect(clampCardPosition({ x: 0, y: 300 }, vp).x).toBeGreaterThanOrEqual(10 + 68);
    }
    const tiny = { width: CARD_SIZE.width, height: 600 };
    expect(clampCardPosition({ x: 50, y: 300 }, tiny).x).toBe(0);
    expect(clampCardPosition({ x: 200, y: 300 }, INNER)).toEqual({ x: 200, y: 300 });

    // Camera-synced SVG cube projection & quaternion cache key
    const camCases: readonly {
      readonly cam: CameraState;
      readonly expectedIds: readonly string[];
      readonly expectedLabels: readonly string[];
    }[] = [
      {
        cam: {
          position: { x: 0, y: 0, z: 200 },
          target: { x: 0, y: 0, z: 0 },
          up: { x: 0, y: 1, z: 0 },
          projection: 'orthographic',
          zoom: 1,
        },
        expectedIds: ['top'],
        expectedLabels: ['TOP'],
      },
      {
        cam: {
          position: { x: 0, y: -200, z: 0 },
          target: { x: 0, y: 0, z: 0 },
          up: { x: 0, y: 0, z: 1 },
          projection: 'orthographic',
          zoom: 1,
        },
        expectedIds: ['front'],
        expectedLabels: ['FRONT'],
      },
      {
        cam: {
          position: { x: 0, y: 200, z: 0 },
          target: { x: 0, y: 0, z: 0 },
          up: { x: 0, y: 0, z: 1 },
          projection: 'orthographic',
          zoom: 1,
        },
        expectedIds: ['back'],
        expectedLabels: ['BACK'],
      },
      {
        cam: {
          position: { x: 200, y: 0, z: 0 },
          target: { x: 0, y: 0, z: 0 },
          up: { x: 0, y: 0, z: 1 },
          projection: 'orthographic',
          zoom: 1,
        },
        expectedIds: ['right'],
        expectedLabels: ['RIGHT'],
      },
      {
        cam: {
          position: { x: -200, y: 0, z: 0 },
          target: { x: 0, y: 0, z: 0 },
          up: { x: 0, y: 0, z: 1 },
          projection: 'orthographic',
          zoom: 1,
        },
        expectedIds: ['left'],
        expectedLabels: ['LEFT'],
      },
      {
        cam: {
          position: { x: 0, y: 0, z: -200 },
          target: { x: 0, y: 0, z: 0 },
          up: { x: 0, y: -1, z: 0 },
          projection: 'orthographic',
          zoom: 1,
        },
        expectedIds: ['bottom'],
        expectedLabels: ['BOTTOM'],
      },
    ];
    for (const c of camCases) {
      const faces = projectCubeFaces(c.cam);
      expect(faces.map((f) => f.id)).toEqual(c.expectedIds);
      expect(faces.map((f) => f.label)).toEqual(c.expectedLabels);
    }

    const isoSe: CameraState = {
      position: { x: 140, y: -150, z: 100 },
      target: { x: 0, y: 0, z: 0 },
      up: { x: 0, y: 0, z: 1 },
      projection: 'orthographic',
      zoom: 1,
    };
    const seFaces = projectCubeFaces(isoSe);
    expect(seFaces.map((f) => f.id).sort()).toEqual(['front', 'right', 'top']);
    expect(seFaces[0]?.depth).toBeLessThanOrEqual(seFaces[1]?.depth ?? 0);
    expect(seFaces[1]?.depth).toBeLessThanOrEqual(seFaces[2]?.depth ?? 0);
    for (const face of seFaces) {
      expect(face.labelFontSize).toBe(13);
      for (const edge of face.edges) {
        expect(edge.x1).toBeGreaterThanOrEqual(0);
        expect(edge.x1).toBeLessThanOrEqual(CUBE_SVG_SIZE);
        expect(edge.y1).toBeGreaterThanOrEqual(0);
        expect(edge.y1).toBeLessThanOrEqual(CUBE_SVG_SIZE);
      }
    }
    const frontFace = seFaces.find((f) => f.id === 'front');
    expect(frontFace?.edges.map((e) => e.axis)).toEqual(['x', 'z', 'x', 'z']);

    const isoNe: CameraState = {
      position: { x: 140, y: 150, z: 100 },
      target: { x: 0, y: 0, z: 0 },
      up: { x: 0, y: 0, z: 1 },
      projection: 'orthographic',
      zoom: 1,
    };
    expect(
      projectCubeFaces(isoNe)
        .map((f) => f.id)
        .sort(),
    ).toEqual(['back', 'right', 'top']);

    const topCam = camCases[0]?.cam;
    if (!topCam) throw new Error('missing topCam');
    const pannedTop: CameraState = {
      ...topCam,
      position: { x: 50, y: -30, z: 200 },
      target: { x: 50, y: -30, z: 0 },
      zoom: 2.5,
    };
    const rolledTop: CameraState = { ...topCam, up: { x: 1, y: 0, z: 0 } };
    expect(cameraRotationKey(pannedTop)).toBe(cameraRotationKey(topCam));
    expect(cameraRotationKey(rolledTop)).not.toBe(cameraRotationKey(topCam));
    expect(cameraRotationKey(isoSe)).not.toBe(cameraRotationKey(isoNe));
    expect(projectCubeFaces(rolledTop).map((f) => f.id)).toEqual(['top']);
    expect(projectCubeFaces(rolledTop)[0]?.labelTransform).not.toBe(
      projectCubeFaces(topCam)[0]?.labelTransform,
    );
    expect(projectCubeFaces(topCam)[0]?.labelTransform.startsWith('matrix(1.0000 0.0000')).toBe(
      true,
    );

    const mods = { shift: false, ctrl: false, alt: false, meta: false };
    const orbit = {
      kind: 'orbit' as const,
      delta: { x: 80, y: -80 },
      position: { x: 0, y: 0 },
      modifiers: mods,
      timestampMs: 0,
    };
    const orbited = applyViewGestureToCamera(isoSe, orbit);
    const lookLen = Math.hypot(
      orbited.position.x - orbited.target.x,
      orbited.position.y - orbited.target.y,
      orbited.position.z - orbited.target.z,
    );
    const basis = cameraRotationBasis(orbited);
    expect(basis.fromTarget.x).toBeCloseTo((orbited.position.x - orbited.target.x) / lookLen, 5);
    expect(basis.fromTarget.y).toBeCloseTo((orbited.position.y - orbited.target.y) / lookLen, 5);
    expect(basis.fromTarget.z).toBeCloseTo((orbited.position.z - orbited.target.z) / lookLen, 5);
    expect(cameraRotationKey(orbited)).not.toBe(cameraRotationKey(isoSe));
    const zoomed = applyViewGestureToCamera(orbited, {
      kind: 'zoom',
      scaleFactor: 1.2,
      center: { x: 0, y: 0 },
      modifiers: mods,
      timestampMs: 0,
    });
    expect(cameraRotationKey(zoomed)).toBe(cameraRotationKey(orbited));
    expect(cameraRotationKey({ ...orbited, projection: 'perspective' })).toBe(
      cameraRotationKey(orbited),
    );
    const orbitedFaces = projectCubeFaces(orbited);
    expect(orbitedFaces[orbitedFaces.length - 1]?.depth).toBeGreaterThan(0.02);

    const topFace = projectCubeFaces(topCam)[0];
    if (!topFace) throw new Error('missing top face');
    const [qa, qb, qc, qd] = topFace.quad;
    const centre = {
      x: (qa.x + qb.x + qc.x + qd.x) / 4,
      y: (qa.y + qb.y + qc.y + qd.y) / 4,
    };
    expect(faceUvAt(topFace.quad, centre).u).toBeCloseTo(0.5, 2);
    expect(faceUvAt(topFace.quad, centre).v).toBeCloseTo(0.5, 2);
    const edgePt = {
      x: qa.x + 0.95 * (qb.x - qa.x) + 0.5 * (qd.x - qa.x),
      y: qa.y + 0.95 * (qb.y - qa.y) + 0.5 * (qd.y - qa.y),
    };
    expect(faceUvAt(topFace.quad, edgePt).u).toBeCloseTo(0.95, 2);
    expect(faceUvAt(topFace.quad, edgePt).v).toBeCloseTo(0.5, 2);
  });
});
