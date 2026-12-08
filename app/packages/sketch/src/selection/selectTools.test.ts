import { describe, expect, it } from 'vitest';
import type { SketchNode } from '@3da/core';
import {
  findConnectedSketchEdges,
  idsInsideSelectCircle,
  idsInsideSelectLasso,
  idsUnderPaintBrush,
} from './selectTools';

function makeSketch(
  entities: SketchNode['entities'],
  constraints: SketchNode['constraints'] = {},
): SketchNode {
  return {
    id: 'sk-1',
    kind: 'sketch',
    name: 'Sketch 1',
    parentId: 'comp-1',
    planeId: 'plane-xy',
    visible: true,
    locked: false,
    entities,
    dimensions: {},
    constraints,
  };
}

describe('selectTools geometry and Sketch select linked (B3)', () => {
  it('picks samples inside circle, lasso polygon, and paint brush stroke', () => {
    const samples = [
      {
        id: 'near',
        points: [
          { x: 100, y: 100 },
          { x: 120, y: 100 },
        ],
      },
      {
        id: 'far',
        points: [
          { x: 300, y: 300 },
          { x: 320, y: 300 },
        ],
      },
      {
        id: 'mid',
        points: [
          { x: 180, y: 110 },
          { x: 200, y: 130 },
        ],
      },
    ];
    expect(idsInsideSelectCircle(samples, { centerX: 110, centerY: 100, radiusPx: 30 })).toEqual([
      'near',
    ]);
    expect(
      idsInsideSelectLasso(samples, [
        { x: 90, y: 80 },
        { x: 220, y: 80 },
        { x: 220, y: 150 },
        { x: 90, y: 150 },
      ]),
    ).toEqual(['near', 'mid']);
    expect(
      idsUnderPaintBrush(
        samples,
        [
          { x: 105, y: 105 },
          { x: 190, y: 120 },
        ],
        18,
      ),
    ).toEqual(['near', 'mid']);
  });

  it('finds linked edges across shared points and coincident constraints', () => {
    const sketch = makeSketch(
      {
        p1: { id: 'p1', kind: 'point', xMm: 0, yMm: 0, construction: false },
        p2: { id: 'p2', kind: 'point', xMm: 20, yMm: 0, construction: false },
        p3: { id: 'p3', kind: 'point', xMm: 20, yMm: 20, construction: false },
        p4: { id: 'p4', kind: 'point', xMm: 0, yMm: 20, construction: false },
        p5: { id: 'p5', kind: 'point', xMm: 80, yMm: 80, construction: false },
        p6: { id: 'p6', kind: 'point', xMm: 100, yMm: 80, construction: false },
        l1: { id: 'l1', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
        l2: { id: 'l2', kind: 'line', startPointId: 'p2', endPointId: 'p3', construction: false },
        a1: {
          id: 'a1',
          kind: 'arc',
          startPointId: 'p4',
          midPointId: 'p2',
          endPointId: 'p1',
          construction: false,
        },
        iso: { id: 'iso', kind: 'line', startPointId: 'p5', endPointId: 'p6', construction: false },
        c1: { id: 'c1', kind: 'circle', centerPointId: 'p5', diameterMm: 10, construction: false },
      },
      {
        coinc: { id: 'coinc', kind: 'coincident', entityIds: ['p3', 'p4'] },
      },
    );

    expect(findConnectedSketchEdges(sketch, 'l1')).toEqual(['a1', 'l1', 'l2']);
    expect(findConnectedSketchEdges(sketch, 'iso')).toEqual(['iso']);
    expect(findConnectedSketchEdges(sketch, 'c1')).toEqual(['c1']);
  });
});
