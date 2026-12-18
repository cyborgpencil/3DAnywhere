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
import { rotaryBlankRadiusAt } from './cam4AxisSampler';
import { simulateCylinderStockRemoval } from './camCylinderSim';
import { generateCamGcode, generateMultiOpCamGcode } from './gcodePost';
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
    expect(sim.stockMesh.positions.length).toBe((sim.nTheta * sim.nX + 2) * 3);
    expect(sim.stockMesh.indices.length).toBe(sim.nTheta * (sim.nX - 1) * 6 + sim.nTheta * 6);
  });

  it('samples angle-dependent 3D relief ridges and multi-stepdown square blank roughing', () => {
    const positions = new Float32Array([
      -20, 0, 14, 20, 0, 14, 20, 14, 0, -20, 14, 0, -20, 0, 8, 20, 0, 8,
    ]);
    const indices = new Uint32Array([0, 1, 2, 0, 2, 3, 0, 4, 5, 0, 5, 1]);
    const squareSetup: CamStockSetup = {
      ...ROTARY_SETUP,
      cylinderDiameterMm: 35,
      cylinderLengthMm: 80,
      chuckKeepOutMm: 10,
      tailstockKeepOutMm: 10,
      squareRotaryBlank: true,
    };
    const spec = resolveCylinderStockSpec(squareSetup);
    expect(rotaryBlankRadiusAt(35, 0, true)).toBeCloseTo(17.5, 2);
    expect(rotaryBlankRadiusAt(35, Math.PI / 4, true)).toBeCloseTo(17.5 * Math.SQRT2, 2);

    const rough = generateRotaryWrapToolpath({
      mode: 'wrap-g93',
      passKind: 'rough',
      meshes: [{ positions, indices }],
      cylinder: spec,
      tool: TOOL,
      stepoverMm: 8,
      stepdownMm: 3,
      stockToLeaveMm: 0.5,
      safeZMm: 8,
    });
    const finish = generateRotaryWrapToolpath({
      mode: 'wrap-g93',
      passKind: 'finish',
      meshes: [{ positions, indices }],
      cylinder: spec,
      tool: { ...TOOL, id: 'tool-vbit-30-02', kind: 'vbit', toolNumber: 12, tipDiameterMm: 0.2 },
      stepoverMm: 8,
      stepdownMm: 2,
      stockToLeaveMm: 0,
      safeZMm: 8,
    });
    expect(rough.segments.length).toBeGreaterThan(finish.segments.length);
    const finishZs = finish.segments.filter((s) => s.kind === 'feed').map((s) => s.end.z);
    expect(Math.max(...finishZs) - Math.min(...finishZs)).toBeGreaterThan(2);

    const multiSim = simulateCylinderStockRemoval({
      cylinder: spec,
      tool: TOOL,
      segments: rough.segments,
      opPasses: [
        { tool: TOOL, segments: rough.segments },
        {
          tool: {
            ...TOOL,
            id: 'tool-vbit-30-02',
            kind: 'vbit',
            toolNumber: 12,
            tipDiameterMm: 0.2,
          },
          segments: finish.segments,
        },
      ],
      progress01: 1,
    });
    expect(multiSim.removedPct).toBeGreaterThan(10);

    const nc = generateMultiOpCamGcode({
      projectName: 'Rotary Relief',
      setup: squareSetup,
      stock: STOCK,
      operations: [
        {
          operation: {
            id: 'op-rotary-wrap-g93-rough',
            name: '4-Axis Wrap G93 Rough',
            suppressed: false,
            kind: 'rotary-wrap',
            toolId: TOOL.id,
            targetBodyIds: [],
            stepoverMm: 8,
            stepdownMm: 3,
            stockToLeaveMm: 0.5,
            climb: true,
            rampLeadIn: false,
            rotaryMode: 'wrap-g93',
            rotaryPassKind: 'rough',
            rotaryShrinkA: true,
          },
          tool: TOOL,
          segments: rough.segments,
        },
        {
          operation: {
            id: 'op-rotary-wrap-g93-finish',
            name: '4-Axis Wrap G93 Finish',
            suppressed: false,
            kind: 'rotary-wrap',
            toolId: 'tool-vbit-30-02',
            targetBodyIds: [],
            stepoverMm: 8,
            stepdownMm: 2,
            stockToLeaveMm: 0,
            climb: true,
            rampLeadIn: false,
            rotaryMode: 'wrap-g93',
            rotaryPassKind: 'finish',
            rotaryShrinkA: true,
          },
          tool: {
            ...TOOL,
            id: 'tool-vbit-30-02',
            kind: 'vbit',
            toolNumber: 12,
            tipDiameterMm: 0.2,
          },
          segments: finish.segments,
        },
      ],
    });
    expect(nc).toContain('T12 M6');
    expect(nc).toContain('G93');
    expect(nc).toContain('G92.4 A0 S0');
    expect(nc).toContain('G0 Z32.749');
    expect(lintCamGcode(nc, { dialect: 'carvera-air' }).ok).toBe(true);
  });
});
