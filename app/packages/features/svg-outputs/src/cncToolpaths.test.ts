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
import {
  computeDepthPasses,
  generateCncGcode,
  generateMachineOutput,
  planCncToolpaths,
  signedAreaMm2,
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

function addRect(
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

function bbox(points: readonly Vec2Mm[]) {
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
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

function cncSettingsFor(
  layers: readonly SketchLayer[],
  overrides: Partial<NonNullable<MachineExportSettings['cnc']>> = {},
): MachineExportSettings {
  const base = createDefaultMachineExportSettings(layers, 'cnc-router', 'Bracket');
  const baseCnc = base.cnc;
  if (!baseCnc) throw new Error('expected cnc defaults');
  return {
    ...base,
    cnc: {
      ...baseCnc,
      ...overrides,
      layers: {
        ...baseCnc.layers,
        ...overrides.layers,
      },
    },
  };
}

describe('CNC toolpaths and Carvera Air G-code', () => {
  it('offsets a 20 mm square with T1 outward to 23.175 mm and inward to 16.825 mm', () => {
    const ents: Record<string, SketchEntity> = {};
    addRect(ents, 'sq', 0, 0, 20, 20);
    const layers = [createDefaultSketchLayer()];
    const sketch = makeSketch(ents, layers);

    const outPlan = planCncToolpaths(
      sketch,
      cncSettingsFor(layers, {
        layers: { 'layer-cut': { operation: 'profile-outside', depthMm: 6.2, tool: 't1' } },
      }),
    );
    const outRing = outPlan.toolGroups[0]?.operations[0]?.rings[0];
    if (!outRing) throw new Error('expected outRing');
    const outBox = bbox(outRing);
    expect(outBox.width).toBeCloseTo(23.175, 2);
    expect(outBox.height).toBeCloseTo(23.175, 2);

    const inPlan = planCncToolpaths(
      sketch,
      cncSettingsFor(layers, {
        layers: { 'layer-cut': { operation: 'profile-inside', depthMm: 6.2, tool: 't1' } },
      }),
    );
    const inRing = inPlan.toolGroups[0]?.operations[0]?.rings[0];
    if (!inRing) throw new Error('expected inRing');
    const inBox = bbox(inRing);
    expect(inBox.width).toBeCloseTo(16.825, 2);
    expect(inBox.height).toBeCloseTo(16.825, 2);
  });

  it('offsets holes inward for Profile outside, cuts holes first, and attaches tabs only to outer loop', () => {
    const ents: Record<string, SketchEntity> = {};
    addRect(ents, 'outer', 0, 0, 60, 40);
    addRect(ents, 'hole', 20, 10, 20, 20);
    const layers = [createDefaultSketchLayer()];
    const sketch = makeSketch(ents, layers);

    const plan = planCncToolpaths(sketch, cncSettingsFor(layers));
    const ops = plan.toolGroups[0]?.operations ?? [];
    expect(ops).toHaveLength(2);
    expect(ops[0]?.isHole).toBe(true);
    expect(ops[1]?.isHole).toBe(false);
    expect(ops[0]?.tabs).toHaveLength(0);
    expect(ops[1]?.tabs).toHaveLength(4);

    const holeRing = ops[0]?.rings[0];
    const outerRing = ops[1]?.rings[0];
    if (!holeRing || !outerRing) throw new Error('expected hole and outer rings');
    const holeBox = bbox(holeRing);
    expect(holeBox.width).toBeCloseTo(16.825, 2);
    const outerBox = bbox(outerRing);
    expect(outerBox.width).toBeCloseTo(63.175, 2);
  });

  it('clears a 10 mm square pocket with T1 into multiple rings and drops/counts pockets smaller than the tool', () => {
    const ents: Record<string, SketchEntity> = {};
    addRect(ents, 'pk', 0, 0, 10, 10);
    addRect(ents, 'tiny', 20, 0, 2, 2);
    const layers = [createDefaultSketchLayer()];
    const sketch = makeSketch(ents, layers);

    const plan = planCncToolpaths(
      sketch,
      cncSettingsFor(layers, {
        layers: { 'layer-cut': { operation: 'pocket', depthMm: 2, tool: 't1' } },
      }),
    );
    expect(plan.droppedCount).toBe(1);
    expect(plan.warnings.some((w) => w.includes('1 pocket or profile was dropped'))).toBe(true);
    const ops = plan.toolGroups[0]?.operations ?? [];
    expect(ops).toHaveLength(1);
    expect(ops[0]?.rings.length).toBeGreaterThanOrEqual(3);
  });

  it('computes depth passes for depth 6.2 mm and step-down 1 mm ending exactly at -6.2', () => {
    expect(computeDepthPasses(6.2, 1)).toEqual([-1, -2, -3, -4, -5, -6, -6.2]);
    expect(computeDepthPasses(3, 1)).toEqual([-1, -2, -3]);
    expect(computeDepthPasses(0.3, 1)).toEqual([-0.3]);
  });

  it('orients outer loop CCW for Climb and CW for Conventional', () => {
    const ents: Record<string, SketchEntity> = {};
    addRect(ents, 'sq', 0, 0, 20, 20);
    const layers = [createDefaultSketchLayer()];
    const sketch = makeSketch(ents, layers);

    const climbPlan = planCncToolpaths(sketch, cncSettingsFor(layers, { climb: true }));
    const climbRing = climbPlan.toolGroups[0]?.operations[0]?.rings[0];
    if (!climbRing) throw new Error('expected climb ring');
    expect(signedAreaMm2(climbRing)).toBeGreaterThan(0);

    const convPlan = planCncToolpaths(sketch, cncSettingsFor(layers, { climb: false }));
    const convRing = convPlan.toolGroups[0]?.operations[0]?.rings[0];
    if (!convRing) throw new Error('expected conventional ring');
    expect(signedAreaMm2(convRing)).toBeLessThan(0);
  });

  it('emits 4 tabs at Z -(depth - 1) inside tab spans and omits them when Tabs Off', () => {
    const ents: Record<string, SketchEntity> = {};
    addRect(ents, 'sq', 0, 0, 40, 40);
    const layers = [createDefaultSketchLayer()];
    const sketch = makeSketch(ents, layers);

    const withTabs = generateCncGcode(sketch, cncSettingsFor(layers, { tabsEnabled: true }));
    expect(withTabs.extension).toBe('.nc');
    expect(withTabs.plan.cnc?.tabs).toHaveLength(4);
    // Passes -6 and -6.2 go deeper than -5.2 -> 4 tabs * 2 passes = 8 Z-5.200 lifts
    const tabLifts = withTabs.content.match(/G1 Z-5\.200/g) ?? [];
    expect(tabLifts).toHaveLength(8);
    expect(withTabs.content).toContain('G1 Z-6.200');

    const noTabs = generateCncGcode(sketch, cncSettingsFor(layers, { tabsEnabled: false }));
    expect(noTabs.plan.cnc?.tabs).toHaveLength(0);
    expect(noTabs.content).not.toContain('Z-5.200');
  });

  it('orders pockets -> engraves -> profiles within a tool and orders tools T1, T2, T3', () => {
    const cutLayer: SketchLayer = { id: 'l-cut', name: 'Cut', color: '#e5534b', intent: 'cut' };
    const pkLayer: SketchLayer = {
      id: 'l-pk',
      name: 'Pocket',
      color: '#ff8a3d',
      intent: 'engrave',
    };
    const engLayer: SketchLayer = {
      id: 'l-eng',
      name: 'Engrave',
      color: '#e3b341',
      intent: 'score',
    };
    const t2Layer: SketchLayer = { id: 'l-t2', name: 'Heavy', color: '#a371f7', intent: 'draw' };
    const layers = [cutLayer, pkLayer, engLayer, t2Layer];

    const ents: Record<string, SketchEntity> = {};
    addRect(ents, 'cut', 0, 0, 60, 40, 'l-cut');
    addRect(ents, 'pk', 10, 10, 15, 15, 'l-pk');
    addRect(ents, 't2', 80, 0, 20, 20, 'l-t2');
    ents.e0 = { id: 'e0', kind: 'point', xMm: 35, yMm: 20, construction: false, layerId: 'l-eng' };
    ents.e1 = { id: 'e1', kind: 'point', xMm: 50, yMm: 20, construction: false, layerId: 'l-eng' };
    ents.el = {
      id: 'el',
      kind: 'line',
      startPointId: 'e0',
      endPointId: 'e1',
      construction: false,
      layerId: 'l-eng',
    };
    const sketch = makeSketch(ents, layers);

    const out = generateMachineOutput(
      sketch,
      cncSettingsFor(layers, {
        layers: {
          'l-cut': { operation: 'profile-outside', depthMm: 6.2, tool: 't1' },
          'l-pk': { operation: 'pocket', depthMm: 2, tool: 't1' },
          'l-eng': { operation: 'engrave', depthMm: 0.3, tool: 't1' },
          'l-t2': { operation: 'profile-outside', depthMm: 6.2, tool: 't2' },
        },
      }),
      'TestPart.3da',
    );
    expect(out.extension).toBe('.nc');
    const t1Ops = out.plan.cnc?.toolGroups[0]?.operations.map((o) => o.operation);
    expect(t1Ops).toEqual(['pocket', 'engrave', 'profile-outside']);
    expect(out.plan.cnc?.toolGroups.map((g) => g.toolId)).toEqual(['t1', 't2']);

    const m6t1 = out.content.indexOf('M6 T1');
    const m3 = out.content.indexOf('M3 S12000');
    const m6t2 = out.content.indexOf('M6 T2');
    expect(m6t1).toBeGreaterThan(-1);
    expect(m3).toBeGreaterThan(m6t1);
    expect(m6t2).toBeGreaterThan(m3);
    expect(out.content).not.toContain('M6 T3');

    const nonComments = out.content
      .split('\n')
      .filter((line) => !line.startsWith(';'))
      .join('\n');
    expect(nonComments).toContain('G21\nG90\nG17\nG54');
    expect(nonComments).not.toMatch(/\bG41\b|\bG42\b|\bG2\b|\bG3\b/);
    expect(nonComments.trim().endsWith('M30')).toBe(true);
    const sTokens = nonComments.match(/\bS\d+/g) ?? [];
    expect(sTokens.every((s) => s === 'S12000')).toBe(true);
  });

  it('computes stock bounds and emits warnings when exceeding Carvera Air 300 x 200 mm work area', () => {
    const ents: Record<string, SketchEntity> = {};
    addRect(ents, 'big', 0, 0, 310, 100);
    const layers = [createDefaultSketchLayer()];
    const sketch = makeSketch(ents, layers);

    const plan = planCncToolpaths(sketch, cncSettingsFor(layers, { stockMarginMm: 5 }));
    expect(plan.stock?.widthMm).toBeCloseTo(320, 3);
    expect(plan.stock?.heightMm).toBeCloseTo(110, 3);
    expect(plan.stockExceedsWorkArea).toBe(true);
    expect(plan.warnings.some((w) => w.includes('300 × 200 × 130 mm'))).toBe(true);
  });

  it('uses custom CAM tool specs and inline overrides for toolpaths and G-code headers', () => {
    const ents: Record<string, SketchEntity> = {};
    addRect(ents, 'sq', 0, 0, 40, 40);
    const layers = [createDefaultSketchLayer()];
    const sketch = makeSketch(ents, layers);
    const layerId = layers[0]?.id ?? 'layer-1';
    const out = generateCncGcode(
      sketch,
      cncSettingsFor(layers, {
        layers: {
          [layerId]: {
            operation: 'profile-outside',
            depthMm: 2,
            tool: 'cc-taper-1',
            toolSpec: {
              id: 'cc-taper-1',
              number: 105,
              label: 'T105 · Tapered 5.4°',
              shortLabel: 'T105 · Tapered 5.4°',
              kind: 'tapered',
              diameterMm: 3.175,
              angleDeg: 5.4,
              tipDiameterMm: 0.5,
            },
          },
        },
      }),
    );
    expect(out.content).toContain('M6 T105');
    expect(out.content).toContain('Tapered');
    expect(out.plan.cnc?.toolGroups[0]?.toolNumber).toBe(105);
    expect(out.plan.cnc?.toolGroups[0]?.toolSpec?.kind).toBe('tapered');
  });
});
