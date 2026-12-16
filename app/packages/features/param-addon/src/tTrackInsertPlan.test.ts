import { describe, expect, it } from 'vitest';
import {
  T_TRACK_INSERT_DEFINITION,
  buildParametricPlan,
  readTTrackInsertDims,
  resolveDefinitionValues,
  resolveInsertHoleXs,
  resolveTTrackProfileDims,
  validateTTrackInsertDims,
} from './index';

describe('T-Track Insert parametric plan & shared profile fit', () => {
  it('builds default 80 mm Universal M6 Threaded Insert Plate matching MakerWorld 40/20 mm spacing', () => {
    const vals = resolveDefinitionValues(T_TRACK_INSERT_DEFINITION, {});
    const dims = readTTrackInsertDims(vals);
    expect(dims.insertType).toBe('insert-plate');
    expect(dims.clearance).toBe(0.25);
    expect(dims.headWidth).toBe(13.5);
    expect(dims.effNeckWidth).toBe(8.0);
    expect(dims.fastener.boreDia).toBe(6.3);
    expect(dims.fastener.nutAFMm).toBe(10);
    expect(resolveInsertHoleXs(dims)).toEqual([20, 60]);

    const res = buildParametricPlan(T_TRACK_INSERT_DEFINITION, vals, { componentId: 'c_main' });
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.input?.features.some((f) => f.name === 'Bottom Hex Nut Pockets')).toBe(true);
  });

  it('reads shared tTrackProfiles dimensions when switching track profile & fastener sizes', () => {
    const miterProf = resolveTTrackProfileDims({ profilePreset: 'miter-34' });
    const miterSlider = readTTrackInsertDims({
      profilePreset: 'miter-34',
      insertType: 'miter-bar',
      clearance: 0.25,
    });
    expect(miterSlider.headWidth).toBe(miterProf.dims.slotInnerWidth - 0.5);
    expect(miterSlider.effNeckWidth).toBe(miterProf.dims.slotOpening - 0.5);

    const stdSlider = readTTrackInsertDims({ profilePreset: 'standard-19', clearance: 0.25 });
    expect(stdSlider.headWidth).toBe(11.6);

    const m8Plate = buildParametricPlan(
      T_TRACK_INSERT_DEFINITION,
      resolveDefinitionValues(T_TRACK_INSERT_DEFINITION, { fastenerSize: 'M8', nutPocket: true }),
      { componentId: 'c_main' },
    );
    expect(m8Plate.valid).toBe(true);
    expect(m8Plate.input?.features.some((f) => f.name === 'Flat T-Nut Slider Bar')).toBe(true);

    const m8Miter = buildParametricPlan(
      T_TRACK_INSERT_DEFINITION,
      resolveDefinitionValues(T_TRACK_INSERT_DEFINITION, {
        profilePreset: 'miter-34',
        insertType: 't-bolt-slider',
        fastenerSize: 'M8',
        nutPocket: true,
      }),
      { componentId: 'c_main' },
    );
    expect(m8Miter.valid).toBe(true);
    expect(m8Miter.input?.features.some((f) => f.name === 'Bottom Hex Nut Pockets')).toBe(true);
  });

  it('builds valid plans across all 7 insert presets and rejects out-of-bounds clearances', () => {
    const presets = T_TRACK_INSERT_DEFINITION.presets ?? [];
    expect(presets).toHaveLength(7);
    for (const preset of presets) {
      const vals = resolveDefinitionValues(T_TRACK_INSERT_DEFINITION, preset.values);
      const res = buildParametricPlan(T_TRACK_INSERT_DEFINITION, vals, { componentId: 'c_main' });
      expect(res.valid, `${preset.id}: ${res.errors.join('; ')}`).toBe(true);
      expect(res.summaryLines[0]).toContain('1 body');
    }

    const tooTall = readTTrackInsertDims({ headHeight: 7.5, profilePreset: 'universal' });
    expect(validateTTrackInsertDims(tooTall).some((e) => e.includes('Head height'))).toBe(true);

    const badOffsets = readTTrackInsertDims({
      insertType: 'insert-plate',
      length: 30,
      endHoleOffset: 15,
    });
    expect(validateTTrackInsertDims(badOffsets).some((e) => e.includes('End hole offsets'))).toBe(
      true,
    );
  });
});
