import { describe, expect, it } from 'vitest';
import { computeBlueprintBounds, computeBlueprintFit } from './blueprintLineDrawing';

const cubePositions = new Float32Array([
  0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0, 0, 0, 10, 10, 0, 10, 10, 10, 10, 0, 10, 10,
]);

function dot(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

describe('blueprint line drawing fit', () => {
  it('bounds a model with a centre and bounding-sphere radius', () => {
    const bounds = computeBlueprintBounds([cubePositions]);
    expect(bounds?.center).toEqual({ x: 5, y: 5, z: 5 });
    expect(bounds?.radius).toBeCloseTo(Math.hypot(10, 10, 10) / 2, 5);
    expect(computeBlueprintBounds([new Float32Array(0)])).toBeNull();
  });

  it('merges several meshes into one fit', () => {
    const other = new Float32Array([100, 0, 0, 110, 10, 10]);
    const bounds = computeBlueprintBounds([cubePositions, other]);
    expect(bounds?.center.x).toBeCloseTo(55, 5);
  });

  it('builds an orthonormal ortho camera looking at the model from the view direction', () => {
    const bounds = computeBlueprintBounds([cubePositions]);
    if (!bounds) throw new Error('bounds');
    const fit = computeBlueprintFit(
      bounds,
      { dir: { x: 0, y: 0, z: 2 }, up: { x: 0, y: 1, z: 0 }, zoom: 1 },
      2,
    );
    expect(fit.position.x).toBeCloseTo(5, 5);
    expect(fit.position.y).toBeCloseTo(5, 5);
    expect(fit.position.z).toBeGreaterThan(5);
    expect(fit.target).toEqual(bounds.center);
    expect(Math.hypot(fit.up.x, fit.up.y, fit.up.z)).toBeCloseTo(1, 5);
    expect(dot(fit.up, { x: 0, y: 0, z: 1 })).toBeCloseTo(0, 5);
    expect(fit.halfWidth / fit.halfHeight).toBeCloseTo(2, 5);
  });

  it('zooms by shrinking the frustum and clamps nonsense zoom', () => {
    const bounds = computeBlueprintBounds([cubePositions]);
    if (!bounds) throw new Error('bounds');
    const view = { dir: { x: 1, y: 1, z: 1 }, up: { x: 0, y: 0, z: 1 } };
    const one = computeBlueprintFit(bounds, { ...view, zoom: 1 }, 1);
    const two = computeBlueprintFit(bounds, { ...view, zoom: 2 }, 1);
    expect(two.halfHeight).toBeCloseTo(one.halfHeight / 2, 5);
    const bad = computeBlueprintFit(bounds, { ...view, zoom: Number.NaN }, 1);
    expect(bad.halfHeight).toBeCloseTo(one.halfHeight, 5);
    const tall = computeBlueprintFit(bounds, { ...view, zoom: 1 }, 0.5);
    expect(tall.halfWidth).toBeCloseTo(one.halfWidth, 5);
    expect(tall.halfHeight).toBeCloseTo(one.halfHeight * 2, 5);
  });

  it('picks another up vector when the view looks straight along the up hint', () => {
    const bounds = computeBlueprintBounds([cubePositions]);
    if (!bounds) throw new Error('bounds');
    const fit = computeBlueprintFit(
      bounds,
      { dir: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 0, z: 1 }, zoom: 1 },
      1,
    );
    expect(Number.isFinite(fit.up.x + fit.up.y + fit.up.z)).toBe(true);
    expect(Math.abs(dot(fit.up, { x: 0, y: 0, z: 1 }))).toBeLessThan(1e-6);
  });
});
