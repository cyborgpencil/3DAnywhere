import type { SketchNode } from '@3da/core';
import { createFakeSolver, type SketchSolveInput, type SketchSolver } from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { evaluateIdleDrag } from './solvedDrag';

const SKETCH: SketchNode = {
  id: 'sk-1',
  kind: 'sketch',
  name: 'Sketch 1',
  parentId: 'comp-1',
  visible: true,
  locked: false,
  planeId: 'pl-xy',
  entities: { p0: { id: 'p0', kind: 'point', xMm: 0, yMm: 0, construction: false } },
  constraints: {},
  dimensions: {},
};

function spySolver(): { readonly solver: SketchSolver; readonly inputs: SketchSolveInput[] } {
  const inner = createFakeSolver();
  const inputs: SketchSolveInput[] = [];
  return {
    inputs,
    solver: {
      solve: (input) => {
        inputs.push(input);
        return inner.solve(input);
      },
    },
  };
}

describe('idle drag blocked-move check mode', () => {
  it('throttles the blocked-move check on live moves only; drag end stays exact', () => {
    const snap = { positionMm: { x: 5, y: 0 }, kind: 'none' as const };
    const liveSpy = spySolver();
    evaluateIdleDrag(SKETCH, 'p0', snap, liveSpy.solver, true);
    expect(liveSpy.inputs.map((input) => input.throttleBlockerSearch)).toEqual([true]);

    const endSpy = spySolver();
    evaluateIdleDrag(SKETCH, 'p0', snap, endSpy.solver);
    expect(endSpy.inputs.map((input) => input.throttleBlockerSearch)).toEqual([undefined]);
  });
});
