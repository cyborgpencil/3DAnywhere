import { describe, expect, it } from 'vitest';
import type { SketchNode } from '@3da/core';
import {
  isPointOnMirrorAxis,
  mirrorPointAcrossAxis,
  mirrorPointAcrossLine,
  planSketchMirror,
  type MirrorAxis,
} from './mirrorMath';

function makeNextId(prefix = 'm') {
  let seq = 0;
  return () => {
    seq += 1;
    return `${prefix}-${String(seq)}`;
  };
}

function makeSketch(): SketchNode {
  return {
    id: 'sk-1',
    kind: 'sketch',
    name: 'Sketch 1',
    parentId: 'comp-1',
    visible: true,
    locked: false,
    planeId: 'plane-xy',
    activeLayerId: 'layer-0',
    entities: {
      p1: {
        id: 'p1',
        kind: 'point',
        xMm: 10,
        yMm: 10,
        construction: false,
        layerId: 'layer-custom',
      },
      p2: {
        id: 'p2',
        kind: 'point',
        xMm: 30,
        yMm: 10,
        construction: false,
        layerId: 'layer-custom',
      },
      p3: { id: 'p3', kind: 'point', xMm: 30, yMm: 25, construction: false },
      l1: {
        id: 'l1',
        kind: 'line',
        startPointId: 'p1',
        endPointId: 'p2',
        construction: false,
        layerId: 'layer-custom',
      },
      l2: {
        id: 'l2',
        kind: 'line',
        startPointId: 'p2',
        endPointId: 'p3',
        construction: false,
      },
      ax1: { id: 'ax1', kind: 'point', xMm: 0, yMm: -50, construction: true },
      ax2: { id: 'ax2', kind: 'point', xMm: 0, yMm: 50, construction: true },
      axisLine: {
        id: 'axisLine',
        kind: 'line',
        startPointId: 'ax1',
        endPointId: 'ax2',
        construction: true,
      },
      refPt1: { id: 'refPt1', kind: 'point', xMm: -5, yMm: 5, construction: true, reference: true },
      refPt2: {
        id: 'refPt2',
        kind: 'point',
        xMm: -5,
        yMm: 20,
        construction: true,
        reference: true,
      },
      refLine: {
        id: 'refLine',
        kind: 'line',
        startPointId: 'refPt1',
        endPointId: 'refPt2',
        construction: true,
        reference: true,
      },
    },
    dimensions: {
      dim1: {
        id: 'dim1',
        kind: 'length',
        entityIds: ['l1'],
        value: 20,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 0, y: 4 },
      },
    },
    constraints: {
      c1: { id: 'c1', kind: 'horizontal', entityIds: ['l1'] },
    },
  };
}

