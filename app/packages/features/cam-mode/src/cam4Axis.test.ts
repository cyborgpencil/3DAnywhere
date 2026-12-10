import { describe, expect, it } from 'vitest';
import type { CamOperation, CamStockBox, CamStockSetup, CamTool } from '@3da/core';
import {
  CARVERA_AIR_4AXIS_MM,
  checkRotaryKeepOutCollisions,
  computeG93InverseTimeFeed,
  generateRotaryIndexedToolpath,
  generateRotaryWrapToolpath,
  resolveCylinderStockSpec,
} from './cam4Axis';
import { simulateCylinderStockRemoval } from './camCylinderSim';
import { generateCamGcode } from './gcodePost';
import { lintCamGcode } from './gcodeLinter';
import { collectIrTransferables, segmentsToToolpathIr, toolpathIrToSegments } from './toolpathIr';

const TOOL: CamTool = {
  id: 't-rotary',
  name: '3mm Ball',
  kind: 'ball',
  toolNumber: 2,
  diameterMm: 3,
  fluteLengthMm: 14,
  flutes: 2,
  spindleRpm: 11000,
  feedMmMin: 480,
  plungeMmMin: 180,
};

const ROTARY_SETUP: CamStockSetup = {
  mode: 'fixed',
  marginXyMm: 0,
  marginZTopMm: 0,
  marginZBottomMm: 0,
  wcsOrigin: 'part-origin',
  wcsCode: 'G54',
  machine: 'carvera-air',
  safeZMm: 8,
  stockShape: 'cylinder',
  cylinderDiameterMm: 60,
  cylinderLengthMm: 140,
  chuckKeepOutMm: 35,
  tailstockEnabled: true,
  tailstockKeepOutMm: 25,
};

const STOCK: CamStockBox = {
  min: { x: -70, y: -30, z: -30 },
  max: { x: 70, y: 30, z: 30 },
  wcsOriginMm: { x: 0, y: 0, z: 0 },
};

describe('CAM-4AXIS rotary engine, IR, post guards & cylindrical sim', () => {
  it('computes G93 inverse-time feed from combined linear + rotary arc displacement', () => {
    const pureLinear = computeG93InverseTimeFeed(600, 10, 0, 0, 0, 20);
    expect(pureLinear).toBeCloseTo(60, 1);
    const pureRotary = computeG93InverseTimeFeed(600, 0, 0, 0, 90, 20);
    // Arc length at R=20, 90 deg = 10*PI ~= 31.416 mm -> F_inv = 600/31.416 ~= 19.10
    expect(pureRotary).toBeCloseTo(19.1, 1);
  });

  it('flags chuck & tailstock keep-out collisions on rotary segments', () => {
    const spec = resolveCylinderStockSpec(ROTARY_SETUP);
    const collisions = checkRotaryKeepOutCollisions(
      [
        { start: { x: -55, y: 0, z: 25 }, end: { x: -45, y: 0, z: 25 }, kind: 'feed', aDeg: 0 },
        { start: { x: 40, y: 0, z: 25 }, end: { x: 55, y: 0, z: 25 }, kind: 'feed', aDeg: 90 },
      ],
      spec,
      1.5,
    );
    expect(collisions.some((c) => c.kind === 'chuck-keepout')).toBe(true);
    expect(collisions.some((c) => c.kind === 'tailstock-keepout')).toBe(true);
    expect(CARVERA_AIR_4AXIS_MM.maxDiameterMm).toBe(92);
  });

  it('emits valid indexed 3+1 and continuous wrap G93 / G92.4 G-code on Carvera Air and packs rotary IR', () => {
    const cyl = resolveCylinderStockSpec(ROTARY_SETUP);
    const wrap = generateRotaryWrapToolpath({
      mode: 'wrap-g93',
      meshes: [],
      cylinder: cyl,
      tool: TOOL,
      stepoverMm: 10,
      stepdownMm: 3,
      stockToLeaveMm: 0.1,
      safeZMm: 8,
    });
    expect(wrap.collisions).toEqual([]);
    expect(wrap.segments.some((s) => s.feedMode === 'G93')).toBe(true);

    const ir = segmentsToToolpathIr(wrap.segments, {
      toolId: TOOL.id,
      operationId: 'op-wrap',
      passCount: wrap.passCount,
      feedMmMin: TOOL.feedMmMin,
      plungeMmMin: TOOL.plungeMmMin,
    });
    expect(ir.endADeg).toBeInstanceOf(Float32Array);
    expect(ir.feedModes).toBeInstanceOf(Uint8Array);
    expect(collectIrTransferables(ir).length).toBe(7);
    const unpacked = toolpathIrToSegments(ir);
    expect(unpacked.some((s) => s.feedMode === 'G93')).toBe(true);

    const op: CamOperation = {
      id: 'op-wrap',
      name: 'Rotary Wrap',
      suppressed: false,
      kind: 'rotary-wrap',
      toolId: TOOL.id,
      targetBodyIds: [],
      stepoverMm: 10,
      stepdownMm: 3,
      stockToLeaveMm: 0.1,
      climb: true,
      rampLeadIn: false,
      rotaryMode: 'wrap-g93',
      rotaryShrinkA: true,
    };
    const nc = generateCamGcode({
      setup: ROTARY_SETUP,
      tool: TOOL,
      operation: op,
      stock: STOCK,
      segments: wrap.segments,
    });
    expect(nc).toContain(';@MKR|STOCK|id=cylinder');
    expect(nc).toContain('G93');
    expect(nc).toContain('G92.4 A0 S0');
    expect(nc).not.toContain('G20');
    expect(nc).not.toContain('G28.1');

    expect(() =>
      generateCamGcode({
        setup: { ...ROTARY_SETUP, machine: 'grbl' },
        tool: TOOL,
        operation: op,
        stock: STOCK,
        segments: wrap.segments,
      }),
    ).toThrow(/GRBL 1\.1/);
    const grblLint = lintCamGcode('G21 G90 G17 G94\nG1 X10 A90 F300\nM30', { dialect: 'grbl' });
    expect(grblLint.issues.some((i) => i.code === 'A_AXIS_UNSUPPORTED')).toBe(true);
  });

  it('simulates cylindrical radial stock removal and returns valid cylinder mesh', () => {
    const cyl = resolveCylinderStockSpec(ROTARY_SETUP);
    const idxRes = generateRotaryIndexedToolpath({
      mode: '3plus1',
      meshes: [],
      cylinder: cyl,
      tool: TOOL,
      stepoverMm: 6,
      stepdownMm: 5,
      stockToLeaveMm: 0,
      safeZMm: 8,
    });
    const sim = simulateCylinderStockRemoval({
      cylinder: cyl,
      tool: TOOL,
      segments: idxRes.segments,
      progress01: 1,
    });
    expect(sim.removedPct).toBeGreaterThan(0);
    expect(sim.stockMesh.positions.length).toBe(sim.nTheta * sim.nX * 3);
    expect(sim.stockMesh.indices.length).toBe(sim.nTheta * (sim.nX - 1) * 6);
  });
});
