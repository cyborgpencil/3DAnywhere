import { afterEach, describe, expect, it } from 'vitest';
import { resetFeatureFlags, setFeatureFlagOverride } from '@3da/core';
import { BOLT_DEFINITION, NUT_DEFINITION } from './boltDefinition';
import { resolveBoltSpec } from './boltTables';
import { buildParametricPlan } from './buildParametricPlan';
import { buildParametricGhostPreview } from './parametricGhostMesh';

function makeIdGen(): () => string {
  let seq = 0;
  return () => `tr-${String(++seq)}`;
}

describe('Threaded rod, bolt without head, matching lead-screw nuts & ISO extrapolation', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('extrapolates ISO 4014/4032 large fastener sizes (M80..M200 and Custom) using 1.5d AF / 0.625d headH / 0.8d nutH', () => {
    setFeatureFlagOverride('paramThreadsPlus', true);
    const m140Bolt = resolveBoltSpec({
      partMode: 'bolt-only',
      system: 'metric',
      metricSize: 'M140',
      threadSeries: 'fine',
      headStyle: 'hex',
      lengthMode: 'custom',
      customLengthMm: 155,
      fitPreset: 'loose',
      modelThreads: true,
    });
    expect(m140Bolt.dMm).toBe(140);
    expect(m140Bolt.pitchMm).toBe(6);
    expect(m140Bolt.head.hexAF).toBe(210);
    expect(m140Bolt.head.headH).toBe(87.5);
    expect(m140Bolt.head.headD).toBeCloseTo(242.487, 2);
    expect(m140Bolt.nutAFMm).toBe(210);
    expect(m140Bolt.nutHMm).toBe(112);

    const plan = buildParametricPlan(
      BOLT_DEFINITION,
      {
        partMode: 'bolt-only',
        system: 'metric',
        metricSize: 'M140',
        threadSeries: 'fine',
        headStyle: 'hex',
        lengthMode: 'custom',
        customLengthMm: 155,
        fitPreset: 'loose',
        modelThreads: true,
      },
      { componentId: 'c1', instanceId: 'i1', idGen: makeIdGen() },
    );
    expect(plan.valid).toBe(true);
    expect(plan.summaryLines.join('\n')).toContain('Overall Z 242.5 mm');

    const nutPlan = buildParametricPlan(
      NUT_DEFINITION,
      {
        system: 'metric',
        metricSize: 'M140',
        threadSeries: 'fine',
        nutStyle: 'hex',
        fitPreset: 'loose',
        modelThreads: true,
      },
      { componentId: 'c1', instanceId: 'i2', idGen: makeIdGen() },
    );
    expect(nutPlan.valid).toBe(true);
    expect(nutPlan.summaryLines.join('\n')).toContain('AF 210 mm · Height 112 mm');

    const custom140 = resolveBoltSpec({
      system: 'custom',
      customMajorDiaMm: 140,
      customPitchMm: 6,
      nutStyle: 'hex',
    });
    expect(custom140.head.hexAF).toBe(210);
    expect(custom140.head.headH).toBe(87.5);
    expect(custom140.nutAFMm).toBe(210);
    expect(custom140.nutHMm).toBe(112);
  });

  it('builds headless Threaded rod and Bolt without head with both-end chamfers and optional unthreaded ends', () => {
    setFeatureFlagOverride('paramThreadsPlus', true);
    const rodPlan = buildParametricPlan(
      BOLT_DEFINITION,
      {
        partMode: 'threaded-rod',
        system: 'metric',
        metricSize: 'M140',
        threadSeries: 'fine',
        fitPreset: 'loose',
        lengthMode: 'custom',
        customLengthMm: 245,
        rodUnthreadedStartMm: 0,
        rodUnthreadedEndMm: 0,
        modelThreads: true,
        enableChamfer: true,
        chamferMode: 'standard',
      },
      { componentId: 'c1', instanceId: 'r1', idGen: makeIdGen() },
    );
    expect(rodPlan.valid).toBe(true);
    expect(rodPlan.summaryLines.join('\n')).toContain('Length 245 mm');
    const ops = rodPlan.input?.features.map((f) => f.name) ?? [];
    const helixFeat = rodPlan.input?.features.find((f) => f.helix);
    expect(helixFeat?.helix?.startChamferMm).toBeGreaterThan(0.5);
    expect(helixFeat?.helix?.endChamferMm).toBeGreaterThan(0.5);
    expect(ops.some((n) => n.includes('Helical Thread'))).toBe(true);
    expect(ops.some((n) => n.includes('Hex Head'))).toBe(false);

    const journalPlan = buildParametricPlan(
      BOLT_DEFINITION,
      {
        partMode: 'bolt-no-head',
        system: 'tr',
        trSize: 'Tr8x8',
        threadStarts: 4,
        lengthMode: 'standard',
        metricLength: '60',
        rodUnthreadedStartMm: 10,
        rodUnthreadedEndMm: 12,
        modelThreads: true,
        enableChamfer: true,
      },
      { componentId: 'c1', instanceId: 'r2', idGen: makeIdGen() },
    );
    expect(journalPlan.valid).toBe(true);
    const jOps = journalPlan.input?.features.map((f) => f.name) ?? [];
    expect(jOps.some((n) => n.includes('Bottom Unthreaded'))).toBe(true);
    expect(jOps.some((n) => n.includes('Top Unthreaded'))).toBe(true);
    expect(jOps.some((n) => n.includes('Helical Thread'))).toBe(true);

    const invalid = buildParametricPlan(
      BOLT_DEFINITION,
      {
        partMode: 'threaded-rod',
        system: 'metric',
        metricSize: 'M10',
        lengthMode: 'custom',
        customLengthMm: 25,
        rodUnthreadedStartMm: 15,
        rodUnthreadedEndMm: 12,
      },
      { componentId: 'c1', instanceId: 'r3', idGen: makeIdGen() },
    );
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.join(' ')).toContain('unthreaded rod ends');
  });

  it('builds round and 4-hole flanged lead-screw nuts sized 1.5x..2.0x diameter and distinct ghosts', () => {
    setFeatureFlagOverride('paramThreadsPlus', true);
    const spec175 = resolveBoltSpec({
      system: 'tr',
      trSize: 'Tr8x8',
      threadStarts: 4,
      nutStyle: 'leadscrew-flange',
      leadscrewNutLengthRatio: '1.75',
    });
    expect(spec175.nutHMm).toBe(14);

    const spec200 = resolveBoltSpec({
      system: 'acme',
      acmeSize: '1/2-10',
      nutStyle: 'leadscrew-round',
      leadscrewNutLengthRatio: '2',
    });
    expect(spec200.nutHMm).toBeCloseTo(25.4, 1);

    const comboPlan = buildParametricPlan(
      BOLT_DEFINITION,
      {
        partMode: 'rod-and-nut',
        system: 'tr',
        trSize: 'Tr8x8',
        threadStarts: 4,
        lengthMode: 'standard',
        metricLength: '50',
        nutStyle: 'leadscrew-flange',
        leadscrewNutLengthRatio: '1.75',
        modelThreads: true,
        enableChamfer: true,
      },
      { componentId: 'c1', instanceId: 'p1', idGen: makeIdGen() },
    );
    expect(comboPlan.valid).toBe(true);
    expect(comboPlan.summaryLines.join('\n')).toContain(
      '2 bodies (Threaded Rod + Flanged Lead Nut)',
    );
    expect(
      comboPlan.input?.features.some((f) => f.name.includes('Mounting Holes') && f.op === 'cut'),
    ).toBe(true);

    const roundPlan = buildParametricPlan(
      BOLT_DEFINITION,
      {
        partMode: 'rod-and-nut',
        system: 'tr',
        trSize: 'Tr8x8',
        threadStarts: 4,
        lengthMode: 'standard',
        metricLength: '50',
        nutStyle: 'leadscrew-round',
        leadscrewNutLengthRatio: '1.75',
        modelThreads: true,
        enableChamfer: true,
      },
      { componentId: 'c1', instanceId: 'p2', idGen: makeIdGen() },
    );
    expect(roundPlan.valid).toBe(true);
    if (!roundPlan.input || !comboPlan.input) {
      throw new Error('Expected valid rod-and-nut inputs');
    }
    const ghostRound = buildParametricGhostPreview(roundPlan.input);
    const ghostFlange = buildParametricGhostPreview(comboPlan.input);
    expect(ghostFlange.meshes.length).toBeGreaterThan(0);
    expect(ghostFlange.cutMeshes.length).toBeGreaterThan(0);
    expect(ghostRound.fingerprint).not.toBe(ghostFlange.fingerprint);
  });

  it('gates rod modes and lead-screw nut controls behind default-OFF paramThreadsPlus', () => {
    setFeatureFlagOverride('paramThreadsPlus', false);
    const partModeField = BOLT_DEFINITION.fields.find((f) => f.key === 'partMode');
    expect(partModeField?.featureFlag).toBe('paramThreadsPlus');
    const rodEndField = BOLT_DEFINITION.fields.find((f) => f.key === 'rodUnthreadedStartMm');
    expect(rodEndField?.featureFlag).toBe('paramThreadsPlus');

    const nutStyleField = NUT_DEFINITION.fields.find((f) => f.key === 'nutStyle');
    const flaggedNutOpts = nutStyleField?.options?.filter(
      (o) => o.featureFlag === 'paramThreadsPlus',
    );
    expect(flaggedNutOpts?.map((o) => o.value)).toEqual(['leadscrew-round', 'leadscrew-flange']);
  });
});
