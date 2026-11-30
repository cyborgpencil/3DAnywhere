import { describe, expect, it } from 'vitest';
import type { SketchNode } from '@3da/core';
import { buildMergeOpenEndsCommands, findConstraintsBrokenByMove } from './commands';

const pt = (id: string, x: number, y: number) => ({
  id,
  kind: 'point' as const,
  xMm: x,
  yMm: y,
  construction: false,
});
const ln = (id: string, a: string, b: string) => ({
  id,
  kind: 'line' as const,
  startPointId: a,
  endPointId: b,
  construction: false,
});

// Open U: p0(0,20) -> p1(30,20) -> p2(30,0) -> p3(0,0); H, V, H auto constraints.
const sketch = {
  id: 's',
  kind: 'sketch',
  entities: {
    p0: pt('p0', 0, 20),
    p1: pt('p1', 30, 20),
    p2: pt('p2', 30, 0),
    p3: pt('p3', 0, 0),
    l0: ln('l0', 'p0', 'p1'),
    l1: ln('l1', 'p1', 'p2'),
    l2: ln('l2', 'p2', 'p3'),
  },
  dimensions: {},
  constraints: {
    h0: { id: 'h0', kind: 'horizontal', entityIds: ['l0'] },
    v1: { id: 'v1', kind: 'vertical', entityIds: ['l1'] },
    h2: { id: 'h2', kind: 'horizontal', entityIds: ['l2'] },
  },
} as unknown as SketchNode;

describe('closing a gap drops constraints the merge makes impossible', () => {
  it('removes Horizontal on the line whose end is dragged up onto the partner', () => {
    expect(findConstraintsBrokenByMove(sketch, 'p3', { x: 0, y: 20 })).toEqual(['h2']);
    const res = buildMergeOpenEndsCommands(sketch, 'p3', 'p0');
    expect(res.removedConstraintIds).toEqual(['h2']);
  });

  it('keeps constraints a move does not break', () => {
    expect(findConstraintsBrokenByMove(sketch, 'p3', { x: -10, y: 0 })).toEqual([]);
  });
});
