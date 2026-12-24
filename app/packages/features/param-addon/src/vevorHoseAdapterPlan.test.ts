import { describe, expect, it } from 'vitest';
import {
  BUILTIN_PARAMETRIC_DEFINITIONS,
  VEVOR_HOSE_ADAPTER_DEFINITION,
  buildParametricGhostPreview,
  buildParametricPlan,
  computeVevorHoseAdapterGeometry,
  readVevorHoseAdapterDims,
  resolveDefinitionValues,
  validateVevorHoseAdapterDims,
} from './index';

describe('VEVOR 6in Fume Extractor Hose Adapter plan', () => {
  it('registers all 13 parametric fields and 2 presets in the built-in library', () => {
    expect(BUILTIN_PARAMETRIC_DEFINITIONS.some((d) => d.id === 'vevor-hose-adapter-6in')).toBe(
      true,
    );
    expect(VEVOR_HOSE_ADAPTER_DEFINITION.fields).toHaveLength(13);
    const keys = VEVOR_HOSE_ADAPTER_DEFINITION.fields.map((f) => f.key);
    expect(keys).toEqual([
      'hoseSpigotOD',
      'hoseSpigotLength',
      'clampBeadHeight',
      'wallThickness',
      'endShape',
      'rectWidth',
      'rectHeight',
      'rectCornerRadius',
      'roundEndID',
      'transitionLength',
      'flangeWidth',
      'flangeThickness',
      'mountingHoles',
    ]);
    expect(VEVOR_HOSE_ADAPTER_DEFINITION.presets?.map((p) => p.id)).toEqual([
      'vevor-6in-rect',
      'vevor-6in-round',
    ]);
  });

  it('computes default rectangular dimensions, 194 mm height, 14-18 deg half-angle, and M5 holes', () => {
    const defaults = resolveDefinitionValues(VEVOR_HOSE_ADAPTER_DEFINITION);
    const dims = readVevorHoseAdapterDims(defaults);
    expect(validateVevorHoseAdapterDims(dims)).toEqual([]);

    const g = computeVevorHoseAdapterGeometry(dims);
    expect(g.zTotal).toBeCloseTo(194.0, 3);
    expect(g.zFlangeTop).toBeCloseTo(4.0, 3);
    expect(g.zLoftTop).toBeCloseTo(89.0, 3);
    expect(g.spigotOD).toBeCloseTo(150.0, 3);
    expect(g.spigotID).toBeCloseTo(143.0, 3);
    expect(g.chamferMm).toBeCloseTo(2.0, 3);
    expect(g.zBeadCenter).toBeCloseTo(176.0, 3);
    expect(g.beadPeakR).toBeCloseTo(76.75, 3);
    expect(g.rectInnerW).toBeCloseTo(200.0, 3);
    expect(g.rectInnerH).toBeCloseTo(150.0, 3);
    expect(g.rectOuterW).toBeCloseTo(207.0, 3);
    expect(g.rectOuterH).toBeCloseTo(157.0, 3);
    expect(g.rectFlangeW).toBeCloseTo(250.0, 3);
    expect(g.rectFlangeH).toBeCloseTo(200.0, 3);
    expect(g.loftHalfAngleMinDeg).toBeGreaterThanOrEqual(2.0);
    expect(g.loftHalfAngleMaxDeg).toBeGreaterThanOrEqual(14.0);
    expect(g.loftHalfAngleMaxDeg).toBeLessThanOrEqual(20.0);
    expect(g.holes).toHaveLength(0);

    const withHoles = computeVevorHoseAdapterGeometry(
      readVevorHoseAdapterDims({ ...defaults, mountingHoles: true }),
    );
    expect(withHoles.holes).toHaveLength(4);
    for (const h of withHoles.holes) {
      expect(h.d).toBeCloseTo(5.5, 3);
      expect(Math.abs(h.x)).toBeCloseTo(114.25, 2);
      expect(Math.abs(h.y)).toBeCloseTo(89.25, 2);
    }
  });

  it('computes round bellmouth Ø200 ID, Ø257 flange, Ø232 BCD M5 holes, and single revolve plan', () => {
    const roundPreset = VEVOR_HOSE_ADAPTER_DEFINITION.presets?.find(
      (p) => p.id === 'vevor-6in-round',
    );
    expect(roundPreset).toBeDefined();
    const dims = readVevorHoseAdapterDims({
      ...resolveDefinitionValues(VEVOR_HOSE_ADAPTER_DEFINITION, roundPreset?.values),
      mountingHoles: true,
    });
    expect(validateVevorHoseAdapterDims(dims)).toEqual([]);

    const g = computeVevorHoseAdapterGeometry(dims);
    expect(g.rMouthIn).toBeCloseTo(100.0, 3);
    expect(g.rMouthOut).toBeCloseTo(103.5, 3);
    expect(g.rFlangeOut).toBeCloseTo(128.5, 3);
    expect(g.boltCircleDia).toBeCloseTo(232.0, 3);
    expect(g.loftHalfAngleMaxDeg).toBeCloseTo(18.53, 1);
    expect(g.holes).toHaveLength(4);
    for (const h of g.holes) {
      expect(Math.hypot(h.x, h.y)).toBeCloseTo(116.0, 2);
      expect(h.d).toBeCloseTo(5.5, 3);
    }

    const plan = buildParametricPlan(VEVOR_HOSE_ADAPTER_DEFINITION, dims, {
      componentId: 'comp-1',
    });
    expect(plan.valid).toBe(true);
    expect(plan.input?.features[0]?.kind).toBe('revolve');
    expect(plan.summaryLines[0]).toContain('Round');
  });

  it('rejects out-of-range spigot length (< 4 in) and narrow flange with M5 holes', () => {
    const base = resolveDefinitionValues(VEVOR_HOSE_ADAPTER_DEFINITION);
    const shortSpigot = buildParametricPlan(
      VEVOR_HOSE_ADAPTER_DEFINITION,
      { ...base, hoseSpigotLength: 95 },
      { componentId: 'comp-1' },
    );
    expect(shortSpigot.valid).toBe(false);
    expect(shortSpigot.errors.join(' ')).toContain('>= 4 in');

    const narrowFlange = buildParametricPlan(
      VEVOR_HOSE_ADAPTER_DEFINITION,
      { ...base, flangeWidth: 8, mountingHoles: true },
      { componentId: 'comp-1' },
    );
    expect(narrowFlange.valid).toBe(false);
    expect(narrowFlange.errors.join(' ')).toContain('M5 holes');

    const noFlange = buildParametricPlan(
      VEVOR_HOSE_ADAPTER_DEFINITION,
      { ...base, flangeWidth: 0, mountingHoles: true },
      { componentId: 'comp-1' },
    );
    expect(noFlange.valid).toBe(true);
  });

  it('produces distinct live ghost fingerprints for rect, round, bead=0, flange=0, and M5 holes', () => {
    const base = resolveDefinitionValues(VEVOR_HOSE_ADAPTER_DEFINITION);
    const fpOf = (override: Record<string, number | string | boolean>) => {
      const plan = buildParametricPlan(
        VEVOR_HOSE_ADAPTER_DEFINITION,
        { ...base, ...override },
        { componentId: 'comp-1' },
      );
      expect(plan.valid).toBe(true);
      const ghost = buildParametricGhostPreview(plan.input);
      expect(ghost.addTriangles).toBeGreaterThan(0);
      return ghost.fingerprint;
    };

    const fpRect = fpOf({});
    expect(fpOf({ endShape: 'round' })).not.toBe(fpRect);
    expect(fpOf({ clampBeadHeight: 0 })).not.toBe(fpRect);
    expect(fpOf({ flangeWidth: 0 })).not.toBe(fpRect);
    expect(fpOf({ mountingHoles: true })).not.toBe(fpRect);
  });
});
