import { describe, expect, it } from 'vitest';
import type { Command, SketchNode } from '@3da/core';
import {
  buildArcTangentAutoConstraints,
  buildGeometricLineAutoConstraints,
} from './autoConstraints';

let n = 0;
const nextId = (): string => `c${String((n += 1))}`;
const kinds = (cmds: readonly Command[]): string[] =>
  cmds.map((c) => /^Add (\w+) constraint$/.exec(c.label)?.[1] ?? '?');

describe('geometric auto constraints while drawing (DESIGN.md §8)', () => {
  it('adds H and V for axis-aligned segments and perpendicular for a right angle', () => {
    const cmds = buildGeometricLineAutoConstraints({
      sketchId: 's',
      nextId,
      segments: [
        { lineId: 'l1', startMm: { x: 0, y: 0 }, endMm: { x: 40, y: 0 } },
        { lineId: 'l2', startMm: { x: 40, y: 0 }, endMm: { x: 40, y: 30 } },
        { lineId: 'l3', startMm: { x: 40, y: 30 }, endMm: { x: 60, y: 50 } },
        { lineId: 'l4', startMm: { x: 60, y: 50 }, endMm: { x: 80, y: 30 } },
      ],
    });
    expect(kinds(cmds)).toEqual(['horizontal', 'vertical', 'perpendicular']);
  });

  it('skips a kind already added by a snap and leaves slanted lines alone', () => {
    const cmds = buildGeometricLineAutoConstraints({
      sketchId: 's',
      nextId,
      existing: [{ id: 'x', kind: 'horizontal', entityIds: ['l1'] }],
      segments: [
        { lineId: 'l1', startMm: { x: 0, y: 0 }, endMm: { x: 40, y: 0.2 } },
        { lineId: 'l2', startMm: { x: 40, y: 0.2 }, endMm: { x: 60, y: 20 } },
      ],
    });
    expect(cmds).toHaveLength(0);
  });

  it('adds tangent when an arc leaves a line end along the line', () => {
    const sketch = {
      id: 's',
      entities: {
        p1: { id: 'p1', kind: 'point', xMm: 0, yMm: 0, construction: false },
        p2: { id: 'p2', kind: 'point', xMm: 20, yMm: 0, construction: false },
        l1: { id: 'l1', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
      },
    } as unknown as SketchNode;
    // Arc centred straight above the line end: tangent to the horizontal line at p2.
    const tangent = buildArcTangentAutoConstraints({
      sketchId: 's',
      arcId: 'a1',
      sketch,
      startPointId: 'p2',
      endPointId: null,
      centerMm: { x: 20, y: 10 },
      nextId,
    });
    expect(kinds(tangent)).toEqual(['tangent']);
    const notTangent = buildArcTangentAutoConstraints({
      sketchId: 's',
      arcId: 'a1',
      sketch,
      startPointId: 'p2',
      endPointId: null,
      centerMm: { x: 30, y: 0 },
      nextId,
    });
    expect(notTangent).toHaveLength(0);
  });
});
