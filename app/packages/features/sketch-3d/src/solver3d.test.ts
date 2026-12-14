import { describe, expect, it } from 'vitest';
import type { SketchNode } from '@3da/core';
import { solveSketch3D } from './solver3d';

describe('solveSketch3D', () => {
  it('solves fix + along-z + length dimensions in 3D space', () => {
    const result = solveSketch3D({
      entities: {
        p1: { id: 'p1', kind: 'point', xMm: 10, yMm: 5, zMm: 0, construction: false },
        p2: { id: 'p2', kind: 'point', xMm: 14, yMm: 9, zMm: 12, construction: false },
        l1: { id: 'l1', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
      },
      constraints: {
        cFix: { id: 'cFix', kind: 'fix', entityIds: ['p1'] },
        cZ: { id: 'cZ', kind: 'along-z', entityIds: ['l1'] },
      },
      dimensions: {
        dLen: {
          id: 'dLen',
          kind: 'length',
          entityIds: ['l1'],
          value: 25,
          locked: true,
          reference: false,
          labelOffsetMm: { x: 0, y: 0 },
        },
      },
    });
    expect(result.ok).toBe(true);
    expect(result.maxResidualMm).toBeLessThan(0.01);
    const p1 = result.positions['p1'];
    const p2 = result.positions['p2'];
    expect(p1?.x).toBeCloseTo(10, 4);
    expect(p1?.y).toBeCloseTo(5, 4);
    expect(p1?.z).toBeCloseTo(0, 4);
    expect(p2?.x).toBeCloseTo(10, 2);
    expect(p2?.y).toBeCloseTo(5, 2);
    expect(p2?.z).toBeCloseTo(25, 2);
  });

  it('solves perpendicular 3D lines and coincident points while following dragTarget', () => {
    const entities: SketchNode['entities'] = {
      a0: { id: 'a0', kind: 'point', xMm: 0, yMm: 0, zMm: 0, construction: false },
      a1: { id: 'a1', kind: 'point', xMm: 20, yMm: 0, zMm: 0, construction: false },
      b0: { id: 'b0', kind: 'point', xMm: 20, yMm: 0, zMm: 0, construction: false },
      b1: { id: 'b1', kind: 'point', xMm: 25, yMm: 10, zMm: 20, construction: false },
      la: { id: 'la', kind: 'line', startPointId: 'a0', endPointId: 'a1', construction: false },
      lb: { id: 'lb', kind: 'line', startPointId: 'b0', endPointId: 'b1', construction: false },
    };
    const result = solveSketch3D({
      entities,
      constraints: {
        fix0: { id: 'fix0', kind: 'fix', entityIds: ['a0'] },
        ax: { id: 'ax', kind: 'along-x', entityIds: ['la'] },
        co: { id: 'co', kind: 'coincident', entityIds: ['a1', 'b0'] },
        perp: { id: 'perp', kind: 'perpendicular', entityIds: ['la', 'lb'] },
      },
      dimensions: {},
      dragTarget: { pointId: 'b1', targetMm: { x: 24, y: 15, z: 30 } },
    });
    expect(result.ok).toBe(true);
    const a1 = result.positions['a1'];
    const b0 = result.positions['b0'];
    const b1 = result.positions['b1'];
    expect(a1 && b0 && b1).toBeDefined();
    if (a1 && b0 && b1) {
      expect(Math.hypot(b0.x - a1.x, b0.y - a1.y, b0.z - a1.z)).toBeLessThan(0.01);
      expect(Math.abs(b1.x - b0.x)).toBeLessThan(0.05);
      expect(b1.z).toBeGreaterThan(20);
    }
  });
});
