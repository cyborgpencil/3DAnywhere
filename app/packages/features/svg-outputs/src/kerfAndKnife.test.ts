import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SKETCH_LAYER_ID,
  createDefaultMachineExportSettings,
  createDefaultSketchLayer,
  reconcileMachineExportSettings,
  type MachineExportSettings,
  type SketchEntity,
  type SketchLayer,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import {
  applyDragKnifeToPolyline,
  clampKnifeOffsetMm,
  formatHpglPaths,
  generateDragKnifeHpgl,
  generateMachineGcode,
  planMachineExport,
} from './index';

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
  reverse = false,
): void {
  const pts: [number, number][] = reverse
    ? [
        [x, y],
        [x, y + h],
        [x + w, y + h],
        [x + w, y],
      ]
    : [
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

function pathBounds(points: readonly Vec2Mm[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  return { minX, minY, maxX, maxY };
}

function collectLinePoints(
  startMm: Vec2Mm,
  segments: readonly { readonly kind: string; readonly endMm?: Vec2Mm }[],
): Vec2Mm[] {
  const pts = [startMm];
  for (const seg of segments) {
    if (seg.kind === 'line' && seg.endMm) pts.push(seg.endMm);
  }
  return pts;
}

describe('laser kerf offset', () => {
  it('offsets outer square outward and hole square inward by half kerf, leaving kerf 0 unchanged', () => {
    for (const reverse of [false, true]) {
      const ents: Record<string, SketchEntity> = {};
      addRectEntities(ents, 'outer', 0, 0, 40, 40, DEFAULT_SKETCH_LAYER_ID, reverse);
      addRectEntities(ents, 'hole', 15, 15, 10, 10, DEFAULT_SKETCH_LAYER_ID, reverse);
      const sketch = makeSketch(ents);
      const base = createDefaultMachineExportSettings([createDefaultSketchLayer()], 'laser');

      const zeroPlan = planMachineExport(sketch, { ...base, kerfMm: 0 });
      expect(zeroPlan.collapsedHoleCount).toBe(0);
      expect(zeroPlan.paths).toHaveLength(2);
      expect(zeroPlan.paths.every((p) => !p.kerfOffset)).toBe(true);

      const offsetPlan = planMachineExport(sketch, { ...base, kerfMm: 0.2 });
      expect(offsetPlan.collapsedHoleCount).toBe(0);
      expect(offsetPlan.paths).toHaveLength(2);

      const holePath = offsetPlan.paths[0];
      const outerPath = offsetPlan.paths[1];
      expect(holePath?.nestingDepth).toBe(1);
      expect(outerPath?.nestingDepth).toBe(0);
      if (!holePath || !outerPath) throw new Error('expected paths');

      const holeBounds = pathBounds(collectLinePoints(holePath.startMm, holePath.segments));
      expect(holeBounds.minX).toBeCloseTo(15.1, 3);
      expect(holeBounds.minY).toBeCloseTo(15.1, 3);
      expect(holeBounds.maxX).toBeCloseTo(24.9, 3);
      expect(holeBounds.maxY).toBeCloseTo(24.9, 3);

      const outerBounds = pathBounds(collectLinePoints(outerPath.startMm, outerPath.segments));
      expect(outerBounds.minX).toBeCloseTo(-0.1, 3);
      expect(outerBounds.minY).toBeCloseTo(-0.1, 3);
      expect(outerBounds.maxX).toBeCloseTo(40.1, 3);
      expect(outerBounds.maxY).toBeCloseTo(40.1, 3);
    }
  });

  it('counts and skips holes that collapse under the kerf', () => {
    const ents: Record<string, SketchEntity> = {};
    addRectEntities(ents, 'outer', 0, 0, 40, 40);
    addRectEntities(ents, 'tiny', 19.75, 19.75, 0.5, 0.5);
    const sketch = makeSketch(ents);
    const base = createDefaultMachineExportSettings([createDefaultSketchLayer()], 'laser');

    const plan = planMachineExport(sketch, { ...base, kerfMm: 1.0 });
    expect(plan.collapsedHoleCount).toBe(1);
    expect(plan.paths).toHaveLength(1);
    expect(plan.paths[0]?.nestingDepth).toBe(0);
  });
});

describe('drag knife geometry, G-code, and HPGL', () => {
  it('inserts a corner swivel above threshold with arc end along outgoing direction and skips shallow bends', () => {
    const sharp = applyDragKnifeToPolyline(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ],
      false,
      0.5,
      30,
    );
    expect(sharp.swivelLoops).toHaveLength(1);
    const loop = sharp.swivelLoops[0];
    if (!loop) throw new Error('expected swivel loop');
    // loop[0] is the corner (10, 0), loop[1] continues past along +X by 0.5 mm, last aims along +Y.
    expect(loop[0]).toEqual({ x: 10, y: 0 });
    expect(loop[1]?.x).toBeCloseTo(10.5, 6);
    expect(loop[1]?.y).toBeCloseTo(0, 6);
    const arcEnd = loop[loop.length - 1];
    if (!arcEnd) throw new Error('expected arc end');
    expect(arcEnd.x - 10).toBeCloseTo(0, 6);
    expect(arcEnd.y - 0).toBeCloseTo(0.5, 6);
    // Swivel arc steps are at most 10 degrees (~9 steps for 90 deg).
    expect(loop.length).toBeGreaterThanOrEqual(11);

    // 20 deg turn is below 30 deg threshold -> followed directly, no swivel.
    const rad20 = (20 * Math.PI) / 180;
    const shallow = applyDragKnifeToPolyline(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10 + 10 * Math.cos(rad20), y: 10 * Math.sin(rad20) },
      ],
      false,
      0.5,
      30,
    );
    expect(shallow.swivelLoops).toHaveLength(0);
    expect(shallow.pointsMm).toHaveLength(3);
  });

  it('adds closed-loop overcut by blade offset and clamps blade offset minimum to 0.05 mm', () => {
    expect(clampKnifeOffsetMm(0.01)).toBe(0.05);
    expect(clampKnifeOffsetMm(0)).toBe(0.05);

    const closedSq = applyDragKnifeToPolyline(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 },
      ],
      true,
      0.25,
      30,
    );
    expect(closedSq.swivelLoops).toHaveLength(4);
    const endPt = closedSq.pointsMm[closedSq.pointsMm.length - 1];
    const prevPt = closedSq.pointsMm[closedSq.pointsMm.length - 2];
    expect(endPt).toBeDefined();
    expect(prevPt).toBeDefined();
    if (!endPt || !prevPt) return;
    // Last step moves along the first segment direction (+X) by blade offset.
    expect(endPt.x - prevPt.x).toBeCloseTo(0.25, 6);
    expect(endPt.y - prevPt.y).toBeCloseTo(0, 6);
  });

  it('formats exact HPGL text for a 10 mm square at 40 units/mm and generates drag-knife .plt', () => {
    const exact = formatHpglPaths([
      {
        pointsMm: [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
          { x: 10, y: 10 },
          { x: 0, y: 10 },
          { x: 0, y: 0 },
        ],
      },
    ]);
    expect(exact).toBe('IN;SP1;\nPU 0,0;\nPD 400,0,400,400,0,400,0,0;\nPU;SP0;');

    const ents: Record<string, SketchEntity> = {};
    addRectEntities(ents, 'sq', 0, 0, 10, 10);
    const sketch = makeSketch(ents);
    const settings: MachineExportSettings = {
      ...createDefaultMachineExportSettings([createDefaultSketchLayer()], 'drag-knife'),
      knifeFormat: 'hpgl',
    };
    const hpgl = generateDragKnifeHpgl(sketch, settings);
    expect(hpgl.extension).toBe('.plt');
    expect(hpgl.content.startsWith('IN;SP1;')).toBe(true);
    expect(hpgl.content.endsWith('PU;SP0;')).toBe(true);
  });

  it('writes drag-knife G-code with no S words, F1500 feed, Z lifts, M2 end, and Cut-only layer default', () => {
    const cutLayer: SketchLayer = { id: 'l-cut', name: 'Cut', color: '#e5534b', intent: 'cut' };
    const engLayer: SketchLayer = {
      id: 'l-eng',
      name: 'Engrave',
      color: '#ff8a3d',
      intent: 'engrave',
    };
    const ents: Record<string, SketchEntity> = {};
    addRectEntities(ents, 'c', 0, 0, 20, 20, 'l-cut');
    addRectEntities(ents, 'e', 30, 0, 10, 10, 'l-eng');
    const sketch = makeSketch(ents, [cutLayer, engLayer]);

    const settings = createDefaultMachineExportSettings([cutLayer, engLayer], 'drag-knife');
    expect(settings.layers['l-cut']?.enabled).toBe(true);
    expect(settings.layers['l-eng']?.enabled).toBe(false);

    const res = generateMachineGcode(sketch, settings);
    expect(res.plan.paths).toHaveLength(1);
    expect(res.gcode).toContain('; 3DAnywhere · Sketch 1 · Drag knife · GRBL');
    expect(res.gcode).toContain('G21\nG90');
    expect(res.gcode).toContain('G0 Z2');
    expect(res.gcode).toContain('G1 Z-0.6 F1500');
    expect(res.gcode).not.toContain('X30');
    const nonComments = res.gcode
      .split('\n')
      .filter((line) => !line.startsWith(';'))
      .join('\n');
    expect(nonComments).not.toMatch(/\bS\d/i);
    expect(nonComments).not.toMatch(/\bM[345]\b/);
    expect(res.gcode.trim().endsWith('G0 Z2\nM2')).toBe(true);
  });

  it('reconciles old settings without kerfMm or knife fields to step 4 defaults', () => {
    const layers = [createDefaultSketchLayer()];
    const legacy = {
      machine: 'laser',
      controller: 'grbl',
      powerMode: 'm4',
      penLiftMode: 'z',
      penUpZMm: 5,
      penDownZMm: 0,
      penUpServo: 90,
      penDownServo: 30,
      order: 'inside-first',
      fileName: 'old.gcode',
      layers: {
        [DEFAULT_SKETCH_LAYER_ID]: {
          enabled: true,
          powerPercent: 80,
          speedMmPerMin: 600,
          passes: 2,
        },
      },
    } as MachineExportSettings;
    const reconciled = reconcileMachineExportSettings(legacy, layers);
    expect(reconciled.kerfMm).toBe(0);
    expect(reconciled.knifeFormat).toBe('gcode');
    expect(reconciled.knifeOffsetMm).toBe(0.25);
    expect(reconciled.knifeSwivelDeg).toBe(30);
    expect(reconciled.knifeDownZMm).toBe(-0.6);
    expect(reconciled.knifeUpZMm).toBe(2);
  });
});
