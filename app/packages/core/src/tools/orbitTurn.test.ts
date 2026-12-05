import { describe, expect, it } from 'vitest';
import type { CameraState, Vec3 } from '../document/types';
import { CANVAS_ORBIT_RAD_PER_PX, orbitCameraWithPointer } from './orbitTurn';

/** The view cube turns one radian per 36 px (its on-screen half size). */
const CUBE_RATE = 1 / 36;
function cubeGrabOrbit(
  camera: CameraState,
  delta: { readonly x: number; readonly y: number },
): CameraState {
  return orbitCameraWithPointer(camera, delta, CUBE_RATE);
}

function cam(position: Vec3, up: Vec3): CameraState {
  return { position, up, target: { x: 0, y: 0, z: 0 }, zoom: 1, projection: 'orthographic' };
}

const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / l, y: v.y / l, z: v.z / l };
};

/** Screen position (x right, y down) of a world point seen by the camera, like the SVG cube. */
function screen(camera: CameraState, p: Vec3): { x: number; y: number } {
  const back = unit({
    x: camera.position.x - camera.target.x,
    y: camera.position.y - camera.target.y,
    z: camera.position.z - camera.target.z,
  });
  const look = { x: -back.x, y: -back.y, z: -back.z };
  const right = unit(cross(look, camera.up));
  const up = cross(right, look);
  return { x: dot(p, right), y: -dot(p, up) };
}

/** The cube point nearest the viewer: what the hand grabs. */
function nearPoint(camera: CameraState): Vec3 {
  const p = camera.position;
  return unit({ x: p.x - camera.target.x, y: p.y - camera.target.y, z: p.z - camera.target.z });
}

const front = cam({ x: 0, y: -100, z: 0 }, { x: 0, y: 0, z: 1 });
const iso = cam({ x: 60, y: -60, z: 60 }, { x: 0, y: 0, z: 1 });

describe('orbitCameraWithPointer (the model follows the pointer)', () => {
  it('drag right from Front turns the cube right: the camera moves toward the left face', () => {
    const next = cubeGrabOrbit(front, { x: 20, y: 0 });
    expect(next.position.x).toBeLessThan(-1);
    expect(next.position.z).toBeCloseTo(0, 5);
  });

  it('drag down from Front tips the top toward the viewer: the camera rises', () => {
    const next = cubeGrabOrbit(front, { x: 0, y: 20 });
    expect(next.position.z).toBeGreaterThan(1);
    expect(next.position.x).toBeCloseTo(0, 5);
  });

  it('the grabbed point moves with the pointer, in both axes, from an iso view', () => {
    for (const delta of [
      { x: 6, y: 0 },
      { x: -6, y: 0 },
      { x: 0, y: 6 },
      { x: 0, y: -6 },
      { x: 4, y: -5 },
    ]) {
      const grabbed = nearPoint(iso);
      const before = screen(iso, grabbed);
      const after = screen(cubeGrabOrbit(iso, delta), grabbed);
      const moved = { x: after.x - before.x, y: after.y - before.y };
      for (const axis of ['x', 'y'] as const) {
        if (delta[axis] === 0) {
          // Little cross-talk: the other axis barely moves.
          expect(Math.abs(moved[axis] * 36)).toBeLessThan(1);
        } else {
          expect(Math.sign(moved[axis])).toBe(Math.sign(delta[axis]));
        }
      }
      // 1/36 rad per px: the grabbed point moves at most delta/36 cube units, and at least
      // half that (sideways turns are about world Z, so they slow with the view's elevation).
      expect(Math.abs(moved.x * 36)).toBeLessThanOrEqual(Math.abs(delta.x) + 0.05);
      expect(Math.abs(moved.x * 36)).toBeGreaterThanOrEqual(Math.abs(delta.x) / 2 - 0.05);
      expect(moved.y * 36).toBeCloseTo(delta.y, 0);
    }
  });

  it('sideways drags never roll the view: world Z stays up on screen', () => {
    const next = cubeGrabOrbit(iso, { x: 60, y: 0 });
    expect(next.up.z).toBeGreaterThan(0.5);
    expect(next.position.z).toBeCloseTo(iso.position.z, 3);
  });

  it('from Top a sideways drag still turns the cube with the hand', () => {
    const top = cam({ x: 0, y: 0, z: 100 }, { x: 0, y: 1, z: 0 });
    const next = cubeGrabOrbit(top, { x: 10, y: 0 });
    expect(next.position.x).toBeLessThan(-1);
  });

  it('keeps distance, target and an up vector square to the view', () => {
    const next = cubeGrabOrbit(iso, { x: 37, y: -23 });
    const before = Math.hypot(iso.position.x, iso.position.y, iso.position.z);
    const after = Math.hypot(next.position.x, next.position.y, next.position.z);
    expect(after).toBeCloseTo(before, 3);
    expect(next.target).toEqual(iso.target);
    expect(Math.hypot(next.up.x, next.up.y, next.up.z)).toBeCloseTo(1, 5);
    expect(dot(next.up, unit(next.position))).toBeCloseTo(0, 4);
  });

  it('a drag and the reverse drag come back to the start', () => {
    const there = cubeGrabOrbit(iso, { x: 15, y: 0 });
    const back = cubeGrabOrbit(there, { x: -15, y: 0 });
    expect(back.position.x).toBeCloseTo(iso.position.x, 3);
    expect(back.position.y).toBeCloseTo(iso.position.y, 3);
    expect(back.position.z).toBeCloseTo(iso.position.z, 3);
  });
  it('a short up-left drag from Top, in small steps, brings Front and Right into view', () => {
    let c = cam({ x: 0, y: 0, z: 100 }, { x: 0, y: 1, z: 0 });
    for (let i = 0; i < 8; i++) c = cubeGrabOrbit(c, { x: -2.5, y: -2.5 });
    expect(c.position.x).toBeGreaterThan(10);
    expect(c.position.y).toBeLessThan(-10);
    expect(c.position.z).toBeGreaterThan(10);
  });

  it('the canvas rate turns the same way as the cube rate, only slower', () => {
    for (const delta of [
      { x: -40, y: 0 },
      { x: 40, y: 0 },
      { x: 0, y: -40 },
      { x: 0, y: 40 },
    ]) {
      const slow = orbitCameraWithPointer(iso, delta);
      const fast = cubeGrabOrbit(iso, delta);
      const g = nearPoint(iso);
      const s0 = screen(iso, g);
      const slowMove = screen(slow, g);
      const fastMove = screen(fast, g);
      for (const axis of ['x', 'y'] as const) {
        const a = slowMove[axis] - s0[axis];
        const b = fastMove[axis] - s0[axis];
        expect(Math.sign(a)).toBe(Math.sign(b));
        expect(Math.abs(a)).toBeLessThanOrEqual(Math.abs(b));
      }
    }
    expect(CANVAS_ORBIT_RAD_PER_PX).toBeLessThan(CUBE_RATE);
  });

  it('canvas drag left from Top turns the model left: the camera moves to the right side', () => {
    const top = cam({ x: 0, y: 0, z: 100 }, { x: 0, y: 1, z: 0 });
    const next = orbitCameraWithPointer(top, { x: -100, y: 0 });
    expect(next.position.x).toBeGreaterThan(1);
  });

  it('canvas drag keeps world Z up on screen for sideways drags from an iso view', () => {
    const next = orbitCameraWithPointer(iso, { x: 300, y: 0 });
    expect(next.up.z).toBeGreaterThan(0.5);
    expect(next.position.z).toBeCloseTo(iso.position.z, 3);
  });
});
