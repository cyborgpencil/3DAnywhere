import { resetFeatureFlags, setFeatureFlagOverride } from '@3da/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  METRIC_BOLT_SIZES,
  METRIC_STD_LENGTHS_MM,
  SAE_BOLT_SIZES,
  SAE_STD_LENGTHS_IN,
  resolveBoltSpec,
  resolveFastenerSpecByDiameter,
} from './boltTables';

describe('boltTables (ISO & ASME standards)', () => {
  // Legacy clearance behaviour is asserted here; paramThreadsPlus is default-ON since Q-269.
  beforeEach(() => {
    setFeatureFlagOverride('paramThreadsPlus', false);
  });
  afterEach(() => {
    resetFeatureFlags();
  });
  it('defines all 9 Metric ISO sizes M2..M12 with consistent geometry', () => {
    expect(METRIC_BOLT_SIZES.map((r) => r.size)).toEqual([
      'M2',
      'M2.5',
      'M3',
      'M4',
      'M5',
      'M6',
      'M8',
      'M10',
      'M12',
    ]);
    for (let i = 0; i < METRIC_BOLT_SIZES.length; i += 1) {
      const row = METRIC_BOLT_SIZES[i];
      expect(row).toBeDefined();
      if (!row) continue;
      if (i > 0) {
        const prev = METRIC_BOLT_SIZES[i - 1];
        if (prev) expect(row.dMm).toBeGreaterThan(prev.dMm);
      }
      expect(row.coarsePitchMm).toBeGreaterThan(row.finePitchMm);
      expect(row.hexAF).toBeGreaterThan(row.dMm);
      expect(row.shcsD).toBeGreaterThan(row.dMm);
      expect(row.shcsKey).toBeLessThan(row.shcsD);
      expect(row.btnD).toBeGreaterThan(row.dMm);
      expect(row.flatD).toBeGreaterThan(row.dMm);
      expect(row.nutAF).toBeGreaterThan(row.dMm);
    }
    expect(METRIC_STD_LENGTHS_MM.length).toBeGreaterThanOrEqual(10);
  });

  it('defines all 9 SAE ASME sizes #2..1/2 with UNC/UNF TPI and converts accurately to mm', () => {
    expect(SAE_BOLT_SIZES.map((r) => r.size)).toEqual([
      '#2',
      '#4',
      '#6',
      '#8',
      '#10',
      '1/4',
      '5/16',
      '3/8',
      '1/2',
    ]);
    for (let i = 0; i < SAE_BOLT_SIZES.length; i += 1) {
      const row = SAE_BOLT_SIZES[i];
      expect(row).toBeDefined();
      if (!row) continue;
      if (i > 0) {
        const prev = SAE_BOLT_SIZES[i - 1];
        if (prev) expect(row.dIn).toBeGreaterThan(prev.dIn);
      }
      expect(row.unfTpi).toBeGreaterThan(row.uncTpi);
      expect(row.hexAFIn).toBeGreaterThan(row.dIn);
      expect(row.shcsDIn).toBeGreaterThan(row.dIn);
      expect(row.shcsKeyIn).toBeLessThan(row.shcsDIn);
      expect(row.nutAFIn).toBeGreaterThan(row.dIn);
    }
    expect(SAE_STD_LENGTHS_IN.find((l) => l.value === '1')?.inches).toBe(1);
  });

  it('resolves Metric and SAE specs with ISO / ASME designations and standard citations', () => {
    const m6 = resolveBoltSpec({
      system: 'metric',
      metricSize: 'M6',
      threadSeries: 'coarse',
      headStyle: 'hex',
      lengthMode: 'standard',
      metricLength: '25',
    });
    expect(m6.designation).toBe('M6 × 1 × 25 mm');
    expect(m6.dMm).toBe(6);
    expect(m6.head.hexAF).toBe(10);
    expect(m6.headStandard).toContain('ISO 4017');

    const quarter20 = resolveBoltSpec({
      system: 'sae',
      saeSize: '1/4',
      threadSeries: 'coarse',
      headStyle: 'shcs',
      lengthMode: 'standard',
      saeLength: '1',
    });
    expect(quarter20.designation).toBe('1/4-20 UNC × 1"');
    expect(quarter20.dMm).toBeCloseTo(6.35, 3);
    expect(quarter20.lengthMm).toBeCloseTo(25.4, 3);
    expect(quarter20.headStandard).toContain('ASME B18.3');
  });

  it('resolves nut styles, clearance, legacy includeNut, and diameter lookup', () => {
    const legacy = resolveBoltSpec({
      system: 'metric',
      metricSize: 'M6',
      includeNut: true,
      nutStyle: 'flange',
      nutClearanceMm: 0.35,
    });
    expect(legacy.partMode).toBe('bolt-and-nut');
    expect(legacy.nutStyle).toBe('flange');
    expect(legacy.nutClearanceMm).toBe(0.35);
    expect(legacy.nutStandard).toContain('DIN 6923');

    const byDia = resolveFastenerSpecByDiameter(3, 40, { headStyle: 'shcs' });
    expect(byDia.sizeLabel).toBe('M3');
    expect(byDia.head.headD).toBe(5.5);
    expect(byDia.head.socketAF).toBe(2.5);
    expect(byDia.nutAFMm).toBe(5.5);
    expect(byDia.nutHMm).toBe(2.4);
    expect(byDia.modelThreads).toBe(false);
    expect(byDia.enableChamfer).toBe(false);
    expect(byDia.chamferAngleDeg).toBe(45);
  });

  it('resolves thread toggle, standard 45° chamfer defaults, and custom chamfer size/angle', () => {
    const stdSpec = resolveBoltSpec({ system: 'metric', metricSize: 'M6', metricLength: '25' });
    expect(stdSpec.modelThreads).toBe(false);
    expect(stdSpec.enableChamfer).toBe(true);
    expect(stdSpec.chamferMode).toBe('standard');
    expect(stdSpec.chamferSizeMm).toBeCloseTo(0.8, 3);
    expect(stdSpec.chamferAngleDeg).toBe(45);

    const customSpec = resolveBoltSpec({
      system: 'metric',
      metricSize: 'M6',
      metricLength: '25',
      modelThreads: true,
      enableChamfer: true,
      chamferMode: 'custom',
      chamferSizeMm: 1.2,
      chamferAngleDeg: 30,
    });
    expect(customSpec.modelThreads).toBe(true);
    expect(customSpec.enableChamfer).toBe(true);
    expect(customSpec.chamferMode).toBe('custom');
    expect(customSpec.chamferSizeMm).toBe(1.2);
    expect(customSpec.chamferAngleDeg).toBe(30);

    const noChamfer = resolveBoltSpec({
      system: 'metric',
      metricSize: 'M6',
      enableChamfer: false,
      chamferMode: 'custom',
      chamferSizeMm: 1.4,
      chamferAngleDeg: 60,
    });
    expect(noChamfer.enableChamfer).toBe(false);
  });
});
