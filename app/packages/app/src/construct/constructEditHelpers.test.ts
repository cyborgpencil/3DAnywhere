import { describe, expect, it } from 'vitest';
import {
  createDocument,
  findBasePlaneId,
  type AxisNode,
  type PlaneNode,
  type PointNode,
} from '@3da/core';
import {
  draftFromAxisNode,
  draftFromPlaneNode,
  draftFromPointNode,
  isEditableConstructNode,
} from './constructEditHelpers';

describe('constructEditHelpers', () => {
  it('allows editing offset/angled planes, axes, and points, while locking base planes', () => {
    const doc = createDocument({ name: 'ConstructEdit.3da' });
    const xyId = findBasePlaneId(doc, 'XY') ?? '';
    expect(isEditableConstructNode(doc.nodes[xyId])).toBe(false);

    const offsetPlane: PlaneNode = {
      id: 'pl-off',
      kind: 'plane',
      name: 'Offset 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      originMm: { x: 0, y: 0, z: 15 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
      source: { kind: 'offset', referencePlaneId: xyId, offsetMm: 15 },
    };
    expect(isEditableConstructNode(offsetPlane)).toBe(true);
    expect(draftFromPlaneNode(offsetPlane, doc)).toMatchObject({
      mode: 'offset',
      fromId: xyId,
      offsetMm: 15,
      name: 'Offset 1',
    });

    const axis: AxisNode = {
      id: 'ax-1',
      kind: 'axis',
      name: 'Axis 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      originMm: { x: 0, y: 0, z: 0 },
      direction: { x: 1, y: 0, z: 0 },
      source: { kind: 'two-points', pointA: { x: 0, y: 0, z: 0 }, pointB: { x: 50, y: 0, z: 0 } },
    };
    expect(isEditableConstructNode(axis)).toBe(true);
    expect(draftFromAxisNode(axis, doc)).toMatchObject({
      method: 'two-points',
      pointB: { x: 50, y: 0, z: 0 },
      name: 'Axis 1',
    });

    const point: PointNode = {
      id: 'pt-1',
      kind: 'point',
      name: 'Point 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      positionMm: { x: 12, y: 34, z: 5 },
      source: { kind: 'coordinates', positionMm: { x: 12, y: 34, z: 5 } },
    };
    expect(isEditableConstructNode(point)).toBe(true);
    expect(draftFromPointNode(point, doc)).toMatchObject({
      method: 'coordinates',
      coords: { x: 12, y: 34, z: 5 },
      name: 'Point 1',
    });
  });
});
