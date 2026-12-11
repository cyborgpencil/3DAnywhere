import { describe, expect, it } from 'vitest';
import { ORGANIZER_BIN_DEFINITION, buildParametricPlan, readOrganizerBinDims } from './index';

describe('Parametric Organizer Bin (flat & rounded bottoms)', () => {
  it('defaults legacy bins without bottomStyle to flat 2-feature extrusion + cut', () => {
    const dims = readOrganizerBinDims({ L: 120, W: 80, H: 35, t_wall: 2.4, t_floor: 2.0 });
    expect(dims.bottomStyle).toBe('flat');

    const res = buildParametricPlan(
      ORGANIZER_BIN_DEFINITION,
      { L: 120, W: 80, H: 35, t_wall: 2.4, t_floor: 2.0, cols: 3, rows: 2, t_div: 1.8 },
      { componentId: 'comp-1' },
    );
    expect(res.valid).toBe(true);
    expect(res.input?.features.map((f) => f.name)).toEqual(['Organizer Bin', 'Bin Pockets Cut']);
    expect(res.summaryLines.some((l) => l.includes('Flat'))).toBe(true);
    expect(res.summaryLines.some((l) => l.includes('Lay flat for 3D print'))).toBe(true);
  });

  it('builds rounded outer bottom loft with flat inner floor when insideFilletRadius is 0', () => {
    const res = buildParametricPlan(
      ORGANIZER_BIN_DEFINITION,
      {
        L: 120,
        W: 80,
        H: 35,
        t_wall: 3.0,
        t_floor: 2.8,
        cols: 2,
        rows: 2,
        t_div: 2.0,
        bottomStyle: 'rounded',
        bottomRadius: 3.0,
        insideFilletRadius: 0,
      },
      { componentId: 'comp-1' },
    );
    expect(res.valid).toBe(true);
    const names = res.input?.features.map((f) => f.name) ?? [];
    expect(names).toEqual(['Bin Rounded Bottom', 'Bin Upper Wall', 'Bin Pockets Cut']);
    const bottomLoft = res.input?.features[0];
    expect(bottomLoft?.kind).toBe('loft');
    expect(bottomLoft?.ruled).toBe(false);
    expect(bottomLoft?.profileSketchIds).toHaveLength(4);
  });

  it('builds rounded outer bottom and per-compartment scoop floor lofts for 3x2 Rounded Scoop preset', () => {
    const scoop = ORGANIZER_BIN_DEFINITION.presets?.find((p) => p.id === 'scoop-3x2');
    expect(scoop).toBeDefined();
    if (!scoop) return;

    const res = buildParametricPlan(ORGANIZER_BIN_DEFINITION, scoop.values, {
      componentId: 'comp-1',
    });
    expect(res.valid).toBe(true);
    const names = res.input?.features.map((f) => f.name) ?? [];
    expect(names.slice(0, 3)).toEqual([
      'Bin Rounded Bottom',
      'Bin Upper Wall',
      'Bin Pockets Upper Cut',
    ]);
    const scoopCuts = names.filter((n) => n.endsWith('Scoop Floor'));
    expect(scoopCuts).toHaveLength(6);
    expect(res.summaryLines.some((l) => l.includes('outer R 3 mm, inside R 5 mm'))).toBe(true);
  });

  it('rejects rounded bottoms that undercut outer wall thickness or violate height/cell bounds', () => {
    const undercut = buildParametricPlan(
      ORGANIZER_BIN_DEFINITION,
      {
        L: 120,
        W: 80,
        H: 35,
        t_wall: 2.0,
        t_floor: 1.5,
        cols: 3,
        rows: 2,
        t_div: 1.8,
        bottomStyle: 'rounded',
        bottomRadius: 12,
        insideFilletRadius: 0,
      },
      { componentId: 'comp-1' },
    );
    expect(undercut.valid).toBe(false);
    expect(undercut.errors.some((e) => e.includes('undercuts outer wall thickness'))).toBe(true);

    const tooTallScoop = buildParametricPlan(
      ORGANIZER_BIN_DEFINITION,
      {
        L: 100,
        W: 80,
        H: 14,
        t_wall: 4.0,
        t_floor: 6.0,
        cols: 2,
        rows: 2,
        t_div: 2.0,
        bottomStyle: 'rounded',
        bottomRadius: 4.0,
        insideFilletRadius: 8.0,
      },
      { componentId: 'comp-1' },
    );
    expect(tooTallScoop.valid).toBe(false);
    expect(tooTallScoop.errors.length).toBeGreaterThan(0);
  });
});
