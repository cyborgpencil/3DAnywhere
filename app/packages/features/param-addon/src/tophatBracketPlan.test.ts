import { describe, expect, it } from 'vitest';
import {
  BUILTIN_PARAMETRIC_DEFINITIONS,
  TOPHAT_BRACKET_DEFINITION,
  buildParametricPlan,
  computeTophatGeometry,
  findParametricDefinitionById,
  readTophatDims,
  resolveTophatBoreThread,
  validateTophatDims,
} from './index';

const base = { componentId: 'comp-1' };

function plan(overrides: Record<string, number | string | boolean> = {}) {
  return buildParametricPlan(TOPHAT_BRACKET_DEFINITION, overrides, base);
}

describe('Tophat Bracket definition', () => {
  it('registers as a builtin Brackets definition with five presets', () => {
    expect(findParametricDefinitionById(BUILTIN_PARAMETRIC_DEFINITIONS, 'tophat-bracket')?.id).toBe(
      'tophat-bracket',
    );
    expect(TOPHAT_BRACKET_DEFINITION.category).toBe('Brackets');
    expect(TOPHAT_BRACKET_DEFINITION.presets?.map((p) => p.id)).toEqual([
      'tophat-npt-1-1-2',
      'tophat-npt-3-4',
      'tophat-npt-1-2',
      'tophat-mini-1in',
      'tophat-x1c-max',
    ]);
  });

  it('every preset builds a valid plan with one body', () => {
    for (const preset of TOPHAT_BRACKET_DEFINITION.presets ?? []) {
      const res = plan(preset.values);
      expect(res.errors, preset.id).toEqual([]);
      expect(res.valid, preset.id).toBe(true);
      expect(res.summaryLines).toHaveLength(2);
    }
  });

  it('default is the 1-1/2in black pipe NPT flange (114.3 mm, 91.4 BCD, 62 mm hub)', () => {
    const d = readTophatDims({});
    expect(d.bottomDiameter).toBe(114.3);
    expect(d.bottomBoltCircle).toBe(91.4);
    expect(d.topOuterDiameter).toBe(62);
    expect(d.topHeight).toBe(18);
    expect(d.boreNptSize).toBe('1-1/2');
    const g = computeTophatGeometry(d);
    expect(g.zTotal).toBe(30);
    expect(g.boltRadius).toBeCloseTo(45.7, 3);
    expect(g.bore.thread?.geom.pitchMm).toBeCloseTo(2.209, 3);
    expect(g.bore.rTop).toBeGreaterThan(g.bore.rBottom);
  });

  it('models NPT, Metric and UNC bore threads with the 0.25 mm print clearance', () => {
    const npt = resolveTophatBoreThread(readTophatDims({}));
    expect(npt.geom.radialClearanceMm).toBe(0.25);
    expect(npt.taperPerLength).toBeCloseTo(1 / 16, 6);
    const metric = resolveTophatBoreThread(
      readTophatDims({ boreThreadStandard: 'metric', boreMetricSize: 'M24' }),
    );
    expect(metric.geom.majorDiaMm).toBe(24);
    expect(metric.geom.pitchMm).toBe(3);
    const unc = resolveTophatBoreThread(
      readTophatDims({ boreThreadStandard: 'unc', boreUncSize: '3/4-10' }),
    );
    expect(unc.geom.majorDiaMm).toBeCloseTo(19.05, 3);
    expect(unc.geom.pitchMm).toBeCloseTo(2.54, 3);
  });

  it('auto-clamps the bolt circle inside the flange land', () => {
    const g = computeTophatGeometry(readTophatDims({ bottomBoltCircle: 200 }));
    expect(g.boltRadius).toBeLessThan(57.15 - 8);
    const res = plan({ bottomBoltCircle: 200 });
    expect(res.valid).toBe(true);
    expect(res.warnings.join(' ')).toContain('moved to a');
    const auto = computeTophatGeometry(readTophatDims({ bottomBoltCircle: 0 }));
    expect(auto.boltRadius).toBeCloseTo((31 + 57.15) / 2, 1);
  });

  it('rejects hubs or bores that cannot fit and flanges that are too narrow for the holes', () => {
    expect(validateTophatDims(readTophatDims({ topOuterDiameter: 110 }))[0]).toContain(
      'top is too wide',
    );
    expect(validateTophatDims(readTophatDims({ topOuterDiameter: 46 })).join(' ')).toContain(
      'inside bore is too big',
    );
    expect(
      validateTophatDims(readTophatDims({ bottomDiameter: 70, topOuterDiameter: 62 })).length,
    ).toBeGreaterThan(0);
    expect(plan({ boreThrough: 'blind', boreFloor: 1 }).valid).toBe(false);
    expect(plan({ topSideHoleHeight: 17 }).valid).toBe(false);
  });

  it('warns when the flange exceeds the 256 mm Bambu X1C plate', () => {
    const res = plan({
      ...(TOPHAT_BRACKET_DEFINITION.presets?.[4]?.values ?? {}),
      bottomDiameter: 280,
    });
    expect(res.valid).toBe(true);
    expect(res.warnings.join(' ')).toContain('256');
  });

  it('emits independent Z-axis and radial side hole features', () => {
    const res = plan();
    const names = res.input?.features.map((f) => f.name) ?? [];
    expect(names.filter((n) => n.startsWith('Z Hole'))).toHaveLength(4);
    expect(names.filter((n) => n.startsWith('Side Hole'))).toHaveLength(2);
    expect(names).toContain('Bore Helical Thread');
    const none = plan({ bottomHoleType: 'none', topSideHoleType: 'none', boreMode: 'smooth' });
    const noneNames = none.input?.features.map((f) => f.name) ?? [];
    expect(noneNames).toEqual(['Tophat Body']);
    const threadedSide = plan({ topSideHoleType: 'threaded', topSideHoleCount: 3 });
    const tn = threadedSide.input?.features.map((f) => f.name) ?? [];
    expect(tn.filter((n) => n.endsWith('Thread'))).toHaveLength(4);
  });

  it('uses a flange extrude + hub + bore cut for square flanges', () => {
    const res = plan({ bottomShape: 'rounded-square' });
    const names = res.input?.features.map((f) => f.name) ?? [];
    expect(names.slice(0, 3)).toEqual(['Bottom Flange', 'Top Hub', 'Inside Bore']);
  });

  it('shows type-specific fields only for the active hole type', () => {
    const csk = TOPHAT_BRACKET_DEFINITION.fields.find((f) => f.key === 'bottomCskDia');
    expect(csk?.showWhen).toEqual({ key: 'bottomHoleType', in: ['countersunk'] });
    const thread = TOPHAT_BRACKET_DEFINITION.fields.find((f) => f.key === 'topSideThread');
    expect(thread?.showWhen).toEqual({ key: 'topSideHoleType', in: ['threaded'] });
  });
});
