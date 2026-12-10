import { describe, expect, it } from 'vitest';
import {
  CAM_MACHINE_PROFILES,
  generateLaserFrameGcode,
  generateLaserImageToolpath,
  generateLaserVectorToolpath,
  lintCamGcode,
  segmentsToToolpathIr,
  simulateLaserGcode,
  toolpathIrToSegments,
} from './index';

describe('CAM Mode Q-089 xTool D1 Pro laser generate & burn sim', () => {
  it('generates holes-first kerf-offset vector paths with multi-pass Z focus & passes D1 Pro linter', () => {
    const res1 = generateLaserVectorToolpath({
      machine: 'xtool-d1-pro',
      regions: [
        {
          outer: [
            { x: 10, y: 10 },
            { x: 60, y: 10 },
            { x: 60, y: 50 },
            { x: 10, y: 50 },
          ],
          islands: [
            [
              { x: 20, y: 20 },
              { x: 30, y: 20 },
              { x: 30, y: 30 },
              { x: 20, y: 30 },
            ],
          ],
        },
      ],
      laserMode: 'line',
      powerPct: 85,
      speedMmMin: 1200,
      passes: 2,
      zStepMm: 1.5,
      kerfMm: 0.2,
      lineIntervalMm: 0.4,
      powerMode: 'm4',
      toolId: 'tool-laser-20w',
      operationId: 'op-laser-vec-test',
    });
    const res2 = generateLaserVectorToolpath({
      machine: 'xtool-d1-pro',
      regions: [
        {
          outer: [
            { x: 10, y: 10 },
            { x: 60, y: 10 },
            { x: 60, y: 50 },
            { x: 10, y: 50 },
          ],
          islands: [
            [
              { x: 20, y: 20 },
              { x: 30, y: 20 },
              { x: 30, y: 30 },
              { x: 20, y: 30 },
            ],
          ],
        },
      ],
      laserMode: 'line',
      powerPct: 85,
      speedMmMin: 1200,
      passes: 2,
      zStepMm: 1.5,
      kerfMm: 0.2,
      lineIntervalMm: 0.4,
      powerMode: 'm4',
      toolId: 'tool-laser-20w',
      operationId: 'op-laser-vec-test',
    });

    expect(res1.gcodeText).toBe(res2.gcodeText);
    expect(res1.holesFirstApplied).toBe(true);
    expect(res1.gcodeText).toContain('M17 S1');
    expect(res1.gcodeText).toContain('M106 S0');
    expect(res1.gcodeText).toContain('M205 X430 Y390');
    expect(res1.gcodeText).toContain('M4 S850');
    expect(res1.gcodeText).toContain('Z-1.5');
    expect(res1.frameGcodeText).toContain('M4 S20');

    // First burn segment must trace the hole (~x=20..30) before the outer profile (~x=10..60).
    const firstFeed = res1.segments.find((s) => s.kind === 'feed');
    expect(firstFeed).toBeDefined();
    expect(firstFeed?.start.x).toBeGreaterThanOrEqual(19.5);
    expect(firstFeed?.start.x).toBeLessThanOrEqual(30.5);

    const lint = lintCamGcode(res1.gcodeText, {
      dialect: 'xtool-d1-pro',
      travelLimitsMm: CAM_MACHINE_PROFILES['xtool-d1-pro'].workAreaMm,
    });
    expect(lint.ok).toBe(true);

    // Toolpath IR preserves laserPowerS across transfer arrays.
    const ir = segmentsToToolpathIr(res1.segments, {
      toolId: 'tool-laser-20w',
      operationId: 'op-laser-vec-test',
      passCount: 2,
      feedMmMin: 1200,
      plungeMmMin: 600,
    });
    expect(ir.laserPowerS?.length).toBe(ir.moveCount);
    const roundTrip = toolpathIrToSegments(ir);
    expect(roundTrip.some((s) => s.laserPowerS === 850)).toBe(true);
  });

  it('supports scanline fill and offset-fill modes cleanly', () => {
    const fill = generateLaserVectorToolpath({
      machine: 'xtool-d1-pro-ext',
      regions: [],
      laserMode: 'fill',
      powerPct: 60,
      speedMmMin: 3000,
      passes: 1,
      zStepMm: 0,
      kerfMm: 0.15,
      lineIntervalMm: 0.5,
      powerMode: 'm4',
      toolId: 'tool-laser-20w',
      operationId: 'op-fill',
    });
    expect(fill.gcodeText).toContain('M205 X430 Y930');
    expect(fill.segments.filter((s) => s.kind === 'feed').length).toBeGreaterThan(20);

    const offsetFill = generateLaserVectorToolpath({
      machine: 'xtool-d1-pro',
      regions: [],
      laserMode: 'offset-fill',
      powerPct: 70,
      speedMmMin: 1800,
      passes: 1,
      zStepMm: 0,
      kerfMm: 0.15,
      lineIntervalMm: 1.0,
      powerMode: 'm3',
      toolId: 'tool-laser-20w',
      operationId: 'op-offset-fill',
    });
    expect(offsetFill.gcodeText).toContain('M3 S700');
    expect(offsetFill.segments.length).toBeGreaterThan(12);
  });

  it('generates grayscale and Floyd-Steinberg halftone raster laser jobs and simulates from G-code', () => {
    const img = Array.from({ length: 12 * 12 }, (_, i) => ((i * 19) % 240) + 15);
    const gray = generateLaserImageToolpath({
      machine: 'xtool-d1-pro',
      widthPx: 12,
      heightPx: 12,
      grayscale: img,
      widthMm: 36,
      heightMm: 36,
      originMm: { x: 15, y: 15 },
      imageMode: 'grayscale',
      dpi: 254,
      powerPct: 80,
      speedMmMin: 4000,
      powerMode: 'm4',
      toolId: 'tool-laser-20w',
      operationId: 'op-gray',
    });
    const halftone = generateLaserImageToolpath({
      machine: 'xtool-d1-pro',
      widthPx: 12,
      heightPx: 12,
      grayscale: img,
      widthMm: 36,
      heightMm: 36,
      originMm: { x: 15, y: 15 },
      imageMode: 'halftone',
      dpi: 254,
      powerPct: 80,
      speedMmMin: 4000,
      powerMode: 'm4',
      toolId: 'tool-laser-20w',
      operationId: 'op-half',
    });
    expect(gray.gcodeText).toContain('M4 S');
    expect(halftone.segments.every((s) => s.kind === 'rapid' || s.laserPowerS === 800)).toBe(true);

    const simFull = simulateLaserGcode({
      machine: 'xtool-d1-pro',
      gcodeText: gray.gcodeText,
      progress01: 1,
    });
    const simHalf = simulateLaserGcode({
      machine: 'xtool-d1-pro',
      gcodeText: gray.gcodeText,
      progress01: 0.4,
    });
    expect(simFull.burnAreaMm2).toBeGreaterThan(simHalf.burnAreaMm2);
    expect(simFull.maxPowerPct).toBeGreaterThan(0);
    expect(simFull.estMinutes).toBeGreaterThan(0);

    const outOfBoundsNc = generateLaserFrameGcode({
      machine: 'xtool-d1-pro',
      minMm: { x: 0, y: 0 },
      maxMm: { x: 430, y: 390 },
    }).replace('X430', 'X480');
    const warnSim = simulateLaserGcode({ machine: 'xtool-d1-pro', gcodeText: outOfBoundsNc });
    expect(warnSim.warnings.some((w) => w.code === 'OUT_OF_WORK_AREA')).toBe(true);
  });
});
