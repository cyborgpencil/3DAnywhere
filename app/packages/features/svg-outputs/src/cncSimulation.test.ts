import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SKETCH_LAYER_ID,
  createDefaultMachineExportSettings,
  createDefaultSketchLayer,
  type MachineExportSettings,
  type SketchEntity,
  type SketchLayer,
  type SketchNode,
} from '@3da/core';
import { generateMachineOutput } from './hpglWriter';
import {
  CNC_SIM_MAX_MOVES,
  analyzeCncGcode,
  createSimPlaybackEngine,
  formatCutTimeLabel,
} from './cncSimulation';
import type { CncStockBounds } from './types';

function makeStock(w = 60, h = 40, z = 6): CncStockBounds {
  return { minX: 0, minY: 0, maxX: w, maxY: h, widthMm: w, heightMm: h, thicknessMm: z };
}

function addRect(
  out: Record<string, SketchEntity>,
  prefix: string,
  x: number,
  y: number,
  w: number,
  h: number,
  layerId: string,
): void {
  const pts: [number, number][] = [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
  pts.forEach(([px, py], i) => {
    out[`${prefix}p${String(i)}`] = {
      id: `${prefix}p${String(i)}`,
      kind: 'point',
      xMm: px,
      yMm: py,
      construction: false,
      layerId,
    };
  });
  for (let i = 0; i < 4; i += 1) {
    out[`${prefix}l${String(i)}`] = {
      id: `${prefix}l${String(i)}`,
      kind: 'line',
      startPointId: `${prefix}p${String(i)}`,
      endPointId: `${prefix}p${String((i + 1) % 4)}`,
      construction: false,
      layerId,
    };
  }
}

describe('cncSimulation', () => {
  it('flags G0 rapid plunges into uncut material, distinguishes 0.2 note vs 0.8 warning, and merges runs', () => {
    const nc = [
      'G21',
      'G90',
      'M6 T1',
      'G0 Z5.000',
      'G0 X20.000 Y20.000',
      'G0 Z-1.500', // rapid plunge into material! (line 6)
      'G0 X30.000 Y20.000', // rapid move inside material! (line 7)
      'G0 Z5.000',
      'G1 Z-6.200 F300', // 0.2 below 6 mm -> note (line 9)
      'G1 X40.000 F800', // 0.2 below -> merged into note run (line 10)
      'G0 Z5.000',
      'G0 X45.000 Y20.000', // safe move above stock separates the two below-bottom runs
      'G1 Z-6.800 F300', // 0.8 below 6 mm -> warning (line 13)
      'M30',
    ].join('\n');

    const analysis = analyzeCncGcode(nc, makeStock(60, 40, 6));
    expect(analysis.rapidInMaterialCount).toBe(1);
    expect(analysis.belowBottomCount).toBe(2);
    expect(analysis.deepestBelowMm).toBeCloseTo(0.8, 3);
    expect(analysis.belowBottomSeverity).toBe('warning');

    const rapidFlag = analysis.flags.find((f) => f.kind === 'rapid-in-material');
    expect(rapidFlag).toBeDefined();
    expect(rapidFlag?.severity).toBe('warning');
    expect(rapidFlag?.firstLine).toBe(6);
    expect(rapidFlag?.lastLine).toBe(8);
    expect(rapidFlag?.count).toBe(3);

    const noteRun = analysis.flags.find((f) => f.kind === 'below-bottom' && f.firstLine === 9);
    expect(noteRun?.severity).toBe('note');
    expect(noteRun?.lastLine).toBe(11);
    expect(noteRun?.worstValue).toBeCloseTo(0.2, 3);

    const warnRun = analysis.flags.find((f) => f.kind === 'below-bottom' && f.firstLine === 13);
    expect(warnRun?.severity).toBe('warning');
    expect(warnRun?.worstValue).toBeCloseTo(0.8, 3);
  });

  it('computes exact timeline durations including rapid 4000 mm/min, cut feed, and 15 s tool changes', () => {
    const nc = [
      'M6 T1', // +15 s before next move
      'G0 X0 Y0 Z0', // length 0 -> 0 s
      'G1 X20 Y0 F600', // 20 mm at 600 mm/min = 2.0 s
      'G0 X0 Y0', // 20 mm at 4000 mm/min = 0.3 s
      'M6 T2', // +15 s
      'G1 X10 Y0 F300', // 10 mm at 300 mm/min = 2.0 s
    ].join('\n');

    const analysis = analyzeCncGcode(nc, makeStock(60, 40, 6));
    expect(analysis.totalCutTimeSec).toBeCloseTo(15 + 2 + 0.3 + 15 + 2, 5);
    expect(formatCutTimeLabel(358)).toBe('5 min 58 s');
    expect(formatCutTimeLabel(42)).toBe('42 s');
  });

  it('matches incremental forward stateAt with a fresh rebuild from scratch', () => {
    const nc = [
      'M6 T1',
      'G0 Z5',
      'G0 X5 Y20',
      'G1 Z-2 F300',
      'G1 X45 Y20 F800',
      'G1 X45 Y30 F800',
      'G0 Z5',
    ].join('\n');
    const stock = makeStock(60, 40, 6);
    const analysis = analyzeCncGcode(nc, stock, 0.5);

    const incEngine = createSimPlaybackEngine(analysis, 0.5);
    const times = [0, 15.2, 16.5, 18.0, 19.5, analysis.totalCutTimeSec];
    for (const t of times) {
      const incState = incEngine.stateAt(t);
      const freshEngine = createSimPlaybackEngine(analysis, 0.5);
      const freshState = freshEngine.stateAt(t);
      expect(incState.removedVolumeMm3).toBeCloseTo(freshState.removedVolumeMm3, 4);
      expect(incState.paintedCells).toBe(freshState.paintedCells);
      expect(incState.line).toBe(freshState.line);
      expect(incState.toolPos.x).toBeCloseTo(freshState.toolPos.x, 4);
      expect(incState.toolPos.y).toBeCloseTo(freshState.toolPos.y, 4);
    }

    // Rewinding back to 0 clears material cleanly.
    const rewound = incEngine.stateAt(0);
    expect(rewound.removedVolumeMm3).toBe(0);
    expect(rewound.paintedCells).toBe(0);
  });

  it('flags G-code exceeding 200,000 moves as tooLong', () => {
    const lines = new Array<string>(CNC_SIM_MAX_MOVES + 1).fill('G1 X1 F800');
    const analysis = analyzeCncGcode(lines.join('\n'), makeStock());
    expect(analysis.tooLong).toBe(true);
    expect(analysis.timeline).toHaveLength(0);
  });

  it('simulates full real generateMachineOutput for Cut + Pocket plate with 0 rapid flags and expected volume', () => {
    const cutLayer = createDefaultSketchLayer();
    const engLayer: SketchLayer = {
      id: 'layer-eng',
      name: 'Engrave',
      color: '#ff8a3d',
      intent: 'engrave',
    };
    const layers = [cutLayer, engLayer];

    const entities: Record<string, SketchEntity> = {};
    addRect(entities, 'plate', 10, -20, 60, 40, cutLayer.id);
    entities.cCenter = {
      id: 'cCenter',
      kind: 'point',
      xMm: 40,
      yMm: 0,
      construction: false,
      layerId: engLayer.id,
    };
    entities.cCircle = {
      id: 'cCircle',
      kind: 'circle',
      centerPointId: 'cCenter',
      diameterMm: 20,
      construction: false,
      layerId: engLayer.id,
    };

    const sketch: SketchNode = {
      id: 'sk-1',
      kind: 'sketch',
      name: 'Sketch 1',
      parentId: 'comp-1',
      visible: true,
      locked: false,
      planeId: 'plane-xy',
      layers,
      activeLayerId: DEFAULT_SKETCH_LAYER_ID,
      entities,
      dimensions: {},
      constraints: {},
    };

    const baseSettings = createDefaultMachineExportSettings(layers, 'cnc-router', 'Bracket');
    const baseCnc = baseSettings.cnc;
    if (!baseCnc) throw new Error('expected cnc settings');
    const settings: MachineExportSettings = {
      ...baseSettings,
      cnc: {
        ...baseCnc,
        layers: {
          ...baseCnc.layers,
          [engLayer.id]: { operation: 'pocket', depthMm: 2, tool: 't1' },
        },
      },
    };

    const output = generateMachineOutput(sketch, settings, 'Bracket');
    const stock = output.plan.cnc?.stock;
    if (!stock) throw new Error('expected stock bounds');

    const sim = analyzeCncGcode(output.content, stock);
    expect(sim.tooLong).toBe(false);
    expect(sim.rapidInMaterialCount).toBe(0);
    expect(sim.belowBottomCount).toBeGreaterThan(0);
    expect(sim.belowBottomSeverity).toBe('note');
    expect(sim.deepestBelowMm).toBeCloseTo(0.2, 2);

    // Analytical estimate:
    // Outer profile kerf path (63.175 x 43.175 centerline): perimeter ≈ 2*(60+40) + pi*3.175 = 209.975 mm
    // Swept area ≈ 209.975 * 3.175 ≈ 666.67 mm², depth 6 mm => ~4000 mm³
    // Minus 4 tabs of span (3 + 3.175) = 6.175 mm? Wait: tool center spans 6.175 mm, leaving uncut bridge ~3 mm * 3.175 * 1 mm each
    // Plus Ø 20 mm pocket at depth 2 mm: pi * 10^2 * 2 ≈ 628.32 mm³.
    const approxPerimeterVol = (2 * (60 + 40) + Math.PI * 3.175) * 3.175 * 6 - 4 * 3 * 3.175 * 1;
    const approxPocketVol = Math.PI * 10 * 10 * 2;
    const expectedVol = approxPerimeterVol + approxPocketVol;
    const relErr = Math.abs(sim.finalRemovedVolumeMm3 - expectedVol) / expectedVol;
    expect(relErr).toBeLessThan(0.05);
  });
});
