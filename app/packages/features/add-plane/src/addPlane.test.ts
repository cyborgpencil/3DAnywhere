import { describe, expect, it } from 'vitest';
import { addPlaneCommand, createDocument, findBasePlaneId, type PlaneNode } from '@3da/core';
import {
  basePlaneFrame3D,
  computeAngledPlaneFrame,
  computeOffsetPlaneFrame,
  formatPlaneSourceBadge,
  resolveConstructionPlane,
} from './index';

describe('add-plane geometry and live resolution (C26)', () => {
  it('computes offset and flip offset plane frames along normal', () => {
    const xy = basePlaneFrame3D('XY');
    const plus20 = computeOffsetPlaneFrame(xy, 20);
    const flipped = computeOffsetPlaneFrame(xy, -20);
    expect(plus20.origin).toEqual({ x: 0, y: 0, z: 20 });
    expect(plus20.normal).toEqual({ x: 0, y: 0, z: 1 });
    expect(flipped.origin).toEqual({ x: 0, y: 0, z: -20 });
  });

  it('tilts an angled plane around X axis by 45 degrees with orthonormal basis', () => {
    const xy = basePlaneFrame3D('XY');
    const tilted = computeAngledPlaneFrame(xy, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, 45);
    expect(tilted.xAxis).toEqual({ x: 1, y: 0, z: 0 });
    expect(tilted.normal.y).toBeCloseTo(-Math.SQRT1_2, 5);
    expect(tilted.normal.z).toBeCloseTo(Math.SQRT1_2, 5);
    expect(tilted.yAxis.y).toBeCloseTo(Math.SQRT1_2, 5);
    expect(tilted.yAxis.z).toBeCloseTo(Math.SQRT1_2, 5);
  });

  it('chains offset planes dynamically and raises fixed-placement warning when source face vanishes', () => {
    let doc = createDocument({ name: 'Planes' });
    const xyId = findBasePlaneId(doc, 'XY') ?? '';
    const p1: PlaneNode = {
      id: 'pl-1',
      kind: 'plane',
      name: 'Plane 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      originMm: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
      source: { kind: 'offset', referencePlaneId: xyId, offsetMm: 18 },
    };
    doc = addPlaneCommand(p1).apply(doc).nextDoc;
    const resolved1 = resolveConstructionPlane(doc, doc.nodes['pl-1'] as PlaneNode);
    expect(resolved1.ok).toBe(true);
    expect(resolved1.frame.origin.z).toBe(18);
    expect(formatPlaneSourceBadge(doc, doc.nodes['pl-1'] as PlaneNode)).toContain('offset +18 mm');

    const broken: PlaneNode = {
      id: 'pl-2',
      kind: 'plane',
      name: 'Plane 2',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      originMm: { x: 0, y: 0, z: 12 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
      source: {
        kind: 'offset',
        face: { kind: 'face', featureId: 'missing-ex', role: 'cap:end' },
        offsetMm: 5,
      },
    };
    doc = addPlaneCommand(broken).apply(doc).nextDoc;
    const resolvedBroken = resolveConstructionPlane(doc, doc.nodes['pl-2'] as PlaneNode);
    expect(resolvedBroken.ok).toBe(false);
    expect(resolvedBroken.fixedPlacement).toBe(true);
    expect(resolvedBroken.warningMessage).toContain('Fixed placement');
    expect(resolvedBroken.frame.origin).toEqual({ x: 0, y: 0, z: 12 });
  });
});
