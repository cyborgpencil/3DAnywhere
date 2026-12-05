import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import type { CameraState } from '@3da/core';
import { createMatchedThreeCamera, syncThreeCamera } from '../camera/syncThreeCamera';
import { pickGhostLines } from './ghostLinePick';
import type { WorldLineSeg, WorldPolyline } from './WorldViewCanvas';

const viewport = { width: 800, height: 600 };
const camera: CameraState = {
  position: { x: 0, y: 0, z: 200 },
  target: { x: 0, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 },
  projection: 'orthographic',
  zoom: 1,
};

function px(x: number, y: number, z = 0) {
  const cam = createMatchedThreeCamera(camera);
  syncThreeCamera(cam, camera, viewport);
  cam.updateMatrixWorld(true);
  const v = new Vector3(x, y, z).project(cam);
  return { x: ((v.x + 1) / 2) * viewport.width, y: ((-v.y + 1) / 2) * viewport.height };
}

const line = (sketchId: string, y: number, ghost = true): WorldLineSeg => ({
  start: { x: -20, y, z: 0 },
  end: { x: 20, y, z: 0 },
  ghost,
  sketchId,
});

describe('pickGhostLines', () => {
  it('hits a ghost line within tolerance and misses beyond it', () => {
    const lines = [line('a', 0)];
    const at = px(0, 0);
    const hit = pickGhostLines({ camera, viewport, pointerPx: at, lines, polylines: [] });
    expect(hit.map((h) => h.sketchId)).toEqual(['a']);
    const far = { x: at.x, y: at.y + 40 };
    expect(pickGhostLines({ camera, viewport, pointerPx: far, lines, polylines: [] })).toEqual([]);
  });

  it('ignores non-ghost lines and lines without a sketch id', () => {
    const lines: WorldLineSeg[] = [line('a', 0, false), { ...line('b', 0), sketchId: undefined }];
    expect(pickGhostLines({ camera, viewport, pointerPx: px(0, 0), lines, polylines: [] })).toEqual(
      [],
    );
  });

  it('lists one entry per sketch, nearest first', () => {
    const lines = [line('far', 0), line('far', 0.1), line('near', 0)];
    const p = px(0, 0);
    const shifted = { x: p.x, y: p.y + 3 };
    const near: WorldLineSeg = { ...line('near', 0), start: { x: -20, y: -0.5, z: 0 } };
    const out = pickGhostLines({
      camera,
      viewport,
      pointerPx: shifted,
      lines: [...lines.slice(0, 2), near],
      polylines: [],
    });
    expect(out.map((h) => h.sketchId).sort()).toEqual(['far', 'near']);
    expect(out[0]?.distancePx).toBeLessThanOrEqual(out[1]?.distancePx ?? 0);
  });

  it('hits the closing edge of a closed ghost polyline, not its interior', () => {
    const poly: WorldPolyline = {
      points: [
        { x: -20, y: -20, z: 0 },
        { x: 20, y: -20, z: 0 },
        { x: 20, y: 20, z: 0 },
        { x: -20, y: 20, z: 0 },
      ],
      closed: true,
      ghost: true,
      sketchId: 'sq',
    };
    const hitEdge = pickGhostLines({
      camera,
      viewport,
      pointerPx: px(-20, 0),
      lines: [],
      polylines: [poly],
    });
    expect(hitEdge.map((h) => h.sketchId)).toEqual(['sq']);
    const inside = pickGhostLines({
      camera,
      viewport,
      pointerPx: px(0, 0),
      lines: [],
      polylines: [poly],
    });
    expect(inside).toEqual([]);
  });
});
