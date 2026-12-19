import { describe, expect, it } from 'vitest';
import type { CamOperation, CamStockBox, CamStockSetup, CamTool } from '@3da/core';
import {
  CAM_POST_DIALECTS,
  CARVERA_AIR_MAX_RPM,
  DEFAULT_CAM_SETUP,
  DEFAULT_CAM_TOOLS,
  DEFAULT_FINISHING_OP,
  generateCamGcode,
  generateDrillingToolpath,
  generateMultiOpCamGcode,
  lintCamGcode,
} from './index';

const TEST_STOCK: CamStockBox = {
  min: { x: -20, y: -10, z: 0 },
  max: { x: 20, y: 10, z: 10 },
  wcsOriginMm: { x: 0, y: 0, z: 10 },
};

const DRILL_OP: CamOperation = {
  ...DEFAULT_FINISHING_OP,
  id: 'op-drill-test',
  name: 'Peck Drill Holes',
  kind: 'drilling',
  toolId: 'tool-drill-3',
};

describe('cam-post-safety: dialects, drill expansion, headers, and linter', () => {
  it('matches Carvera Air milling golden output with ;@MKR headers, RPM clamp, and G28.1 strip', () => {
    const vbit: CamTool = { ...(DEFAULT_CAM_TOOLS[2] as CamTool), spindleRpm: 16500 };
    const nc = generateCamGcode({
      setup: { ...DEFAULT_CAM_SETUP, machine: 'carvera-air', wcsOrigin: 'stock-top-center' },
      tool: vbit,
      operation: { ...DEFAULT_FINISHING_OP, name: 'V-Bit Pass' },
      stock: TEST_STOCK,
      segments: [
        { start: { x: 0, y: 0, z: 15 }, end: { x: 0, y: 0, z: 9.5 }, kind: 'plunge' },
        { start: { x: 0, y: 0, z: 9.5 }, end: { x: 10, y: 0, z: 9.5 }, kind: 'feed' },
      ],
      customBlocks: ['G28.1', 'G0 Z15.000 G28.1'],
    });

    const expected = [
      '%',
      '(3DAnywhere CAM - V-Bit Pass)',
      '(Post: carvera-air | Tool: T3 3 mm 60° V-Bit)',
      ';@MKR|TOOL|number=3|id=tool-vbit-3|name=3 mm 60° V-Bit|type=v-bit|handlediameter=3.000|sticklength=20.000|shoulderlength=10.000|flutelength=10.000|diameter=3.000|tipdiameter=0.000|cornerradius=0.000|angle=60.000|halfAngle=30.000',
      ';@MKR|STOCK|id=cuboid|length=40.000|width=20.000|height=10.000|diameter=0.000',
      ';@MKR|ORIGIN|id=0|type_name=topCenter|x=0.000|y=0.000|z=5.000',
      'G21 G90 G17 G94',
      'G54',
      'T3 M6',
      `(Spindle RPM clamped to ${String(CARVERA_AIR_MAX_RPM)})`,
      'M3 S13000',
      'G0 Z15.000',
      'G0 X0.000 Y0.000 Z5.000',
      'G1 X0.000 Y0.000 Z-0.500 F180',
      'G1 X10.000 Y0.000 Z-0.500 F500',
      'G0 Z5.000',
      'M5',
      'M30',
      '%',
      '',
    ].join('\n');

    expect(nc).toBe(expected);
    expect(lintCamGcode(nc, { dialect: 'carvera-air' })).toEqual({ ok: true, issues: [] });
  });

  it('expands G73/G81/G82/G83 drill cycles into explicit G0/G1/G4 moves for carvera-air and grbl', () => {
    const drillTool = DEFAULT_CAM_TOOLS[3] as CamTool;
    const holes = [{ id: 'h1', x: 5, y: -2, diameterMm: 3, depthMm: 4 }];

    const g83 = generateDrillingToolpath({
      stock: TEST_STOCK,
      tool: drillTool,
      holes,
      peckDepthMm: 2,
      safeZMm: 5,
      cycleKind: 'G83',
    });
    const g73 = generateDrillingToolpath({
      stock: TEST_STOCK,
      tool: drillTool,
      holes,
      peckDepthMm: 2,
      safeZMm: 5,
      cycleKind: 'G73',
      chipBreakRetractMm: 0.8,
    });
    const g82 = generateDrillingToolpath({
      stock: TEST_STOCK,
      tool: drillTool,
      holes,
      peckDepthMm: 0,
      safeZMm: 5,
      cycleKind: 'G82',
      dwellSec: 0.35,
    });
    const g81 = generateDrillingToolpath({
      stock: TEST_STOCK,
      tool: drillTool,
      holes,
      peckDepthMm: 0,
      safeZMm: 5,
      cycleKind: 'G81',
    });

    const carveraG83 = generateCamGcode({
      setup: { ...DEFAULT_CAM_SETUP, machine: 'carvera-air' },
      tool: drillTool,
      operation: DRILL_OP,
      stock: TEST_STOCK,
      segments: g83.segments,
      drillCycles: g83.cycles,
    });
    expect(carveraG83).toBe(
      [
        '%',
        '(3DAnywhere CAM - Peck Drill Holes)',
        '(Post: carvera-air | Tool: T4 3 mm Carbide Drill)',
        ';@MKR|TOOL|number=4|id=tool-drill-3|name=3 mm Carbide Drill|type=drill|handlediameter=3.000|sticklength=26.000|shoulderlength=20.000|flutelength=20.000|diameter=3.000|tipdiameter=0.000|cornerradius=0.000|angle=118.000|halfAngle=59.000',
        ';@MKR|STOCK|id=cuboid|length=40.000|width=20.000|height=10.000|diameter=0.000',
        ';@MKR|ORIGIN|id=0|type_name=topCenter|x=0.000|y=0.000|z=5.000',
        'G21 G90 G17 G94',
        'G54',
        'T4 M6',
        'M3 S8000',
        'G0 Z5.000',
        'G0 X5.000 Y-2.000',
        'G0 Z0.500',
        'G1 Z-1.500 F150',
        'G0 Z0.500',
        'G0 Z-1.000',
        'G1 Z-3.500 F150',
        'G0 Z0.500',
        'G0 Z-3.000',
        'G1 Z-4.000 F150',
        'G0 Z0.500',
        'G0 Z5.000',
        'G0 Z5.000',
        'M5',
        'M30',
        '%',
        '',
      ].join('\n'),
    );
    expect(lintCamGcode(carveraG83, { dialect: 'carvera-air' }).ok).toBe(true);

    const grblSetup: CamStockSetup = { ...DEFAULT_CAM_SETUP, machine: 'grbl', wcsCode: 'G55' };
    const grblG73 = generateCamGcode({
      setup: grblSetup,
      tool: drillTool,
      operation: DRILL_OP,
      stock: TEST_STOCK,
      segments: g73.segments,
      drillCycles: g73.cycles,
    });
    expect(grblG73).toBe(
      [
        '%',
        '(3DAnywhere CAM - Peck Drill Holes)',
        '(Post: grbl | Tool: T4 3 mm Carbide Drill)',
        'G21 G90 G17 G94',
        'G55',
        '(Tool T4 - no auto tool changer)',
        'M3 S8000',
        'G0 Z5.000',
        'G0 X5.000 Y-2.000',
        'G0 Z0.500',
        'G1 Z-1.500 F150',
        'G0 Z-0.700',
        'G1 Z-3.500 F150',
        'G0 Z-2.700',
        'G1 Z-4.000 F150',
        'G0 Z0.500',
        'G0 Z5.000',
        'G0 Z5.000',
        'M5',
        'M30',
        '%',
        '',
      ].join('\n'),
    );
    expect(lintCamGcode(grblG73, { dialect: 'grbl' })).toEqual({ ok: true, issues: [] });

    const carveraG82 = generateCamGcode({
      setup: DEFAULT_CAM_SETUP,
      tool: drillTool,
      operation: DRILL_OP,
      stock: TEST_STOCK,
      segments: g82.segments,
      drillCycles: g82.cycles,
    });
    expect(carveraG82).toContain('G4 P0.350');
    expect(lintCamGcode(carveraG82, { dialect: 'carvera-air' }).ok).toBe(true);

    const grblG81 = generateCamGcode({
      setup: grblSetup,
      tool: drillTool,
      operation: DRILL_OP,
      stock: TEST_STOCK,
      segments: g81.segments,
      drillCycles: g81.cycles,
    });
    expect(grblG81).toContain('G1 Z-4.000 F150');
    expect(lintCamGcode(grblG81, { dialect: 'grbl' }).ok).toBe(true);
  });

  it('keeps LinuxCNC golden canned drill output and determinism', () => {
    const drillTool = DEFAULT_CAM_TOOLS[3] as CamTool;
    const holes = [
      { id: 'h1', x: 5, y: 5, diameterMm: 3, depthMm: 6 },
      { id: 'h2', x: -5, y: -5, diameterMm: 3, depthMm: 6 },
    ];
    const g83 = generateDrillingToolpath({
      stock: TEST_STOCK,
      tool: drillTool,
      holes,
      peckDepthMm: 2.5,
      safeZMm: 5,
    });
    const input = {
      setup: { ...DEFAULT_CAM_SETUP, machine: 'linuxcnc' as const, wcsCode: 'G56' as const },
      tool: drillTool,
      operation: DRILL_OP,
      stock: TEST_STOCK,
      segments: g83.segments,
      drillCycles: g83.cycles,
    };
    const a = generateCamGcode(input);
    const b = generateCamGcode(input);
    expect(a).toBe(b);
    expect(a).toBe(
      [
        '%',
        '(3DAnywhere CAM - Peck Drill Holes)',
        '(Post: linuxcnc | Tool: T4 3 mm Carbide Drill)',
        'G21 G90 G17 G94',
        'G64 P0.05',
        'G56',
        'T4 M6 G43 H4',
        'M3 S8000',
        'G98 G83 X5.000 Y5.000 Z-6.000 R0.500 Q2.500 F150',
        'X-5.000 Y-5.000',
        'G80',
        'G0 Z5.000',
        'M5',
        'M30',
        '%',
        '',
      ].join('\n'),
    );
    expect(lintCamGcode(a, { dialect: 'linuxcnc' }).ok).toBe(true);
  });

  it('rejects G20 inch mode in post and catches G20, G28.1, canned cycles, NaN, F0, RPM, and M6 in linter', () => {
    const tool = DEFAULT_CAM_TOOLS[0] as CamTool;
    expect(() =>
      generateCamGcode({
        setup: DEFAULT_CAM_SETUP,
        tool,
        operation: DEFAULT_FINISHING_OP,
        stock: TEST_STOCK,
        segments: [],
        units: 'in',
      }),
    ).toThrow(/G20/);

    expect(() =>
      generateCamGcode({
        setup: DEFAULT_CAM_SETUP,
        tool,
        operation: DEFAULT_FINISHING_OP,
        stock: TEST_STOCK,
        segments: [],
        customBlocks: ['G20'],
      }),
    ).toThrow(/G20/);

    const badGcode = [
      'G20',
      'G28.1',
      'T1 M6',
      'M3 S15000',
      'G1 X10.000 Y0.000 F0',
      'G1 XNaN Y0.000 F300',
      'G98 G83 X0 Y0 Z-5 R1 Q1 F100',
      'G73 X1 Y1 Z-5 R1 Q1 F100',
    ].join('\n');

    const grblLint = lintCamGcode(badGcode, {
      dialect: 'grbl',
      maxSpindleRpm: CARVERA_AIR_MAX_RPM,
    });
    expect(grblLint.ok).toBe(false);
    const codes = new Set(grblLint.issues.map((i) => i.code));
    expect(codes.has('G20_INCH_MODE')).toBe(true);
    expect(codes.has('G28_1_FORBIDDEN')).toBe(true);
    expect(codes.has('CANNED_CYCLE_UNSUPPORTED')).toBe(true);
    expect(codes.has('NON_FINITE_NUMBER')).toBe(true);
    expect(codes.has('INVALID_FEED')).toBe(true);
    expect(codes.has('RPM_EXCEEDED')).toBe(true);
    expect(codes.has('MISSING_G21')).toBe(true);
    expect(codes.has('UNSUPPORTED_M6')).toBe(true);
  });

  it('generates multi-op .nc with Carvera Air M6 modal restate + GRBL M0 changes and linter validation', () => {
    const t1 = { ...(DEFAULT_CAM_TOOLS[0] as CamTool), toolNumber: 1, spindleRpm: 15000 };
    const t3 = { ...(DEFAULT_CAM_TOOLS[2] as CamTool), toolNumber: 3, taperAngleDeg: 30 };
    const airNc = generateMultiOpCamGcode({
      projectName: 'Plate',
      setup: { ...DEFAULT_CAM_SETUP, machine: 'carvera-air', wcsCode: 'G55' },
      stock: TEST_STOCK,
      operations: [
        {
          operation: { ...DEFAULT_FINISHING_OP, id: 'op1', name: 'Pocket 1', toolId: t1.id },
          tool: t1,
          segments: [{ start: { x: 0, y: 0, z: 12 }, end: { x: 0, y: 0, z: 8 }, kind: 'plunge' }],
        },
        {
          operation: { ...DEFAULT_FINISHING_OP, id: 'op2', name: 'Contour 2', toolId: t1.id },
          tool: t1,
          segments: [{ start: { x: 0, y: 0, z: 8 }, end: { x: 10, y: 0, z: 8 }, kind: 'feed' }],
        },
        {
          operation: { ...DEFAULT_FINISHING_OP, id: 'op3', name: 'Chamfer 3', toolId: t3.id },
          tool: t3,
          segments: [{ start: { x: 10, y: 0, z: 8 }, end: { x: 10, y: 5, z: 8 }, kind: 'feed' }],
        },
      ],
    });
    expect(airNc).toContain(CAM_POST_DIALECTS['carvera-air']);
    expect((airNc.match(/;@MKR\|TOOL\|/g) ?? []).length).toBe(2);
    expect((airNc.match(/M6\b/g) ?? []).length).toBe(2);
    expect(airNc).toContain('taper=30.000');
    expect(airNc).toContain('M3 S13000');
    expect(lintCamGcode(airNc, { dialect: 'carvera-air', strictModalAfterM6: true })).toEqual({
      ok: true,
      issues: [],
    });

    const grblNc = generateMultiOpCamGcode({
      projectName: 'Plate',
      setup: { ...DEFAULT_CAM_SETUP, machine: 'grbl', wcsCode: 'G54' },
      stock: TEST_STOCK,
      operations: [
        {
          operation: { ...DEFAULT_FINISHING_OP, id: 'op1', name: 'Pocket 1', toolId: t1.id },
          tool: t1,
          segments: [{ start: { x: 0, y: 0, z: 12 }, end: { x: 5, y: 0, z: 8 }, kind: 'feed' }],
        },
      ],
    });
    expect(grblNc).toContain(CAM_POST_DIALECTS.grbl);
    expect(grblNc).not.toContain('M6');
    expect(lintCamGcode(grblNc, { dialect: 'grbl', strictModalAfterM6: true })).toEqual({
      ok: true,
      issues: [],
    });

    const missingModal = ['G21 G90 G17 G94', 'G54', 'T1 M6', 'G1 X5.000 F200'].join('\n');
    const badLint = lintCamGcode(missingModal, {
      dialect: 'carvera-air',
      strictModalAfterM6: true,
    });
    expect(badLint.ok).toBe(false);
    expect(badLint.issues.some((i) => i.code === 'MISSING_MODAL_AFTER_M6')).toBe(true);
  });

  it('emits taper angle and corner radius in ;@MKR|TOOL header for tapered ball tools', () => {
    const tapered: CamTool = {
      ...(DEFAULT_CAM_TOOLS[0] as CamTool),
      id: 'cc-taper-test',
      name: 'Tapered Ball R0.25',
      kind: 'tapered',
      toolNumber: 105,
      diameterMm: 3.175,
      tipDiameterMm: 0.5,
      taperAngleDeg: 5.4,
    };
    const nc = generateCamGcode({
      setup: DEFAULT_CAM_SETUP,
      tool: tapered,
      operation: DEFAULT_FINISHING_OP,
      stock: TEST_STOCK,
      segments: [{ start: { x: 0, y: 0, z: 12 }, end: { x: 10, y: 0, z: 10 }, kind: 'feed' }],
    });
    expect(nc).toContain('type=tapered ball nose');
    expect(nc).toContain('angle=5.400');
    expect(nc).toContain('cornerradius=0.250');
  });
});
