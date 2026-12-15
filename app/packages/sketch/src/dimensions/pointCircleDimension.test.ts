import { createDocument, createDocumentStore, getSketchNode } from '@3da/core';
import { describe, expect, it } from 'vitest';
import {
  computeDimensionGeometry,
  createToolSolverFacade,
  initPlanegcsSolver,
  measureDimensionValue,
} from '../index';

describe('point-circle rim distance solver & geometry', () => {
  it('computes linear rim leader geometry and solves driving p2cdistance inside and outside reference circles', async () => {
    const solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
    try {
      const doc = createDocument();
      const store = createDocumentStore(doc);
      const planeId = Object.keys(doc.nodes).find((id) => doc.nodes[id]?.kind === 'plane') ?? '';
      const sk = {
        id: 'sk-p2c',
        kind: 'sketch' as const,
        name: 'Sketch 1',
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        planeId,
        entities: {
          rc: {
            id: 'rc',
            kind: 'point' as const,
            xMm: 0,
            yMm: 0,
            construction: false,
            reference: true,
          },
          rCir: {
            id: 'rCir',
            kind: 'circle' as const,
            centerPointId: 'rc',
            diameterMm: 30,
            construction: false,
            reference: true,
          },
          pIn: { id: 'pIn', kind: 'point' as const, xMm: 7, yMm: 0, construction: false },
          pOut: { id: 'pOut', kind: 'point' as const, xMm: 22, yMm: 0, construction: false },
        },
        constraints: {},
        dimensions: {
          dIn: {
            id: 'dIn',
            kind: 'distance' as const,
            entityIds: ['pIn', 'rCir'],
            value: 6,
            locked: true,
            reference: false,
            labelOffsetMm: { x: 0, y: 0 },
          },
          dOut: {
            id: 'dOut',
            kind: 'distance' as const,
            entityIds: ['rCir', 'pOut'],
            value: 5,
            locked: true,
            reference: false,
            labelOffsetMm: { x: 0, y: 0 },
          },
        },
      };
      const geomIn = computeDimensionGeometry(sk, sk.dimensions.dIn);
      expect(geomIn?.kind).toBe('linear');
      if (geomIn?.kind === 'linear') {
        expect(geomIn.ext1StartMm).toEqual({ x: 7, y: 0 });
        expect(geomIn.ext2StartMm).toEqual({ x: 15, y: 0 });
      }
      expect(measureDimensionValue(sk, sk.dimensions.dIn)).toBeCloseTo(8, 3);
      expect(measureDimensionValue(sk, sk.dimensions.dOut)).toBeCloseTo(7, 3);

      const facade = createToolSolverFacade(solver, () => store.getDocument());
      const res = facade.solveInput?.(sk);
      expect(res?.ok).toBe(true);
      expect(res?.conflictingIds).toEqual([]);
      expect(res?.positions.pIn?.x).toBeCloseTo(9, 2);
      expect(res?.positions.pOut?.x).toBeCloseTo(20, 2);
      expect(res?.circleDiameters?.rCir ?? 30).toBeCloseTo(30, 2);
      expect(
        measureDimensionValue(sk, sk.dimensions.dIn, res?.positions, res?.circleDiameters),
      ).toBeCloseTo(6, 2);
      expect(
        measureDimensionValue(sk, sk.dimensions.dOut, res?.positions, res?.circleDiameters),
      ).toBeCloseTo(5, 2);
      expect(getSketchNode(doc, 'sk-p2c')).toBeUndefined();
    } finally {
      solver.dispose();
    }
  });
});
