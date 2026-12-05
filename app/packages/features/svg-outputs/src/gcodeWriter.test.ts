import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SKETCH_LAYER_ID,
  createDefaultMachineExportSettings,
  createDefaultSketchLayer,
  type MachineExportSettings,
  type SketchEntity,
  type SketchLayer,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import { evaluateCubicBezier, generateMachineGcode } from './index';

function makeSketch(
  entities: Record<string, SketchEntity>,
  layers: readonly SketchLayer[] = [createDefaultSketchLayer()],
): SketchNode {
  return {
    id: 'sk-1',
    kind: 'sketch',
    name: 'Sketch 1',
    parentId: 'comp-1',
    visible: true,
    locked: false,
    planeId: 'plane-xy',
    layers,
    activeLayerId: layers[0]?.id ?? DEFAULT_SKETCH_LAYER_ID,
    entities,
    dimensions: {},
    constraints: {},
  };
}

function addRectEntities(
  out: Record<string, SketchEntity>,
  prefix: string,
  x: number,
  y: number,
  w: number,
  h: number,
  layerId?: string,
  extra?: { construction?: boolean; reference?: boolean },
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
      construction: Boolean(extra?.construction),
      reference: extra?.reference,
      layerId,
    };
  });
  for (let i = 0; i < 4; i += 1) {
    out[`${prefix}l${String(i)}`] = {
      id: `${prefix}l${String(i)}`,
      kind: 'line',
      startPointId: `${prefix}p${String(i)}`,
      endPointId: `${prefix}p${String((i + 1) % 4)}`,
      construction: Boolean(extra?.construction),
      reference: extra?.reference,
      layerId,
    };
  }
}

function pointToSegmentDist(pt: Vec2Mm, a: Vec2Mm, b: Vec2Mm): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) return Math.hypot(pt.x - a.x, pt.y - a.y);
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
  return Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
}

function minDistToPolyline(pt: Vec2Mm, poly: readonly Vec2Mm[]): number {
  let best = Infinity;
  for (let i = 1; i < poly.length; i += 1) {
    const a = poly[i - 1];
    const b = poly[i];
    if (!a || !b) continue;
    const d = pointToSegmentDist(pt, a, b);
    if (d < best) best = d;
  }
  return best;
}

