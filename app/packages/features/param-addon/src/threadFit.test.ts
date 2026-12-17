import { afterEach, describe, expect, it } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride } from '@3da/core';
import { BOLT_DEFINITION, NUT_DEFINITION } from './boltDefinition';
import { buildBoltPlan } from './boltPlan';
import { resolveBoltSpec } from './boltTables';
import { buildParametricPlan } from './buildParametricPlan';
import { resolveDefinitionValues } from './builtinDefinitions';
import {
  THREAD_FIT_PRESET_CLEARANCE_MM,
  applyThreadFitToGeometry,
  getLargeThreadFitHint,
  resolveThreadFit,
} from './threadFit';
import { resolveIsoThreadGeometry } from './threadProfiles';

function makeMeta(values: Record<string, number | string | boolean>) {
  let seq = 0;
  return {
    instanceId: 'inst-fit-test',
    definitionId: 'bolt',
    name: 'Test Fit Fastener',
    componentId: 'comp-1',
    values,
    idGen: () => {
      seq += 1;
      return `nf-${String(seq)}`;
    },
  };
}

describe('Shared Thread Fit & Clearance Block (threadFit)', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('preserves legacy nutClearanceMm behavior when paramThreadsPlus is OFF', () => {
    setFeatureFlagOverride('paramThreadsPlus', false);
    const m6Legacy = resolveBoltSpec({
      system: 'metric',
      metricSize: 'M6',
      nutClearanceMm: 0.35,
    });
    expect(m6Legacy.threadFit.legacyMode).toBe(true);
    expect(m6Legacy.nutClearanceMm).toBe(0.35);
    expect(m6Legacy.threadProfile.majorDiaMm).toBe(6);
    expect(m6Legacy.threadProfile.nutMajorDiaMm).toBe(6.35);
  });

  it('applies Tight, Snug, Standard, Loose, Very loose, and Custom presets on both Bolt and Nut', () => {
    setFeatureFlagOverride('paramThreadsPlus', true);
    const baseIso = resolveIsoThreadGeometry(10, 1.5, 1, 'right', 0);

    const expected = [
      ['tight', 0.1],
      ['snug', 0.15],
      ['standard', 0.2],
      ['loose', 0.3],
      ['very-loose', 0.4],
    ] as const;

    for (const [preset, gap] of expected) {
      expect(THREAD_FIT_PRESET_CLEARANCE_MM[preset]).toBe(gap);
      const spec = resolveBoltSpec({
        system: 'metric',
        metricSize: 'M10',
        threadSeries: 'coarse',
        fitPreset: preset,
        fitMatesWithMetal: false,
        fitCrestTruncationMm: 0.1,
        fitRootClearanceMm: 0.1,
      });
      const half = gap * 0.5;
      expect(spec.threadFit.legacyMode).toBe(false);
      expect(spec.threadFit.radialClearanceMm).toBe(gap);
      expect(spec.threadProfile.majorDiaMm).toBeCloseTo(baseIso.majorDiaMm - 2 * half - 0.2, 3);
      expect(spec.threadProfile.screwMinorDiaMm).toBeCloseTo(
        baseIso.screwMinorDiaMm - 2 * half - 0.2,
        3,
      );
      expect(spec.threadProfile.nutMajorDiaMm).toBeCloseTo(baseIso.majorDiaMm + 2 * half + 0.2, 3);
      expect(spec.threadProfile.nutMinorDiaMm).toBeCloseTo(
        baseIso.screwMinorDiaMm + 2 * half + 0.2,
        3,
      );
    }

    const customSpec = resolveBoltSpec({
      system: 'metric',
      metricSize: 'M10',
      fitPreset: 'custom',
      fitRadialClearanceMm: 0.5,
      fitCrestTruncationMm: 0,
      fitRootClearanceMm: 0,
    });
    expect(customSpec.threadProfile.majorDiaMm).toBeCloseTo(9.5, 3);
    expect(customSpec.threadProfile.nutMajorDiaMm).toBeCloseTo(10.5, 3);
  });

  it('splits 50/50 by default vs puts 100% clearance on printed side with Mates with metal', () => {
    const baseIso = resolveIsoThreadGeometry(10, 1.5, 1, 'right', 0);
    const splitFit = resolveThreadFit(
      {
        fitPreset: 'loose',
        fitMatesWithMetal: false,
        fitCrestTruncationMm: 0,
        fitRootClearanceMm: 0,
      },
      true,
    );
    const metalFit = resolveThreadFit(
      {
        fitPreset: 'loose',
        fitMatesWithMetal: true,
        fitCrestTruncationMm: 0,
        fitRootClearanceMm: 0,
      },
      true,
    );
    const geomSplit = applyThreadFitToGeometry(baseIso, splitFit);
    const geomMetal = applyThreadFitToGeometry(baseIso, metalFit);
    expect(geomSplit.majorDiaMm).toBeCloseTo(9.7, 3);
    expect(geomSplit.nutMajorDiaMm).toBeCloseTo(10.3, 3);
    expect(geomMetal.majorDiaMm).toBeCloseTo(9.4, 3);
    expect(geomMetal.nutMajorDiaMm).toBeCloseTo(10.6, 3);
  });

  it('toggles first-turn chamfer and emits >60 mm Loose-fit warning when appropriate', () => {
    setFeatureFlagOverride('paramThreadsPlus', true);
    const noChamferBolt = buildBoltPlan(
      {
        system: 'metric',
        metricSize: 'M10',
        modelThreads: true,
        enableChamfer: true,
        fitFirstTurnChamfer: false,
      },
      makeMeta({}),
    );
    expect(noChamferBolt.valid).toBe(true);
    expect(noChamferBolt.input?.features.some((f) => f.name.includes('Tip Chamfer'))).toBe(false);

    const noChamferNut = buildParametricPlan(
      NUT_DEFINITION,
      resolveDefinitionValues(NUT_DEFINITION, {
        metricSize: 'M10',
        modelThreads: true,
        enableChamfer: true,
        fitFirstTurnChamfer: false,
      }),
      { componentId: 'c1' },
    );
    expect(noChamferNut.valid).toBe(true);
    expect(noChamferNut.input?.features.some((f) => f.name.includes('Entry Chamfer'))).toBe(false);

    const stdLargePlan = buildParametricPlan(
      BOLT_DEFINITION,
      resolveDefinitionValues(BOLT_DEFINITION, {
        metricSize: 'M140',
        threadSeries: 'fine',
        fitPreset: 'standard',
        lengthMode: 'custom',
        customLengthMm: 120,
      }),
      { componentId: 'c1' },
    );
    expect(stdLargePlan.warnings.length).toBe(1);
    expect(stdLargePlan.warnings[0]).toContain('Loose');

    const looseLargePlan = buildParametricPlan(
      BOLT_DEFINITION,
      resolveDefinitionValues(BOLT_DEFINITION, {
        metricSize: 'M140',
        threadSeries: 'fine',
        fitPreset: 'loose',
        lengthMode: 'custom',
        customLengthMm: 120,
      }),
      { componentId: 'c1' },
    );
    expect(looseLargePlan.warnings).toEqual([]);
    expect(getLargeThreadFitHint(64, resolveThreadFit({ fitPreset: 'snug' }, true))).toContain(
      'Loose',
    );
  });
});
