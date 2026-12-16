import { describe, expect, it } from 'vitest';
import {
  BUILTIN_PARAMETRIC_DEFINITIONS,
  TTRACK_PROFILES,
  T_TRACK_DEFINITION,
  buildParametricGhostPreview,
  buildParametricPlan,
  computeTTrackHolePositions,
  readTTrackDims,
  resolveDefinitionValues,
} from './index';

describe('Parametric T-Track profile presets, mounting holes, and cutter mode', () => {
  it('registers T-Track in built-in definitions with Universal 3/4 x 3/8 defaults', () => {
    expect(BUILTIN_PARAMETRIC_DEFINITIONS.some((d) => d.id === 't-track')).toBe(true);
    const vals = resolveDefinitionValues(T_TRACK_DEFINITION);
    const dims = readTTrackDims(vals);
    expect(dims.profileId).toBe('universal');
    expect(dims.trackWidth).toBeCloseTo(19.05, 3);
    expect(dims.depth).toBeCloseTo(9.5, 3);
    expect(dims.slotInnerWidth).toBe(14.0);
    expect(dims.slotOpening).toBe(8.5);
    expect(dims.wallUnderLip).toBe(2.5);
    expect(dims.length).toBe(300);

    const res = buildParametricPlan(T_TRACK_DEFINITION, vals, { componentId: 'comp-1' });
    expect(res.valid, res.errors.join('; ')).toBe(true);
    expect(res.input?.features).toHaveLength(2);
    expect(res.input?.features[0]?.kind).toBeUndefined();
    expect(res.input?.features[1]?.kind).toBe('hole');
    expect(res.input?.features[1]?.hole?.holeType).toBe('countersink');
    expect(res.input?.features[1]?.hole?.pointsMm).toHaveLength(4);
    expect(res.summaryLines.join(' ')).toContain('4×');
  });

  it('computes symmetric mounting hole X stations and validates wall/slot constraints', () => {
    expect(computeTTrackHolePositions(300, 100, 25)).toEqual([25, 108.333, 191.667, 275]);
    expect(computeTTrackHolePositions(40, 100, 20)).toEqual([20]);

    const thinWall = buildParametricPlan(
      T_TRACK_DEFINITION,
      { profilePreset: 'custom', trackWidth: 15, slotInnerWidth: 14 },
      { componentId: 'comp-1' },
    );
    expect(thinWall.valid).toBe(false);
    expect(thinWall.errors[0]).toContain('Side walls');

    const badCsink = buildParametricPlan(
      T_TRACK_DEFINITION,
      { holeDia: 5, countersinkDia: 5 },
      { componentId: 'comp-1' },
    );
    expect(badCsink.valid).toBe(false);
  });

  it('builds all presets and negative groove cutter mode with distinct live ghosts', () => {
    const fingerprints = new Set<string>();
    for (const preset of T_TRACK_DEFINITION.presets ?? []) {
      const vals = resolveDefinitionValues(T_TRACK_DEFINITION, preset.values);
      const res = buildParametricPlan(T_TRACK_DEFINITION, vals, { componentId: 'comp-1' });
      expect(res.valid, `${preset.id}: ${res.errors.join('; ')}`).toBe(true);
      const ghost = buildParametricGhostPreview(res.input);
      expect(ghost.addTriangles, preset.id).toBeGreaterThan(8);
      if (preset.id !== 'groove-cutter') {
        expect(ghost.cutMeshes.length, `${preset.id} hole cut preview`).toBe(1);
      } else {
        expect(ghost.cutMeshes).toHaveLength(0);
      }
      fingerprints.add(ghost.fingerprint);
    }
    expect(fingerprints.size).toBe(T_TRACK_DEFINITION.presets?.length);
    expect(Object.keys(TTRACK_PROFILES)).toEqual([
      'universal',
      'slim-19',
      'standard-19',
      'miter-34',
    ]);
  });
});
