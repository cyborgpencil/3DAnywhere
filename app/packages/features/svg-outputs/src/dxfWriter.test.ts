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
import { evaluateCubicBezier, generateMachineDxf, generateMachineOutput } from './index';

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

describe('dxfWriter (ASCII DXF R12 AC1009)', () => {
  it('writes exact DXF R12 text for a 10 mm square on one Cut layer', () => {
    const ents: Record<string, SketchEntity> = {};
    addRectEntities(ents, 'sq', 0, 0, 10, 10);
    const sketch = makeSketch(ents);
    const settings: MachineExportSettings = {
      ...createDefaultMachineExportSettings([createDefaultSketchLayer()], 'drag-knife'),
      knifeFormat: 'dxf',
    };

    const res = generateMachineOutput(sketch, settings);
    expect(res.extension).toBe('.dxf');
    expect(res.content).not.toContain('\r');

    const expected = [
      '0',
      'SECTION',
      '2',
      'HEADER',
      '9',
      '$ACADVER',
      '1',
      'AC1009',
      '9',
      '$INSUNITS',
      '70',
      '4',
      '0',
      'ENDSEC',
      '0',
      'SECTION',
      '2',
      'TABLES',
      '0',
      'TABLE',
      '2',
      'LAYER',
      '70',
      '1',
      '0',
      'LAYER',
      '2',
      'Cut',
      '70',
      '0',
      '62',
      '1',
      '6',
      'CONTINUOUS',
      '0',
      'ENDTAB',
      '0',
      'ENDSEC',
      '0',
      'SECTION',
      '2',
      'ENTITIES',
      '0',
      'POLYLINE',
      '8',
      'Cut',
      '66',
      '1',
      '70',
      '1',
      '0',
      'VERTEX',
      '8',
      'Cut',
      '10',
      '0.0000',
      '20',
      '0.0000',
      '0',
      'VERTEX',
      '8',
      'Cut',
      '10',
      '10.0000',
      '20',
      '0.0000',
      '0',
      'VERTEX',
      '8',
      'Cut',
      '10',
      '10.0000',
      '20',
      '10.0000',
      '0',
      'VERTEX',
      '8',
      'Cut',
      '10',
      '0.0000',
      '20',
      '10.0000',
      '0',
      'SEQEND',
      '8',
      'Cut',
      '0',
      'ENDSEC',
      '0',
      'EOF',
    ].join('\n');

    expect(res.content).toBe(expected);
  });

  it('writes a circle as a CIRCLE entity and arc corners with vertex bulge (negative for CW)', () => {
    const circleSketch = makeSketch({
      c0: { id: 'c0', kind: 'point', xMm: 20, yMm: 15, construction: false },
      cir: { id: 'cir', kind: 'circle', centerPointId: 'c0', diameterMm: 10, construction: false },
    });
    const base = {
      ...createDefaultMachineExportSettings([createDefaultSketchLayer()], 'laser'),
      laserFormat: 'dxf' as const,
    };
    const circleDxf = generateMachineDxf(circleSketch, base).content;
    expect(circleDxf).toContain('\n0\nCIRCLE\n8\nCut\n10\n20.0000\n20\n15.0000\n40\n5.0000\n');

    // CCW quarter arc from (10, 0) to (0, 10) -> bulge = tan(pi/8) = 0.4142
    const ccwArcSketch = makeSketch({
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
    const ccwDxf = generateMachineDxf(ccwArcSketch, base).content;
    expect(ccwDxf).toContain('0\nPOLYLINE\n8\nCut\n66\n1\n70\n0\n');
    expect(ccwDxf).toContain('10\n10.0000\n20\n0.0000\n42\n0.4142\n');

    // CW quarter arc from (0, 10) to (10, 0) -> bulge = -tan(pi/8) = -0.4142
    const cwArcSketch = makeSketch({
      p0: { id: 'p0', kind: 'point', xMm: 0, yMm: 10, construction: false },
      p1: { id: 'p1', kind: 'point', xMm: 10, yMm: 0, construction: false },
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
    const cwDxf = generateMachineDxf(cwArcSketch, base).content;
    expect(cwDxf).toContain('10\n0.0000\n20\n10.0000\n42\n-0.4142\n');
  });

  it('reduces layer names, enforces uniqueness <= 31 chars, applies intent colours, and omits disabled layers', () => {
    const longBase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ_12345';
    const layers: SketchLayer[] = [
      { id: 'l1', name: `${longBase}_A`, color: '#e5534b', intent: 'cut' },
      { id: 'l2', name: `${longBase}_B`, color: '#ff8a3d', intent: 'engrave' },
      { id: 'l3', name: 'Score / Fold!', color: '#e3b341', intent: 'score' },
      { id: 'l4', name: 'Draw (Ref)', color: '#a371f7', intent: 'draw' },
    ];
    const ents: Record<string, SketchEntity> = {};
    addRectEntities(ents, 'a', 0, 0, 10, 10, 'l1');
    addRectEntities(ents, 'b', 20, 0, 10, 10, 'l2');
    addRectEntities(ents, 'c', 40, 0, 10, 10, 'l3');
    addRectEntities(ents, 'd', 60, 0, 10, 10, 'l4');
    const sketch = makeSketch(ents, layers);
    const settings: MachineExportSettings = {
      ...createDefaultMachineExportSettings(layers, 'laser'),
      laserFormat: 'dxf',
      layers: {
        l1: { enabled: true, powerPercent: 80, speedMmPerMin: 600, passes: 2 },
        l2: { enabled: true, powerPercent: 30, speedMmPerMin: 3000, passes: 1 },
        l3: { enabled: true, powerPercent: 15, speedMmPerMin: 2400, passes: 1 },
        l4: { enabled: false, powerPercent: 50, speedMmPerMin: 1800, passes: 1 },
      },
    };

    const dxf = generateMachineDxf(sketch, settings).content;
    const expectedL1 = longBase.slice(0, 31);
    const expectedL2 = `${longBase.slice(0, 29)}_2`;
    expect(expectedL1).toHaveLength(31);
    expect(expectedL2).toHaveLength(31);
    expect(dxf).toContain(`2\n${expectedL1}\n70\n0\n62\n1\n`);
    expect(dxf).toContain(`2\n${expectedL2}\n70\n0\n62\n30\n`);
    expect(dxf).toContain('2\nScore_Fold\n70\n0\n62\n2\n');
    expect(dxf).not.toContain('Draw_Ref');
    expect(dxf).not.toContain('60.0000');
  });

  it('writes raw paths for Drag knife DXF (no swivel/overcut), offsets Laser DXF by Kerf, and flattens splines at 0.01 mm', () => {
    const ents: Record<string, SketchEntity> = {};
    addRectEntities(ents, 'outer', 0, 0, 40, 40);
    addRectEntities(ents, 'hole', 15, 15, 10, 10);
    const sketch = makeSketch(ents);

    // Drag knife DXF: raw 4-vertex square + 4-vertex hole, no swivel loops and no overcut.
    const knifeDxfSettings: MachineExportSettings = {
      ...createDefaultMachineExportSettings([createDefaultSketchLayer()], 'drag-knife'),
      knifeFormat: 'dxf',
      knifeOffsetMm: 0.5,
      knifeSwivelDeg: 30,
    };
    const knifeOut = generateMachineOutput(sketch, knifeDxfSettings);
    expect(knifeOut.extension).toBe('.dxf');
    expect(knifeOut.plan.paths.every((p) => (p.swivelLoops?.length ?? 0) === 0)).toBe(true);
    expect(knifeOut.content.match(/\n0\nVERTEX\n/g)).toHaveLength(8);
    expect(knifeOut.content).not.toContain('40.5000');

    // Laser DXF with Kerf 0.1 mm -> half-kerf 0.05 mm outward on outer, inward on hole.
    const laserDxfSettings: MachineExportSettings = {
      ...createDefaultMachineExportSettings([createDefaultSketchLayer()], 'laser'),
      laserFormat: 'dxf',
      kerfMm: 0.1,
    };
    const laserOut = generateMachineOutput(sketch, laserDxfSettings);
    expect(laserOut.extension).toBe('.dxf');
    expect(laserOut.content).toContain('-0.0500');
    expect(laserOut.content).toContain('40.0500');
    expect(laserOut.content).toContain('15.0500');
    expect(laserOut.content).toContain('24.9500');

    // Spline flattening at 0.01 mm chord tolerance.
    const p0 = { x: 0, y: 0 };
    const p1 = { x: 10, y: 30 };
    const p2 = { x: 40, y: -20 };
    const p3 = { x: 50, y: 10 };
    const splineSketch = makeSketch({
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
    const splineOut = generateMachineOutput(splineSketch, {
      ...laserDxfSettings,
      kerfMm: 0,
    });
    const vertexMatches = [
      ...splineOut.content.matchAll(/0\nVERTEX\n8\nCut\n10\n([\d.-]+)\n20\n([\d.-]+)/g),
    ].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
    expect(vertexMatches.length).toBeGreaterThan(10);
    const midSample = evaluateCubicBezier(p0, p1, p2, p3, 0.5);
    const minDist = Math.min(
      ...vertexMatches.map((v) => Math.hypot(v.x - midSample.x, v.y - midSample.y)),
    );
    expect(minDist).toBeLessThan(0.5);
  });
});
