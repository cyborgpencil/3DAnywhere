import { addNodeCommand, createDocument, createDocumentStore, type SketchNode } from '@3da/core';
import { describe, expect, it } from 'vitest';
import { createFakeSolver, createToolSolverFacade } from './fakeSolver';
import type { SketchSolveInput } from './types';

function makePoint(id: string, xMm: number, yMm: number) {
  return { id, kind: 'point' as const, xMm, yMm, construction: false };
}

function makeLine(id: string, startPointId: string, endPointId: string) {
  return { id, kind: 'line' as const, startPointId, endPointId, construction: false };
}

describe('createFakeSolver', () => {
  it('solves an empty sketch with 0 DOF', () => {
    const solver = createFakeSolver();
    const result = solver.solve({ entities: {}, constraints: {}, dimensions: {} });

    expect(result).toEqual({
      status: 'solved',
      ok: true,
      dof: 0,
      positions: {},
      conflicts: [],
      redundantIds: [],
    });
  });

  it('returns under-constrained (DOF > 0) when entities lack enough constraints or dimensions', () => {
    const solver = createFakeSolver();
    const input: SketchSolveInput = {
      entities: {
        p1: makePoint('p1', 0, 0),
        p2: makePoint('p2', 30, 5),
        l1: makeLine('l1', 'p1', 'p2'),
      },
      constraints: {
        c1: { id: 'c1', kind: 'fix', entityIds: ['p1'] },
      },
      dimensions: {},
    };

    const result = solver.solve(input);
    expect(result.ok).toBe(true);
    expect(result.status).toBe('under-constrained');
    expect(result.dof).toBe(2);
    expect(result.conflicts).toEqual([]);
  });

  it('solves fully constrained geometry and applies horizontal/vertical/coincident adjustments', () => {
    const solver = createFakeSolver();
    const input: SketchSolveInput = {
      entities: {
        p1: makePoint('p1', 10, 20),
        p2: makePoint('p2', 40, 24),
        p3: makePoint('p3', 99, 99),
        l1: makeLine('l1', 'p1', 'p2'),
      },
      constraints: {
        c1: { id: 'c1', kind: 'fix', entityIds: ['p1'] },
        c2: { id: 'c2', kind: 'horizontal', entityIds: ['l1'] },
        c3: { id: 'c3', kind: 'coincident', entityIds: ['p2', 'p3'] },
      },
      dimensions: {
        d1: {
          id: 'd1',
          kind: 'length',
          entityIds: ['l1'],
          value: 30,
          locked: true,
          reference: false,
          labelOffsetMm: { x: 0, y: 5 },
        },
        // Reference dimension removes 0 DOF and does not over-constrain.
        dRef: {
          id: 'dRef',
          kind: 'length',
          entityIds: ['l1'],
          value: 30,
          locked: false,
          reference: true,
          labelOffsetMm: { x: 0, y: -5 },
        },
      },
    };

    const result = solver.solve(input);
    expect(result.status).toBe('solved');
    expect(result.ok).toBe(true);
    expect(result.dof).toBe(0);
    expect(result.conflicts).toEqual([]);
    expect(result.positions.p1).toEqual({ x: 10, y: 20 });
    expect(result.positions.p2).toEqual({ x: 40, y: 20 });
    expect(result.positions.p3).toEqual({ x: 40, y: 20 });
  });

  it('reports conflicts for contradictory constraints, duplicate driving dimensions, excess DOF, and missing entities', () => {
    const solver = createFakeSolver();

    const hvConflict = solver.solve({
      entities: {
        p1: makePoint('p1', 0, 0),
        p2: makePoint('p2', 10, 0),
        l1: makeLine('l1', 'p1', 'p2'),
      },
      constraints: {
        c1: { id: 'c1', kind: 'horizontal', entityIds: ['l1'] },
        c2: { id: 'c2', kind: 'vertical', entityIds: ['l1'] },
      },
      dimensions: {},
    });
    expect(hvConflict.ok).toBe(false);
    expect(hvConflict.status).toBe('over-constrained');
    expect(hvConflict.conflicts).toHaveLength(1);
    expect(hvConflict.conflicts[0]).toMatchObject({
      id: 'c2',
      source: 'constraint',
      relatedIds: ['c1'],
    });

    const dimConflict = solver.solve({
      entities: {
        p1: makePoint('p1', 0, 0),
        p2: makePoint('p2', 10, 0),
        l1: makeLine('l1', 'p1', 'p2'),
      },
      constraints: {},
      dimensions: {
        d1: {
          id: 'd1',
          kind: 'length',
          entityIds: ['l1'],
          value: 10,
          locked: true,
          reference: false,
          labelOffsetMm: { x: 0, y: 2 },
        },
        d2: {
          id: 'd2',
          kind: 'length',
          entityIds: ['l1'],
          value: 15,
          locked: true,
          reference: false,
          labelOffsetMm: { x: 0, y: 4 },
        },
      },
    });
    expect(dimConflict.ok).toBe(false);
    expect(dimConflict.conflicts[0]).toMatchObject({
      id: 'd2',
      source: 'dimension',
      relatedIds: ['d1'],
    });

    const excessConflict = solver.solve({
      entities: { p1: makePoint('p1', 0, 0) },
      constraints: {
        c1: { id: 'c1', kind: 'fix', entityIds: ['p1'] },
        c2: { id: 'c2', kind: 'horizontal', entityIds: ['p1'] },
      },
      dimensions: {},
    });
    expect(excessConflict.ok).toBe(false);
    expect(excessConflict.status).toBe('over-constrained');

    const missingEntity = solver.solve({
      entities: {},
      constraints: {
        c1: { id: 'c1', kind: 'fix', entityIds: ['missing-pt'] },
      },
      dimensions: {},
    });
    expect(missingEntity.ok).toBe(false);
    expect(missingEntity.conflicts[0]?.id).toBe('c1');
  });

  it('supports forcedConflicts, solveOverride, and createToolSolverFacade', () => {
    const forced = createFakeSolver({
      forcedConflicts: [
        { id: 'c-forced', source: 'constraint', reason: 'Forced test conflict', relatedIds: [] },
      ],
    });
    expect(forced.solve({ entities: {}, constraints: {}, dimensions: {} })).toMatchObject({
      ok: false,
      status: 'over-constrained',
    });

    const doc = createDocument();
    const store = createDocumentStore(doc);
    const planeId = Object.keys(doc.nodes).find((id) => doc.nodes[id]?.kind === 'plane') ?? '';
    const sketch: SketchNode = {
      id: 'sk-1',
      kind: 'sketch',
      name: 'Sketch 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      planeId,
      entities: { p1: makePoint('p1', 0, 0) },
      dimensions: {},
      constraints: {},
    };
    store.dispatch(addNodeCommand(sketch));

    const facade = createToolSolverFacade(createFakeSolver(), () => store.getDocument());
    expect(facade.solveSketch('sk-1')).toEqual({ dof: 2, valid: true });
    expect(facade.solveSketch('missing')).toEqual({ dof: 0, valid: false });
  });
});
