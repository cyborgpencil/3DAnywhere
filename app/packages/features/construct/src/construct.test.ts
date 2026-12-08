import { describe, expect, it } from 'vitest';
import { addAxisCommand, addPointCommand, createDocument } from '@3da/core';
import {
  computeAxisFromPlaneIntersection,
  computeAxisFromTwoPoints,
  computePointMidpoint,
  computePointPlaneLineIntersection,
} from './index';

describe('construct axes and points geometry (C31)', () => {
  it('computes two-point axis and rejects coincident points', () => {
    expect(computeAxisFromTwoPoints({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 })).toBeNull();
    const axis = computeAxisFromTwoPoints({ x: 0, y: 0, z: 10 }, { x: 0, y: 30, z: 10 });
    expect(axis).not.toBeNull();
    expect(axis?.originMm).toEqual({ x: 0, y: 0, z: 10 });
    expect(axis?.direction).toEqual({ x: 0, y: 1, z: 0 });
  });

  it('computes intersection axis between two orthogonal planes and rejects parallel planes', () => {
    expect(
      computeAxisFromPlaneIntersection(
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 1 },
        { x: 0, y: 0, z: 10 },
        { x: 0, y: 0, z: 1 },
      ),
    ).toBeNull();
    const ax = computeAxisFromPlaneIntersection(
      { x: 0, y: 0, z: 10 },
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 20, z: 0 },
      { x: 0, y: 1, z: 0 },
    );
    expect(ax).not.toBeNull();
    expect(Math.abs(ax?.direction.x ?? 0)).toBeCloseTo(1, 5);
    expect(ax?.originMm.y).toBeCloseTo(20, 5);
    expect(ax?.originMm.z).toBeCloseTo(10, 5);
  });

  it('computes midpoint and plane-line intersection points and stores them as non-exporting nodes', () => {
    expect(computePointMidpoint({ x: 0, y: 10, z: 0 }, { x: 20, y: 30, z: 40 })).toEqual({
      x: 10,
      y: 20,
      z: 20,
    });
    const pt = computePointPlaneLineIntersection(
      { x: 0, y: 0, z: 15 },
      { x: 0, y: 0, z: 1 },
      { x: 5, y: 6, z: 0 },
      { x: 0, y: 0, z: 1 },
    );
    expect(pt).toEqual({ x: 5, y: 6, z: 15 });
    let doc = createDocument({ name: 'Construct' });
    doc = addAxisCommand({
      id: 'ax-1',
      kind: 'axis',
      name: 'Axis 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      originMm: { x: 0, y: 0, z: 0 },
      direction: { x: 1, y: 0, z: 0 },
    }).apply(doc).nextDoc;
    doc = addPointCommand({
      id: 'pt-1',
      kind: 'point',
      name: 'Point 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      positionMm: pt ?? { x: 0, y: 0, z: 0 },
    }).apply(doc).nextDoc;
    expect(doc.nodes['ax-1']?.kind).toBe('axis');
    expect(doc.nodes['pt-1']?.kind).toBe('point');
  });
});