describe('mirrorMath', () => {
  it('mirrors points across horizontal, vertical, diagonal, and degenerate lines', () => {
    expect(mirrorPointAcrossLine({ x: 10, y: 15 }, { x: 0, y: 0 }, { x: 0, y: 20 })).toEqual({
      x: -10,
      y: 15,
    });
    expect(mirrorPointAcrossLine({ x: 10, y: 15 }, { x: -5, y: 5 }, { x: 15, y: 5 })).toEqual({
      x: 10,
      y: -5,
    });
    expect(mirrorPointAcrossLine({ x: 4, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 10 })).toEqual({
      x: 0,
      y: 4,
    });
    expect(mirrorPointAcrossLine({ x: 7, y: 9 }, { x: 2, y: 2 }, { x: 2, y: 2 })).toEqual({
      x: 7,
      y: 9,
    });
  });

  it('mirrors points across virtual X and Y axes and detects points on the axis', () => {
    expect(mirrorPointAcrossAxis({ x: 12, y: -5 }, { kind: 'x' })).toEqual({ x: 12, y: 5 });
    expect(mirrorPointAcrossAxis({ x: 12, y: -5 }, { kind: 'y' })).toEqual({ x: -12, y: -5 });
    expect(isPointOnMirrorAxis({ x: 0, y: 42 }, { kind: 'y' })).toBe(true);
    expect(
      isPointOnMirrorAxis(
        { x: 3, y: 3 },
        { kind: 'line', lineId: 'a', startMm: { x: 0, y: 0 }, endMm: { x: 10, y: 10 } },
      ),
    ).toBe(true);
    expect(
      isPointOnMirrorAxis(
        { x: 3, y: 4 },
        { kind: 'line', lineId: 'a', startMm: { x: 0, y: 0 }, endMm: { x: 10, y: 10 } },
      ),
    ).toBe(false);
  });

  it('mirrors lines with shared points, symmetric constraints, and layer preservation', () => {
    const sketch = makeSketch();
    const axis: MirrorAxis = {
      kind: 'line',
      lineId: 'axisLine',
      startMm: { x: 0, y: -50 },
      endMm: { x: 0, y: 50 },
    };
    const plan = planSketchMirror(
      sketch,
      ['l1', 'l2'],
      axis,
      { keepOriginal: true, keepSymmetric: true, construction: false },
      makeNextId('copy'),
    );

    const addedPoints = plan.addEntities.filter((e) => e.kind === 'point');
    const addedLines = plan.addEntities.filter((e) => e.kind === 'line');
    expect(addedPoints).toHaveLength(3);
    expect(addedLines).toHaveLength(2);
    expect(addedPoints[0]).toMatchObject({ xMm: -10, yMm: 10, layerId: 'layer-custom' });
    expect(addedLines[0]).toMatchObject({ layerId: 'layer-custom', construction: false });
    expect(addedLines[0]?.startPointId).toBe(addedPoints[0]?.id);
    expect(addedLines[0]?.endPointId).toBe(addedPoints[1]?.id);
    expect(addedLines[1]?.startPointId).toBe(addedPoints[1]?.id);
    expect(addedLines[1]?.endPointId).toBe(addedPoints[2]?.id);

    expect(plan.addConstraints).toHaveLength(3);
    expect(plan.addConstraints.every((c) => c.kind === 'symmetric')).toBe(true);
    expect(plan.addConstraints.map((c) => c.entityIds[2])).toEqual([
      'axisLine',
      'axisLine',
      'axisLine',
    ]);
    expect(plan.previewSegments).toHaveLength(2);
    expect(plan.previewSegments.every((s) => s.dashed === true)).toBe(true);
  });

  it('skips reference entities and the mirror line itself', () => {
    const sketch = makeSketch();
    const axis: MirrorAxis = {
      kind: 'line',
      lineId: 'axisLine',
      startMm: { x: 0, y: -50 },
      endMm: { x: 0, y: 50 },
    };
    const plan = planSketchMirror(
      sketch,
      ['refLine', 'refPt1', 'axisLine', 'l1'],
      axis,
      { keepOriginal: true, keepSymmetric: true, construction: true },
      makeNextId('c'),
    );

    const addedLines = plan.addEntities.filter((e) => e.kind === 'line');
    expect(addedLines).toHaveLength(1);
    expect(addedLines[0]?.construction).toBe(true);
    expect(addedLines[0]?.reference).toBeUndefined();
    expect(plan.addEntities.filter((e) => e.kind === 'point')).toHaveLength(2);
  });

  it('reuses points lying on the mirror axis without duplicate points or self-symmetric constraints', () => {
    const base = makeSketch();
    const sketch: SketchNode = {
      ...base,
      entities: {
        ...base.entities,
        onAxisPt: { id: 'onAxisPt', kind: 'point', xMm: 0, yMm: 10, construction: false },
        touchLine: {
          id: 'touchLine',
          kind: 'line',
          startPointId: 'onAxisPt',
          endPointId: 'p1',
          construction: false,
        },
      },
    };
    const axis: MirrorAxis = {
      kind: 'line',
      lineId: 'axisLine',
      startMm: { x: 0, y: -50 },
      endMm: { x: 0, y: 50 },
    };
    const plan = planSketchMirror(
      sketch,
      ['touchLine'],
      axis,
      { keepOriginal: true, keepSymmetric: true, construction: false },
      makeNextId('c'),
    );

    expect(plan.addEntities.filter((e) => e.kind === 'point')).toHaveLength(1);
    const copiedLine = plan.addEntities.find((e) => e.kind === 'line');
    expect(copiedLine?.kind === 'line' && copiedLine.startPointId).toBe('onAxisPt');
    expect(plan.addConstraints).toHaveLength(1);
    expect(plan.addConstraints[0]?.entityIds[0]).toBe('p1');
  });

  it('mirrors circles, three-point arcs, and splines', () => {
    const base = makeSketch();
    const sketch: SketchNode = {
      ...base,
      entities: {
        ...base.entities,
        cPt: { id: 'cPt', kind: 'point', xMm: 20, yMm: 0, construction: false },
        cir: {
          id: 'cir',
          kind: 'circle',
          centerPointId: 'cPt',
          diameterMm: 12,
          construction: false,
        },
        aS: { id: 'aS', kind: 'point', xMm: 10, yMm: 0, construction: false },
        aE: { id: 'aE', kind: 'point', xMm: 20, yMm: 10, construction: false },
        aM: { id: 'aM', kind: 'point', xMm: 12.9289, yMm: 7.0711, construction: false },
        arc1: {
          id: 'arc1',
          kind: 'arc',
          startPointId: 'aS',
          endPointId: 'aE',
          midPointId: 'aM',
          construction: false,
        },
        sp1: { id: 'sp1', kind: 'point', xMm: 5, yMm: 2, construction: false },
        sp2: { id: 'sp2', kind: 'point', xMm: 15, yMm: 8, construction: false },
        spline1: {
          id: 'spline1',
          kind: 'spline',
          controlPointIds: ['sp1', 'sp2'],
          construction: false,
        },
      },
    };
    const axis: MirrorAxis = {
      kind: 'line',
      lineId: 'axisLine',
      startMm: { x: 0, y: -50 },
      endMm: { x: 0, y: 50 },
    };
    const plan = planSketchMirror(
      sketch,
      ['cir', 'arc1', 'spline1'],
      axis,
      { keepOriginal: true, keepSymmetric: true, construction: false },
      makeNextId('c'),
    );

    expect(plan.previewCircles).toHaveLength(1);
    expect(plan.previewCircles[0]).toMatchObject({ centerMm: { x: -20, y: 0 }, diameterMm: 12 });
    expect(plan.previewArcs).toHaveLength(1);
    expect(plan.previewArcs[0]?.startMm).toEqual({ x: -10, y: 0 });
    expect(plan.previewArcs[0]?.endMm).toEqual({ x: -20, y: 10 });
    expect(plan.addEntities.some((e) => e.kind === 'spline')).toBe(true);
    expect(plan.addConstraints.some((c) => c.kind === 'equal')).toBe(true);
  });

  it('removes original entities, exclusive points, dimensions, and constraints when keepOriginal is false', () => {
    const sketch = makeSketch();
    const plan = planSketchMirror(
      sketch,
      ['l1'],
      { kind: 'y' },
      { keepOriginal: false, keepSymmetric: true, construction: false },
      makeNextId('c'),
    );

    // p1 is exclusive to l1; p2 is still used by surviving l2 so p2 stays.
    expect(plan.removeEntityIds).toContain('l1');
    expect(plan.removeEntityIds).toContain('p1');
    expect(plan.removeEntityIds).not.toContain('p2');
    expect(plan.removeConstraintIds).toEqual(['c1']);
    expect(plan.removeDimensionIds).toEqual(['dim1']);
    expect(plan.addConstraints).toHaveLength(0);
  });

  it('mirrors an ellipse across the Y axis preserving radii and reflecting angle', () => {
    const base = makeSketch();
    const sketch: SketchNode = {
      ...base,
      entities: {
        ec: { id: 'ec', kind: 'point', xMm: 20, yMm: 10, construction: false },
        el: {
          id: 'el',
          kind: 'ellipse',
          centerPointId: 'ec',
          majorRadiusMm: 15,
          minorRadiusMm: 8,
          angleDeg: 25,
          construction: false,
        },
      },
      constraints: {},
      dimensions: {},
    };
    const plan = planSketchMirror(
      sketch,
      ['el'],
      { kind: 'y' },
      { keepOriginal: true, keepSymmetric: true, construction: false },
      makeNextId('m'),
    );

    const mirroredCenter = plan.addEntities.find((e) => e.kind === 'point');
    const mirroredEllipse = plan.addEntities.find((e) => e.kind === 'ellipse');
    expect(mirroredCenter).toMatchObject({ kind: 'point', xMm: -20, yMm: 10 });
    expect(mirroredEllipse).toMatchObject({
      kind: 'ellipse',
      majorRadiusMm: 15,
      minorRadiusMm: 8,
    });
    if (mirroredEllipse?.kind === 'ellipse') {
      // Reflecting a 25° axis across Y (180° - angle) yields 155° (or equivalent mod 180).
      expect(Math.abs(((mirroredEllipse.angleDeg - 155 + 270) % 180) - 90)).toBeLessThan(1e-6);
    }
    expect(plan.previewSegments.length).toBeGreaterThanOrEqual(1);
    expect(plan.addConstraints).toEqual([]);
  });
});