describe('svg-outputs G-code writer and planner', () => {
  it('emits controller-specific headers, power scaling, M3 vs M4, and Y-up coordinates', () => {
    const ents: Record<string, SketchEntity> = {};
    addRectEntities(ents, 'r', 0, 10, 20, 15);
    const sketch = makeSketch(ents);
    const base = createDefaultMachineExportSettings([createDefaultSketchLayer()], 'laser', 'Plate');

    const grbl = generateMachineGcode(sketch, { ...base, controller: 'grbl', powerMode: 'm4' });
    expect(grbl.gcode).toContain('; 3DAnywhere · Sketch 1 · Laser · GRBL');
    expect(grbl.gcode).toContain('G21\nG90\nG17\nM5');
    expect(grbl.gcode).toContain('M4 S800');
    expect(grbl.gcode).toContain('Y25'); // Y up stays positive
    expect(grbl.gcode.trim().endsWith('M2')).toBe(true);

    const smoothie = generateMachineGcode(sketch, {
      ...base,
      controller: 'smoothie',
      powerMode: 'm3',
    });
    expect(smoothie.gcode).toContain('; 3DAnywhere · Sketch 1 · Laser · Smoothie');
    expect(smoothie.gcode).toContain('M3 S800');

    const marlin = generateMachineGcode(sketch, {
      ...base,
      controller: 'marlin',
      powerMode: 'm3',
    });
    expect(marlin.gcode).toContain('; 3DAnywhere · Sketch 1 · Laser · Marlin');
    expect(marlin.gcode).toContain('M3 S204'); // 80% of 255 = 204
    expect(marlin.gcode).not.toContain('G17');

    const linuxcnc = generateMachineGcode(sketch, {
      ...base,
      controller: 'linuxcnc',
      powerMode: 'm4',
    });
    expect(linuxcnc.gcode).toContain('(3DAnywhere');
    expect(linuxcnc.gcode).toContain('M4 S800');
  });

  it('outputs G2/G3 arcs on supporting posts and flattens arcs within 0.01 mm on Marlin', () => {
    const ccwSketch = makeSketch({
      p0: { id: 'p0', kind: 'point', xMm: 10, yMm: 0, construction: false },
      p1: { id: 'p1', kind: 'point', xMm: 0, yMm: 10, construction: false },
      pm: {
        id: 'pm',
        kind: 'point',
        xMm: 10 * Math.SQRT1_2,
        yMm: 10 * Math.SQRT1_2,
        construction: false,
      },
      a1: {
        id: 'a1',
        kind: 'arc',
        startPointId: 'p0',
        endPointId: 'p1',
        midPointId: 'pm',
        construction: false,
      },
    });
    const base = createDefaultMachineExportSettings([createDefaultSketchLayer()], 'laser');
    const grblCcw = generateMachineGcode(ccwSketch, { ...base, controller: 'grbl' });
    expect(grblCcw.gcode).toMatch(/G3 X0 Y10 I-10 J0/);

    // Flip mid point to the bottom-left / CW side to verify G2
    const cwSketch = makeSketch({
      p0: { id: 'p0', kind: 'point', xMm: 10, yMm: 0, construction: false },
      p1: { id: 'p1', kind: 'point', xMm: 0, yMm: 10, construction: false },
      pm: {
        id: 'pm',
        kind: 'point',
        xMm: -10 * Math.SQRT1_2,
        yMm: -10 * Math.SQRT1_2,
        construction: false,
      },
      a1: {
        id: 'a1',
        kind: 'arc',
        startPointId: 'p0',
        endPointId: 'p1',
        midPointId: 'pm',
        construction: false,
      },
    });
    const grblCw = generateMachineGcode(cwSketch, { ...base, controller: 'grbl' });
    expect(grblCw.gcode).toMatch(/G2 X0 Y10 I-10 J0/);

    const marlinArc = generateMachineGcode(ccwSketch, { ...base, controller: 'marlin' });
    expect(marlinArc.gcode).not.toMatch(/\bG2\b|\bG3\b/);
    const g1Coords = [...marlinArc.gcode.matchAll(/^G1 X([\d.-]+) Y([\d.-]+)/gm)].map((m) => ({
      x: Number(m[1]),
      y: Number(m[2]),
    }));
    expect(g1Coords.length).toBeGreaterThan(5);
    for (const pt of g1Coords) {
      expect(Math.abs(Math.hypot(pt.x, pt.y) - 10)).toBeLessThanOrEqual(0.011);
    }
  });

  it('outputs a circle as two G3 arcs and flattens on Marlin', () => {
    const sketch = makeSketch({
      c0: { id: 'c0', kind: 'point', xMm: 20, yMm: 15, construction: false },
      cir: { id: 'cir', kind: 'circle', centerPointId: 'c0', diameterMm: 10, construction: false },
    });
    const base = createDefaultMachineExportSettings([createDefaultSketchLayer()], 'laser');
    const onePass: MachineExportSettings = {
      ...base,
      layers: {
        [DEFAULT_SKETCH_LAYER_ID]: {
          enabled: true,
          powerPercent: 80,
          speedMmPerMin: 600,
          passes: 1,
        },
      },
    };
    const grbl = generateMachineGcode(sketch, { ...onePass, controller: 'grbl' });
    const g3Matches = grbl.gcode.match(/^G3 /gm) ?? [];
    expect(g3Matches).toHaveLength(2);
    expect(grbl.gcode).toContain('G0 X25 Y15');
    expect(grbl.gcode).toContain('G3 X15 Y15 I-5 J0');
    expect(grbl.gcode).toContain('G3 X25 Y15 I5 J0');

    const marlin = generateMachineGcode(sketch, { ...onePass, controller: 'marlin' });
    expect(marlin.gcode).not.toContain('G3 ');
    const g1Matches = marlin.gcode.match(/^G1 X/gm) ?? [];
    expect(g1Matches.length).toBeGreaterThan(16);
  });

  it('flattens splines within 0.01 mm chord tolerance', () => {
    const p0 = { x: 0, y: 0 };
    const p1 = { x: 10, y: 30 };
    const p2 = { x: 40, y: -20 };
    const p3 = { x: 50, y: 10 };
    const sketch = makeSketch({
      sp0: { id: 'sp0', kind: 'point', xMm: p0.x, yMm: p0.y, construction: false },
      sp1: { id: 'sp1', kind: 'point', xMm: p1.x, yMm: p1.y, construction: false },
      sp2: { id: 'sp2', kind: 'point', xMm: p2.x, yMm: p2.y, construction: false },
      sp3: { id: 'sp3', kind: 'point', xMm: p3.x, yMm: p3.y, construction: false },
      spl: {
        id: 'spl',
        kind: 'spline',
        controlPointIds: ['sp0', 'sp1', 'sp2', 'sp3'],
        construction: false,
      },
    });
    const base = createDefaultMachineExportSettings([createDefaultSketchLayer()], 'laser');
    const res = generateMachineGcode(sketch, base);
    const poly: Vec2Mm[] = [p0];
    for (const m of res.gcode.matchAll(/^G1 X([\d.-]+) Y([\d.-]+)/gm)) {
      poly.push({ x: Number(m[1]), y: Number(m[2]) });
    }
    expect(poly.length).toBeGreaterThan(10);
    for (let i = 0; i <= 50; i += 1) {
      const sample = evaluateCubicBezier(p0, p1, p2, p3, i / 50);
      expect(minDistToPolyline(sample, poly)).toBeLessThanOrEqual(0.01);
    }
  });

  it('orders holes inside a plate first, repeats passes, skips Off layers, and skips construction/reference', () => {
    const cutLayer: SketchLayer = { id: 'l-cut', name: 'Cut', color: '#e5534b', intent: 'cut' };
    const engLayer: SketchLayer = {
      id: 'l-eng',
      name: 'Engrave',
      color: '#ff8a3d',
      intent: 'engrave',
    };
    const offLayer: SketchLayer = { id: 'l-off', name: 'Draw', color: '#a371f7', intent: 'draw' };

    const ents: Record<string, SketchEntity> = {};
    // Drawn outer plate FIRST, hole SECOND, plus construction & reference & Off-layer items
    addRectEntities(ents, 'outer', 0, 0, 60, 40, 'l-cut');
    ents.c0 = { id: 'c0', kind: 'point', xMm: 20, yMm: 20, construction: false, layerId: 'l-eng' };
    ents.hole = {
      id: 'hole',
      kind: 'circle',
      centerPointId: 'c0',
      diameterMm: 10,
      construction: false,
      layerId: 'l-eng',
    };
    addRectEntities(ents, 'con', 70, 0, 10, 10, 'l-cut', { construction: true });
    addRectEntities(ents, 'ref', 90, 0, 10, 10, 'l-cut', { reference: true });
    addRectEntities(ents, 'off', 110, 0, 10, 10, 'l-off');

    const sketch = makeSketch(ents, [cutLayer, engLayer, offLayer]);
    const settings: MachineExportSettings = {
      ...createDefaultMachineExportSettings([cutLayer, engLayer, offLayer], 'laser'),
      layers: {
        'l-cut': { enabled: true, powerPercent: 80, speedMmPerMin: 600, passes: 2 },
        'l-eng': { enabled: true, powerPercent: 30, speedMmPerMin: 3000, passes: 1 },
        'l-off': { enabled: false, powerPercent: 50, speedMmPerMin: 1800, passes: 1 },
      },
    };

    const res = generateMachineGcode(sketch, settings);
    expect(res.plan.paths.map((p) => p.layerName)).toEqual(['Engrave', 'Cut']);
    expect(res.gcode).not.toContain('X70');
    expect(res.gcode).not.toContain('X90');
    expect(res.gcode).not.toContain('X110');
    expect(res.gcode).toContain('F3000');
    expect(res.gcode).toContain('F600');
    // Inside-first: circle (G3) comes before outer rectangle (X60)
    expect(res.gcode.indexOf('G3 ')).toBeLessThan(res.gcode.indexOf('X60'));
    // Outer rectangle has 2 passes -> 2 moves to X60 Y0
    expect(res.gcode.match(/G1 X60 Y0/g)).toHaveLength(2);

    const asDrawn = generateMachineGcode(sketch, { ...settings, order: 'as-drawn' });
    expect(asDrawn.plan.paths.map((p) => p.layerName)).toEqual(['Cut', 'Engrave']);
  });

  it('writes pen plotter Z lift and servo commands', () => {
    const ents: Record<string, SketchEntity> = {};
    addRectEntities(ents, 'r', 0, 0, 10, 10);
    const sketch = makeSketch(ents);
    const base = createDefaultMachineExportSettings([createDefaultSketchLayer()], 'pen-plotter');

    const zRes = generateMachineGcode(sketch, {
      ...base,
      penLiftMode: 'z',
      penUpZMm: 6,
      penDownZMm: -0.5,
    });
    expect(zRes.gcode).toContain('G0 Z6');
    expect(zRes.gcode).toContain('G1 Z-0.5 F1800');
    expect(zRes.gcode).not.toContain('M4');

    const servoGrbl = generateMachineGcode(sketch, {
      ...base,
      controller: 'grbl',
      penLiftMode: 'servo',
      penUpServo: 95,
      penDownServo: 25,
    });
    expect(servoGrbl.gcode).toContain('M3 S95');
    expect(servoGrbl.gcode).toContain('M3 S25');

    const servoMarlin = generateMachineGcode(sketch, {
      ...base,
      controller: 'marlin',
      penLiftMode: 'servo',
      penUpServo: 95,
      penDownServo: 25,
    });
    expect(servoMarlin.gcode).toContain('M280 P0 S95');
    expect(servoMarlin.gcode).toContain('M280 P0 S25');
  });
});
