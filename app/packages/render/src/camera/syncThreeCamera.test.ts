import type { CameraState } from '@3da/core';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { WORLD_VIEW_FOV_DEG } from './constants';
import { createMatchedThreeCamera, syncThreeCamera } from './syncThreeCamera';

const VIEWPORT = { width: 1280, height: 720 };

describe('syncThreeCamera', () => {
  it('uses symmetric near/far bounds in orthographic mode so solids behind camera.position never clip', () => {
    // Camera target panned close to origin while camera sits at +Z looking down -Z;
    // a vertex at Z = 400 (behind camera.position.z = 200 along lookRay) must remain inside [-1, 1] NDC.
    const camState: CameraState = {
      position: { x: 0, y: 0, z: 200 },
      target: { x: 0, y: 0, z: 0 },
      up: { x: 0, y: 1, z: 0 },
      projection: 'orthographic',
      zoom: 1,
    };
    const threeCam = createMatchedThreeCamera(camState);
    syncThreeCamera(threeCam, camState, VIEWPORT);

    expect(threeCam.far).toBeGreaterThanOrEqual(50_000);
    expect(threeCam.near).toBe(-threeCam.far);
    expect(threeCam.near).toBeLessThan(0);

    threeCam.updateMatrixWorld();
    const behindCamVertex = new Vector3(10, 5, 400).project(threeCam);
    expect(Number.isFinite(behindCamVertex.z)).toBe(true);
    expect(behindCamVertex.z).toBeGreaterThanOrEqual(-1);
    expect(behindCamVertex.z).toBeLessThanOrEqual(1);

    const aheadOfCamVertex = new Vector3(10, 5, -50).project(threeCam);
    expect(aheadOfCamVertex.z).toBeGreaterThanOrEqual(-1);
    expect(aheadOfCamVertex.z).toBeLessThanOrEqual(1);
  });

  it('keeps positive near clipping and configured FOV in perspective mode', () => {
    const camState: CameraState = {
      position: { x: 120, y: -120, z: 120 },
      target: { x: 0, y: 0, z: 0 },
      up: { x: 0, y: 0, z: 1 },
      projection: 'perspective',
      zoom: 1.5,
    };
    const threeCam = createMatchedThreeCamera(camState);
    syncThreeCamera(threeCam, camState, VIEWPORT);

    expect(threeCam.near).toBeGreaterThan(0);
    expect(threeCam.far).toBeGreaterThanOrEqual(50_000);
    if ('fov' in threeCam) {
      expect(threeCam.fov).toBe(WORLD_VIEW_FOV_DEG);
    }
  });
});
