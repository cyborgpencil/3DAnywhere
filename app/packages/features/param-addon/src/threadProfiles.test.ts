import { afterEach, describe, expect, it } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride } from '@3da/core';
import { BOLT_DEFINITION, NUT_DEFINITION } from './boltDefinition';
import { buildBoltPlan } from './boltPlan';
import { resolveBoltSpec } from './boltTables';
import { buildParametricPlan } from './buildParametricPlan';
import { resolveDefinitionValues } from './builtinDefinitions';
import { buildParametricGhostPreview } from './parametricGhostMesh';
import {
  computeThreadToothProfile,
  findAcmeThreadRow,
  findTrThreadRow,
  resolveAcmeThreadGeometry,
  resolveCustomThreadGeometry,
  resolveTrapezoidalThreadGeometry,
} from './threadProfiles';

function makeMeta(values: Record<string, number | string | boolean>) {
  let seq = 0;
  return {
    instanceId: 'inst-thread-test',
    definitionId: 'bolt',
    name: 'Test Fastener',
    componentId: 'comp-1',
    values,
    idGen: () => {
      seq += 1;
      return `n-${String(seq)}`;
    },
  };
}

describe('Thread Profile Library and Helical Plan Emission', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('resolves ISO 261 extended metric sizes up to M200 including M140x6', () => {
    const m140Fine = resolveBoltSpec({
      system: 'metric',
      metricSize: 'M140',
      threadSeries: 'fine',
      lengthMode: 'custom',
      customLengthMm: 120,
      modelThreads: true,
    });
    expect(m140Fine.dMm).toBe(140);
    expect(m140Fine.pitchMm).toBe(6);
    expect(m140Fine.usesHelicalEngine).toBe(true);

    const m200 = resolveBoltSpec({
      system: 'metric',
      metricSize: 'M200',
      threadSeries: 'coarse',
      modelThreads: true,
    });
    expect(m200.dMm).toBe(200);
    expect(m200.pitchMm).toBe(8);
  });

  it('resolves Unified UNC/UNF sizes past 1/2 inch up to 2 inch', () => {
    const sae1 = resolveBoltSpec({
      system: 'sae',
      saeSize: '1',
      threadSeries: 'coarse',
      modelThreads: true,
    });
    expect(sae1.dMm).toBeCloseTo(25.4, 2);
    expect(sae1.pitchMm).toBeCloseTo(25.4 / 8, 2);
    expect(sae1.usesHelicalEngine).toBe(true);
  });

  it('computes ISO 2904 Tr8x1.5 single-start and 4-start Tr8x8 trapezoidal geometry', () => {
    const tr815 = resolveTrapezoidalThreadGeometry(findTrThreadRow('Tr8x1.5'));
    expect(tr815.flankAngleDeg).toBe(30);
    expect(tr815.pitchMm).toBe(1.5);
    expect(tr815.starts).toBe(1);
    expect(tr815.pitchDiaMm).toBeCloseTo(7.25, 2);
    expect(tr815.screwMinorDiaMm).toBeCloseTo(6.2, 2);
    expect(tr815.nutMajorDiaMm).toBeCloseTo(8.3, 2);
    expect(tr815.nutMinorDiaMm).toBeCloseTo(6.5, 2);

    const tr8x8 = resolveTrapezoidalThreadGeometry(findTrThreadRow('Tr8x8'), undefined, 'left');
    expect(tr8x8.pitchMm).toBe(2);
    expect(tr8x8.starts).toBe(4);
    expect(tr8x8.leadMm).toBe(8);
    expect(tr8x8.hand).toBe('left');
  });

  it('computes ASME B1.5 ACME 29 deg geometry (h=P/2, F=0.3707P)', () => {
    const acme = resolveAcmeThreadGeometry(findAcmeThreadRow('1/2-10'));
    const expectedP = 25.4 / 10;
    expect(acme.flankAngleDeg).toBe(29);
    expect(acme.pitchMm).toBeCloseTo(expectedP, 2);
    expect(acme.pitchDiaMm).toBeCloseTo(12.7 - expectedP * 0.5, 2);
    expect(acme.crestFlatMm).toBeCloseTo(0.3707 * expectedP, 2);
  });

  it('guards custom thread tooth profiles up to 250 mm against self-intersection', () => {
    const custom = resolveCustomThreadGeometry({
      majorDiaMm: 250,
      pitchMm: 10,
      starts: 8,
      hand: 'left',
      flankAngleDeg: 60,
      crestFlatMm: 1.5,
      rootFlatMm: 2.0,
    });
    expect(custom.leadMm).toBe(80);
    const extTooth = computeThreadToothProfile(custom, 'external');
    const intTooth = computeThreadToothProfile(custom, 'internal');
    expect(extTooth.halfRootAxialMm * 2).toBeLessThan(custom.pitchMm * 0.94);
    expect(intTooth.halfRootAxialMm * 2).toBeLessThan(custom.pitchMm * 0.94);

    const invalidPlan = buildBoltPlan(
      { system: 'custom', customMajorDiaMm: 260, customPitchMm: 3, customLengthMm: 40 },
      makeMeta({}),
    );
    expect(invalidPlan.valid).toBe(false);
    expect(invalidPlan.errors[0]).toMatch(/250 mm/);
  });

  it('emits SweepFeature.helix when paramThreadsPlus is enabled and reacts in live cyan ghost', () => {
    setFeatureFlagOverride('paramThreadsPlus', true);
    const trRh = resolveDefinitionValues(BOLT_DEFINITION, {
      system: 'tr',
      trSize: 'Tr8x8',
      threadStarts: 4,
      threadHand: 'right',
      modelThreads: true,
      metricLength: '40',
    });
    const trLh = { ...trRh, threadHand: 'left' };
    const planRh = buildParametricPlan(BOLT_DEFINITION, trRh, { componentId: 'c1' });
    const planLh = buildParametricPlan(BOLT_DEFINITION, trLh, { componentId: 'c1' });
    expect(planRh.valid).toBe(true);
    expect(planLh.valid).toBe(true);
    const helixFeat = planRh.input?.features.find((f) => f.kind === 'sweep' && f.helix);
    expect(helixFeat?.helix?.starts).toBe(4);
    expect(helixFeat?.helix?.pitchMm).toBe(8);
    expect(helixFeat?.helix?.leftHand).toBe(false);

    const ghostRh = buildParametricGhostPreview(planRh.input);
    const ghostLh = buildParametricGhostPreview(planLh.input);
    expect(ghostRh.addTriangles).toBeGreaterThan(100);
    expect(ghostLh.fingerprint).not.toBe(ghostRh.fingerprint);

    const nutPlan = buildParametricPlan(
      NUT_DEFINITION,
      resolveDefinitionValues(NUT_DEFINITION, {
        system: 'acme',
        acmeSize: '1/2-10',
        modelThreads: true,
      }),
      { componentId: 'c1' },
    );
    expect(nutPlan.valid).toBe(true);
    const nutHelix = nutPlan.input?.features.find((f) => f.kind === 'sweep' && f.helix);
    expect(nutHelix?.op).toBe('cut');
  });
});
