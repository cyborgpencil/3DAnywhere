import { describe, expect, it } from 'vitest';
import {
  RUGGED_JAR_DEFINITION,
  buildParametricGhostPreview,
  buildParametricPlan,
  readRuggedJarDims,
  resolveRuggedJarGeometry,
} from './index';

describe('Rugged Jar Phase 1B planner & thread/gasket geometry', () => {
  it('builds default 3-body Small 56 x 39.25 mm print-plate plan with mateable thread clearance', () => {
    const dims = readRuggedJarDims({});
    const geom = resolveRuggedJarGeometry(dims);
    expect(dims.outerDiameter).toBe(56);
    expect(dims.height).toBe(39.25);
    expect(dims.lidHeight).toBe(10);
    expect(geom.lidThreadMajorD - geom.jarThreadMajorD).toBeCloseTo(dims.threadClearance * 2, 3);
    expect(geom.lidThreadMinorD - geom.jarThreadMinorD).toBeCloseTo(dims.threadClearance * 2, 3);
    expect(geom.jarThreadMajorD).toBeGreaterThan(geom.lidThreadMinorD + 0.25);
    expect(geom.gasketOuterD).toBeLessThan(geom.lidThreadMinorD);

    const res = buildParametricPlan(RUGGED_JAR_DEFINITION, {}, { componentId: 'comp-1' });
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.input?.features.some((f) => f.name.startsWith('Jar Grip Body'))).toBe(true);
    expect(res.input?.features.some((f) => f.name.startsWith('Lid Grip Body'))).toBe(true);
    expect(res.input?.features.some((f) => f.name === 'TPU Gasket Ring')).toBe(true);
    expect(res.input?.features.some((f) => f.name === 'Jar Cavity & Floor Dome')).toBe(true);
    expect(res.input?.features.some((f) => f.name === 'Lid Cavity, Threads & Groove')).toBe(true);
  });

  it('toggles TPU gasket body, supports assembled layout, and enforces valid geometric bounds', () => {
    const noGasket = buildParametricPlan(
      RUGGED_JAR_DEFINITION,
      { includeGasket: false },
      { componentId: 'comp-1' },
    );
    expect(noGasket.valid).toBe(true);
    expect(noGasket.input?.features.some((f) => f.name === 'TPU Gasket Ring')).toBe(false);
    expect(noGasket.summaryLines[0]).toContain('2 bodies');

    const assembled = buildParametricPlan(
      RUGGED_JAR_DEFINITION,
      { layout: 'assembled' },
      { componentId: 'comp-1' },
    );
    expect(assembled.valid).toBe(true);
    expect(assembled.summaryLines[0]).toContain('Assembled');

    const plateGhost = buildParametricGhostPreview(
      buildParametricPlan(RUGGED_JAR_DEFINITION, { layout: 'plate' }, { componentId: 'comp-1' })
        .input,
    );
    const assembledGhost = buildParametricGhostPreview(assembled.input);
    expect(plateGhost.fingerprint).not.toBe(assembledGhost.fingerprint);

    const tooShallowLid = buildParametricPlan(
      RUGGED_JAR_DEFINITION,
      { lidHeight: 6, floorThickness: 5 },
      { componentId: 'comp-1' },
    );
    expect(tooShallowLid.valid).toBe(false);
    expect(tooShallowLid.errors.length).toBeGreaterThan(0);

    const tooNarrowWall = buildParametricPlan(
      RUGGED_JAR_DEFINITION,
      { outerDiameter: 20, wallThickness: 6 },
      { componentId: 'comp-1' },
    );
    expect(tooNarrowWall.valid).toBe(false);
  });

  it('validates all MakerWorld presets and Tall Lid 4-turn configuration', () => {
    for (const preset of RUGGED_JAR_DEFINITION.presets ?? []) {
      const res = buildParametricPlan(RUGGED_JAR_DEFINITION, preset.values, {
        componentId: 'comp-1',
      });
      expect(res.valid, `${preset.id}: ${res.errors.join('; ')}`).toBe(true);
      const ghost = buildParametricGhostPreview(res.input);
      expect(ghost.addTriangles, preset.id).toBeGreaterThan(50);
    }
    const tallDims = readRuggedJarDims({ outerDiameter: 56, height: 48, lidHeight: 20 });
    const tallGeom = resolveRuggedJarGeometry(tallDims);
    expect(tallGeom.effectiveTurns).toBe(4);
    expect(tallGeom.actualPitch).toBe(3.5);
    expect(tallGeom.warnings).toEqual([]);
  });
});
