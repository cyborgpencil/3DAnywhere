import { defaultUnitSettings, type SketchNode } from '@3da/core';
import { describe, expect, it } from 'vitest';
import { computeConstraintIconPlacements } from '../constraints/placement';
import {
  CONSTRAINT_DEFINITIONS,
  buildConstraintsForSelection,
  formatConstraintDescription,
  getApplicableConstraintKinds,
} from '../constraints/rules';
import {
  computeDimensionGeometry,
  formatDimensionDisplayValue,
  formatDimensionLabelText,
} from '../dimensions/placement';
import { getEntityDisplayName, pickSketchEntity } from '../geometry/picking';
import { detectSketchProfiles } from '../loops/detectLoops';

function sampleSketch(): SketchNode {
  return {
    id: 'sk-1',
    kind: 'sketch',
    name: 'Sketch 1',
    parentId: 'comp-1',
    visible: true,
    locked: false,
    planeId: 'pl-xy',
    entities: {
      p1: { id: 'p1', kind: 'point', xMm: 0, yMm: 0, construction: false },
      p2: { id: 'p2', kind: 'point', xMm: 60, yMm: 0, construction: false },
      p3: { id: 'p3', kind: 'point', xMm: 60, yMm: 40, construction: false },
      p4: { id: 'p4', kind: 'point', xMm: 0, yMm: 40, construction: false },
      l1: { id: 'l1', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
      l2: { id: 'l2', kind: 'line', startPointId: 'p2', endPointId: 'p3', construction: false },
      l3: { id: 'l3', kind: 'line', startPointId: 'p3', endPointId: 'p4', construction: false },
      c1: { id: 'c1', kind: 'circle', centerPointId: 'p1', diameterMm: 30, construction: false },
    },
    dimensions: {},
    constraints: {
      ch: { id: 'ch', kind: 'horizontal', entityIds: ['l1'] },
      cv: { id: 'cv', kind: 'vertical', entityIds: ['l2'] },
      cf: { id: 'cf', kind: 'fix', entityIds: ['p1'] },
    },
  };
}

describe('constraints rules, icons, picking, and dimension placement', () => {
  it('validates 11 constraints, picks, unit formats, placements, and coincident closed loop', () => {
    const sketch = sampleSketch();
    expect(CONSTRAINT_DEFINITIONS).toHaveLength(11);

    const twoLines = getApplicableConstraintKinds(sketch, ['l1', 'l3']);
    expect([...twoLines].sort()).toEqual([
      'equal',
      'fix',
      'horizontal',
      'parallel',
      'perpendicular',
      'vertical',
    ]);

    const pointAndLine = getApplicableConstraintKinds(sketch, ['p4', 'l1']);
    expect([...pointAndLine].sort()).toEqual(['coincident', 'fix', 'midpoint']);

    const twoPoints = getApplicableConstraintKinds(sketch, ['p1', 'p2']);
    expect([...twoPoints].sort()).toEqual(['coincident', 'fix', 'horizontal', 'vertical']);

    const lineAndCircle = getApplicableConstraintKinds(sketch, ['l1', 'c1']);
    expect([...lineAndCircle].sort()).toEqual(['fix', 'tangent']);

    const threeSym = getApplicableConstraintKinds(sketch, ['p1', 'p2', 'l2']);
    expect(threeSym.has('symmetric')).toBe(true);

    let seq = 0;
    const built = buildConstraintsForSelection(sketch, 'horizontal', ['l1', 'l3'], () => {
      seq += 1;
      return `c-${String(seq)}`;
    });
    expect(built).toHaveLength(2);
    const firstBuilt = built[0];
    if (!firstBuilt) throw new Error('Expected built constraint');
    expect(formatConstraintDescription(sketch, firstBuilt)).toBe('Horizontal · Line 1');

    expect(pickSketchEntity(sketch, { x: 0.5, y: 0.5 }, 4).entityId).toBe('p1');
    expect(pickSketchEntity(sketch, { x: 30, y: 1 }, 4).entityId).toBe('l1');
    expect(pickSketchEntity(sketch, { x: 15, y: 0 }, 4).entityId).toBe('l1');
    expect(pickSketchEntity(sketch, { x: 0, y: -15 }, 4).entityId).toBe('c1');
    expect(getEntityDisplayName(sketch, 'p1')).toBe('Node 1');
    expect(getEntityDisplayName(sketch, 'l3')).toBe('Line 3');
    expect(getEntityDisplayName(sketch, 'c1')).toBe('Circle 1');

    const mm = defaultUnitSettings('mm');
    const inches = defaultUnitSettings('in');

    expect(formatDimensionDisplayValue('length', 25.4, mm)).toBe('25.40');
    expect(formatDimensionDisplayValue('length', 25.4, inches)).toBe('1.000');
    expect(formatDimensionDisplayValue('angle', 120, inches)).toBe('120.00°');
    expect(formatDimensionLabelText('angle', 45, inches, false)).toBe('∠ 45.00°');
    expect(formatDimensionLabelText('length', 60, mm, true)).toBe('(60.00)');
    expect(formatDimensionLabelText('diameter', 30, mm, false)).toBe('Ø 30.00');
    expect(formatDimensionLabelText('distance-x', 25, mm, false)).toBe('X 25.00');

    const geom = computeDimensionGeometry(sketch, {
      kind: 'length',
      entityIds: ['l1'],
      labelOffsetMm: { x: 30, y: 0 },
    });
    expect(geom?.kind).toBe('linear');
    expect(geom?.labelPosMm.y).toBe(-8);

    const icons = computeConstraintIconPlacements(sketch, 4);
    expect(icons).toHaveLength(3);
    expect(icons.map((i) => i.glyph)).toEqual(['H', 'V', '⊗']);

    const coincSketch: SketchNode = {
      id: 'sk-coinc',
      kind: 'sketch',
      name: 'Sketch 1',
      parentId: 'comp-1',
      visible: true,
      locked: false,
      planeId: 'pl-xy',
      entities: {
        p1: { id: 'p1', kind: 'point', xMm: 0, yMm: 0, construction: false },
        p2: { id: 'p2', kind: 'point', xMm: 40, yMm: 0, construction: false },
        p3: { id: 'p3', kind: 'point', xMm: 40, yMm: 30, construction: false },
        p4: { id: 'p4', kind: 'point', xMm: 0, yMm: 0, construction: false },
        l1: { id: 'l1', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
        l2: { id: 'l2', kind: 'line', startPointId: 'p2', endPointId: 'p3', construction: false },
        l3: { id: 'l3', kind: 'line', startPointId: 'p3', endPointId: 'p4', construction: false },
      },
      dimensions: {},
      constraints: {
        c1: { id: 'c1', kind: 'coincident', entityIds: ['p1', 'p4'] },
      },
    };
    const analysis = detectSketchProfiles(coincSketch);
    expect(analysis.profiles).toHaveLength(1);
    expect(analysis.openEndPointIds).toHaveLength(0);
  });

  it('picks a 0.250 in edge at its middle instead of an endpoint', () => {
    const lengthMm = 0.25 * 25.4;
    const sketch: SketchNode = {
      id: 'sk-short',
      kind: 'sketch',
      name: 'Sketch 1',
      parentId: 'comp-1',
      visible: true,
      locked: false,
      planeId: 'pl-xy',
      entities: {
        p1: { id: 'p1', kind: 'point', xMm: 0, yMm: 0, construction: false },
        p2: { id: 'p2', kind: 'point', xMm: lengthMm, yMm: 0, construction: false },
        l1: { id: 'l1', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
      },
      dimensions: {},
      constraints: {},
    };
    const scale = 4;
    expect(pickSketchEntity(sketch, { x: lengthMm / 2, y: 0 }, scale).entityId).toBe('l1');
    expect(pickSketchEntity(sketch, { x: 0, y: 0 }, scale).entityId).toBe('p1');
    expect(pickSketchEntity(sketch, { x: 0.5, y: 0.5 }, scale).entityId).toBe('p1');
  });

  it('offsets a vertical glyph clear of a 0.250 in dimension label', () => {
    const lengthMm = 0.25 * 25.4;
    const sketch: SketchNode = {
      id: 'sk-short',
      kind: 'sketch',
      name: 'Sketch 1',
      parentId: 'comp-1',
      visible: true,
      locked: false,
      planeId: 'pl-xy',
      entities: {
        p1: { id: 'p1', kind: 'point', xMm: 0, yMm: 0, construction: false },
        p2: { id: 'p2', kind: 'point', xMm: 0, yMm: lengthMm, construction: false },
        l1: { id: 'l1', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
      },
      dimensions: {
        d1: {
          id: 'd1',
          kind: 'length',
          entityIds: ['l1'],
          value: lengthMm,
          locked: true,
          reference: false,
          labelOffsetMm: { x: 0, y: lengthMm / 2 },
        },
      },
      constraints: { cv: { id: 'cv', kind: 'vertical', entityIds: ['l1'] } },
    };
    const scale = 4;
    const glyph = computeConstraintIconPlacements(sketch, scale)[0];
    const dim = sketch.dimensions.d1;
    const geom = dim ? computeDimensionGeometry(sketch, dim) : null;
    if (!glyph || !geom) throw new Error('expected a glyph and a dimension label');
    const lx = geom.labelPosMm.x * scale;
    const ly = -geom.labelPosMm.y * scale;
    const gx = glyph.anchorMm.x * scale + glyph.offsetPx.x;
    const gy = -glyph.anchorMm.y * scale + glyph.offsetPx.y;
    const rawX = glyph.anchorMm.x * scale - 16;
    const rawY = -glyph.anchorMm.y * scale;
    const overlaps = (x: number, y: number): boolean =>
      Math.abs(x - lx) < 54 && Math.abs(y - ly) < 30;
    expect(overlaps(rawX, rawY)).toBe(true);
    expect(overlaps(gx, gy)).toBe(false);
  });
});
