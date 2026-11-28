import { describe, expect, it } from 'vitest';
import type { SketchNode } from '@3da/core';
import {
  collectIncidentDimensionsForPoint,
  detectSketchProfiles,
  findPartnerOpenEnds,
} from './detectLoops';

function baseSketch(): SketchNode {
  return {
    id: 'sk-1',
    kind: 'sketch',
    name: 'Sketch 1',
    parentId: 'comp-1',
    visible: true,
    locked: false,
    planeId: 'xy',
    entities: {},
    dimensions: {},
    constraints: {},
  };
}

describe('closed-profile and open-path detection', () => {
  it('detects 3 closed profiles (rect, line loop, circle) plus standalone arc open path', () => {
    const sketch: SketchNode = {
      ...baseSketch(),
      entities: {
        // Rect 60x40
        r0: { id: 'r0', kind: 'point', xMm: 0, yMm: 0, construction: false },
        r1: { id: 'r1', kind: 'point', xMm: 60, yMm: 0, construction: false },
        r2: { id: 'r2', kind: 'point', xMm: 60, yMm: 40, construction: false },
        r3: { id: 'r3', kind: 'point', xMm: 0, yMm: 40, construction: false },
        rl1: { id: 'rl1', kind: 'line', startPointId: 'r0', endPointId: 'r1', construction: false },
        rl2: { id: 'rl2', kind: 'line', startPointId: 'r1', endPointId: 'r2', construction: false },
        rl3: { id: 'rl3', kind: 'line', startPointId: 'r2', endPointId: 'r3', construction: false },
        rl4: { id: 'rl4', kind: 'line', startPointId: 'r3', endPointId: 'r0', construction: false },
        // Circle dia 30
        c0: { id: 'c0', kind: 'point', xMm: 25, yMm: 85, construction: false },
        cir: {
          id: 'cir',
          kind: 'circle',
          centerPointId: 'c0',
          diameterMm: 30,
          construction: false,
        },
        // 4-point closed line loop
        q0: { id: 'q0', kind: 'point', xMm: -55, yMm: 105, construction: false },
        q1: { id: 'q1', kind: 'point', xMm: -15, yMm: 105, construction: false },
        q2: { id: 'q2', kind: 'point', xMm: -15, yMm: 75, construction: false },
        q3: { id: 'q3', kind: 'point', xMm: -70, yMm: 75, construction: false },
        ql1: { id: 'ql1', kind: 'line', startPointId: 'q0', endPointId: 'q1', construction: false },
        ql2: { id: 'ql2', kind: 'line', startPointId: 'q1', endPointId: 'q2', construction: false },
        ql3: { id: 'ql3', kind: 'line', startPointId: 'q2', endPointId: 'q3', construction: false },
        ql4: { id: 'ql4', kind: 'line', startPointId: 'q3', endPointId: 'q0', construction: false },
        // Standalone arc
        a0: { id: 'a0', kind: 'point', xMm: 65, yMm: 75, construction: false },
        a1: { id: 'a1', kind: 'point', xMm: 107, yMm: 75, construction: false },
        am: { id: 'am', kind: 'point', xMm: 86, yMm: 87.12, construction: false },
        arc1: {
          id: 'arc1',
          kind: 'arc',
          startPointId: 'a0',
          endPointId: 'a1',
          midPointId: 'am',
          construction: false,
        },
        // Standalone node (does not create open shape warning)
        solo: { id: 'solo', kind: 'point', xMm: 200, yMm: 200, construction: false },
      },
    };

    const result = detectSketchProfiles(sketch);
    expect(result.profiles).toHaveLength(3);
    expect(result.profiles.map((p) => p.label)).toEqual([
      'Profile 1 · closed',
      'Profile 2 · closed',
      'Profile 3 · closed',
    ]);
    expect(result.openPaths).toHaveLength(1);
    expect(result.openPaths[0]).toMatchObject({
      kind: 'arc',
      tag: 'open path',
      displayLabel: 'Arc 1 · open path',
      statusLabel: 'open path',
    });
    expect(result.openShapeStatus).toBeNull();
  });

  it('detects divided rectangle as 2 minimal faces and ignores construction entities', () => {
    const sketch: SketchNode = {
      ...baseSketch(),
      entities: {
        p0: { id: 'p0', kind: 'point', xMm: 0, yMm: 0, construction: false },
        p1: { id: 'p1', kind: 'point', xMm: 40, yMm: 0, construction: false },
        p2: { id: 'p2', kind: 'point', xMm: 80, yMm: 0, construction: false },
        p3: { id: 'p3', kind: 'point', xMm: 80, yMm: 40, construction: false },
        p4: { id: 'p4', kind: 'point', xMm: 40, yMm: 40, construction: false },
        p5: { id: 'p5', kind: 'point', xMm: 0, yMm: 40, construction: false },
        l1: { id: 'l1', kind: 'line', startPointId: 'p0', endPointId: 'p1', construction: false },
        l2: { id: 'l2', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
        l3: { id: 'l3', kind: 'line', startPointId: 'p2', endPointId: 'p3', construction: false },
        l4: { id: 'l4', kind: 'line', startPointId: 'p3', endPointId: 'p4', construction: false },
        l5: { id: 'l5', kind: 'line', startPointId: 'p4', endPointId: 'p5', construction: false },
        l6: { id: 'l6', kind: 'line', startPointId: 'p5', endPointId: 'p0', construction: false },
        mid: { id: 'mid', kind: 'line', startPointId: 'p1', endPointId: 'p4', construction: false },
        constLine: {
          id: 'constLine',
          kind: 'line',
          startPointId: 'p0',
          endPointId: 'p3',
          construction: true,
        },
      },
    };

    const result = detectSketchProfiles(sketch);
    expect(result.profiles).toHaveLength(2);
    expect(result.profiles.reduce((sum, p) => sum + p.areaMm2, 0)).toBeCloseTo(3200, 2);
  });

  it('reports open ends, partner open ends, and incident dimensions for an open chain', () => {
    const sketch: SketchNode = {
      ...baseSketch(),
      entities: {
        a: { id: 'a', kind: 'point', xMm: -38, yMm: 93, construction: false },
        b: { id: 'b', kind: 'point', xMm: 72, yMm: 93, construction: false },
        c: { id: 'c', kind: 'point', xMm: 102, yMm: 53, construction: false },
        d: { id: 'd', kind: 'point', xMm: -8, yMm: 53, construction: false },
        e: { id: 'e', kind: 'point', xMm: -41, yMm: 66, construction: false },
        l1: { id: 'l1', kind: 'line', startPointId: 'a', endPointId: 'b', construction: false },
        l2: { id: 'l2', kind: 'line', startPointId: 'b', endPointId: 'c', construction: false },
        l3: { id: 'l3', kind: 'line', startPointId: 'c', endPointId: 'd', construction: false },
        l4: { id: 'l4', kind: 'line', startPointId: 'd', endPointId: 'e', construction: false },
      },
      dimensions: {
        d1: {
          id: 'd1',
          kind: 'length',
          entityIds: ['l4'],
          value: 35.47,
          locked: true,
          reference: false,
          labelOffsetMm: { x: 0, y: 4 },
        },
        dx: {
          id: 'dx',
          kind: 'distance-x',
          entityIds: ['e'],
          value: -41,
          locked: true,
          reference: false,
          labelOffsetMm: { x: 0, y: 4 },
        },
      },
    };

    const result = detectSketchProfiles(sketch);
    expect(result.profiles).toHaveLength(0);
    expect(result.openShapeStatus).toBe('Shape is open · 2 open ends');
    expect(new Set(result.openEndPointIds)).toEqual(new Set(['a', 'e']));
    expect(findPartnerOpenEnds(sketch, 'e')).toEqual(['a']);
    expect(findPartnerOpenEnds(sketch, 'c')).toEqual([]);

    const incident = collectIncidentDimensionsForPoint(sketch, 'e');
    expect(incident.map((dim) => dim.id).sort()).toEqual(['d1', 'dx']);
  });
});
