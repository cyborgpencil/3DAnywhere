import { describe, expect, it } from 'vitest';
import type { ParametricObjectDefinition } from '@3da/core';
import {
  BUILTIN_PARAMETRIC_DEFINITIONS,
  CASE_WITH_INSERTS_DEFINITION,
  ORGANIZER_BIN_DEFINITION,
  buildParametricPlan,
  evaluateParamExpr,
  exportDefinitionJson,
  findParametricDefinitionById,
  parseDefinitionJson,
} from './index';

describe('parametric expressions, built-ins, and JSON definitions', () => {
  it('safely evaluates arithmetic expressions with min/max/floor/ceil/round and rejects code injection', () => {
    const vars = { L: 110, W: 76, t_wall: 2.4, cols: 3 };
    expect(evaluateParamExpr('(L - 2 * t_wall) / cols', vars)).toBeCloseTo((110 - 4.8) / 3, 5);
    expect(evaluateParamExpr('-L / 2 + min(10, W)', vars)).toBe(-45);
    expect(() => evaluateParamExpr('window.alert(1)', vars)).toThrow();
    expect(() => evaluateParamExpr('L / 0', vars)).toThrow();
    expect(() => evaluateParamExpr('missingVar + 1', vars)).toThrow();
  });

  it('builds valid multi-body flat-plated plan for Parametric Case with Inserts', () => {
    expect(BUILTIN_PARAMETRIC_DEFINITIONS).toHaveLength(19);
    expect(BUILTIN_PARAMETRIC_DEFINITIONS[0]?.id).toBe('bolt');
    expect(BUILTIN_PARAMETRIC_DEFINITIONS[1]?.id).toBe('nut');
    expect(
      findParametricDefinitionById(BUILTIN_PARAMETRIC_DEFINITIONS, 'vevor-hose-adapter-6in')?.id,
    ).toBe('vevor-hose-adapter-6in');
    expect(findParametricDefinitionById(BUILTIN_PARAMETRIC_DEFINITIONS, 'bolt-tool')?.id).toBe(
      'bolt-tool',
    );
    const res = buildParametricPlan(CASE_WITH_INSERTS_DEFINITION, {}, { componentId: 'comp-1' });
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.input?.features).toHaveLength(7);
    expect(res.input?.sketches).toHaveLength(7);
    expect(res.input?.planes).toHaveLength(3);

    const withBolts = buildParametricPlan(
      CASE_WITH_INSERTS_DEFINITION,
      { hardwareBolts: true, boltSize: 'M3' },
      { componentId: 'comp-1' },
    );
    expect(withBolts.valid).toBe(true);
    expect(withBolts.summaryLines[1]).toContain('7 bodies');
    expect(withBolts.input?.features.some((f) => f.name === 'Case Hinge Bolt Head')).toBe(true);
    expect(withBolts.input?.features.some((f) => f.name === 'Case Latch Nut')).toBe(true);
  });

  it('rejects impossible parameter combinations before dispatch', () => {
    const res = buildParametricPlan(
      CASE_WITH_INSERTS_DEFINITION,
      { L: 40, t_wall: 18, cols: 6 },
      { componentId: 'comp-1' },
    );
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThan(0);
    expect(res.input).toBeNull();

    const binBad = buildParametricPlan(
      ORGANIZER_BIN_DEFINITION,
      { H: 5, t_floor: 6 },
      { componentId: 'comp-1' },
    );
    expect(binBad.valid).toBe(false);
  });

  it('evaluates declarative custom JSON templates and validates imported definitions', () => {
    const custom: ParametricObjectDefinition = {
      id: 'custom-mount-plate',
      name: 'Mounting Plate',
      category: 'Hardware',
      description: 'Parametric plate with centered relief pocket.',
      generator: 'declarative',
      fields: [
        { key: 'L', label: 'Length', kind: 'length', defaultValue: 80, min: 20, max: 200 },
        { key: 'W', label: 'Width', kind: 'length', defaultValue: 50, min: 20, max: 200 },
        { key: 'H', label: 'Thickness', kind: 'length', defaultValue: 6, min: 2, max: 40 },
      ],
      ops: [
        {
          name: 'Plate Body',
          op: 'new',
          planeOffsetExpr: '0',
          depthExpr: 'H',
          rects: [{ xExpr: '-L/2', yExpr: '-W/2', wExpr: 'L', hExpr: 'W' }],
        },
        {
          name: 'Center Pocket',
          op: 'cut',
          planeOffsetExpr: 'H',
          negative: true,
          depthExpr: 'H / 2',
          rects: [{ xExpr: '-L/4', yExpr: '-W/4', wExpr: 'L/2', hExpr: 'W/2' }],
        },
      ],
    };

    const json = exportDefinitionJson(custom);
    const parsed = parseDefinitionJson(json);
    const built = buildParametricPlan(parsed, { L: 100, W: 60, H: 8 }, { componentId: 'comp-1' });
    expect(built.valid).toBe(true);
    expect(built.input?.features).toHaveLength(2);
    expect(built.input?.features[1]?.distanceMm).toBe(4);
    expect(() => parseDefinitionJson('{"id":"bad"}')).toThrow();
  });
});
