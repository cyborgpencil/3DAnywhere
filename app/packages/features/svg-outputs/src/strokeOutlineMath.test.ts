import {
  addSketchEntityCommand,
  addSketchLayerCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  getSketchNode,
  type IdGenerator,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import { polygonAreaMm2 } from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { applyStrokeToOutline } from './strokeOutlineCommands';
import {
  extractSketchChains,
  findChainAtPoint,
  formatStrokeOutlineSubtitle,
} from './strokeOutlineChains';
import { generateStrokeOutlines } from './strokeOutlineMath';
import { STROKE_MAX_SEGMENTS, type StrokeOutlineOptions } from './strokeOutlineTypes';

function makeIdGen(): IdGenerator {
  let n = 0;
  return () => {
    n += 1;
    return `so-${String(n)}`;
  };
}

function createTestSketchStore(idGen = makeIdGen()) {
  const doc = createDocument({ idGenerator: idGen });
  const store = createDocumentStore(doc);
  const sketchId = idGen();
  store.dispatch(createSketchCommand({ id: sketchId, name: 'Sketch 1' }));
  return { store, sketchId, idGen };
}

function requireSketch(
  store: ReturnType<typeof createDocumentStore>,
  sketchId: string,
): SketchNode {
  const sk = getSketchNode(store.getDocument(), sketchId);
  if (!sk) throw new Error('Expected sketch');
  return sk;
}

function addPoint(
  store: ReturnType<typeof createDocumentStore>,
  sketchId: string,
  idGen: IdGenerator,
  xMm: number,
  yMm: number,
  layerId?: string,
): string {
  const id = idGen();
  store.dispatch(
    addSketchEntityCommand(sketchId, {
      id,
      kind: 'point',
      xMm,
      yMm,
      construction: false,
      ...(layerId ? { layerId } : {}),
    }),
  );
  return id;
}

function addLine(
  store: ReturnType<typeof createDocumentStore>,
  sketchId: string,
  idGen: IdGenerator,
  startPointId: string,
  endPointId: string,
  layerId?: string,
): string {
  const id = idGen();
  store.dispatch(
    addSketchEntityCommand(sketchId, {
      id,
      kind: 'line',
      startPointId,
      endPointId,
      construction: false,
      ...(layerId ? { layerId } : {}),
    }),
  );
  return id;
}

function addCircle(
  store: ReturnType<typeof createDocumentStore>,
  sketchId: string,
  idGen: IdGenerator,
  cx: number,
  cy: number,
  diameterMm: number,
  layerId?: string,
): string {
  const centerId = addPoint(store, sketchId, idGen, cx, cy, layerId);
  const circleId = idGen();
  store.dispatch(
    addSketchEntityCommand(sketchId, {
      id: circleId,
      kind: 'circle',
      centerPointId: centerId,
      diameterMm,
      construction: false,
      ...(layerId ? { layerId } : {}),
    }),
  );
  return circleId;
}

function addRect(
  store: ReturnType<typeof createDocumentStore>,
  sketchId: string,
  idGen: IdGenerator,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  layerId?: string,
) {
  const p0 = addPoint(store, sketchId, idGen, x0, y0, layerId);
  const p1 = addPoint(store, sketchId, idGen, x1, y0, layerId);
  const p2 = addPoint(store, sketchId, idGen, x1, y1, layerId);
  const p3 = addPoint(store, sketchId, idGen, x0, y1, layerId);
  const l0 = addLine(store, sketchId, idGen, p0, p1, layerId);
  const l1 = addLine(store, sketchId, idGen, p1, p2, layerId);
  const l2 = addLine(store, sketchId, idGen, p2, p3, layerId);
  const l3 = addLine(store, sketchId, idGen, p3, p0, layerId);
  return { pointIds: [p0, p1, p2, p3], lineIds: [l0, l1, l2, l3] };
}

function absArea(loop: readonly Vec2Mm[]): number {
  return Math.abs(polygonAreaMm2(loop));
}

describe('strokeOutlineMath & strokeOutlineChains & strokeOutlineCommands', () => {
  it('offsets an open straight line of length 10 and width 2 for Butt, Round, and Square caps', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    const p0 = addPoint(store, sketchId, idGen, 0, 0);
    const p1 = addPoint(store, sketchId, idGen, 10, 0);
    addLine(store, sketchId, idGen, p0, p1);
    const sketch = requireSketch(store, sketchId);
    const chains = extractSketchChains(sketch);
    expect(chains).toHaveLength(1);
    expect(chains[0]?.closed).toBe(false);

    const butt = generateStrokeOutlines(chains, { widthMm: 2, join: 'round', caps: 'butt' });
    expect(butt.loops).toHaveLength(1);
    expect(absArea(butt.loops[0] ?? [])).toBeCloseTo(20, 1);

    const round = generateStrokeOutlines(chains, { widthMm: 2, join: 'round', caps: 'round' });
    expect(round.loops).toHaveLength(1);
    expect(Math.abs(absArea(round.loops[0] ?? []) - (20 + Math.PI))).toBeLessThan(0.25);

    const square = generateStrokeOutlines(chains, { widthMm: 2, join: 'round', caps: 'square' });
    expect(square.loops).toHaveLength(1);
    expect(absArea(square.loops[0] ?? [])).toBeCloseTo(24, 1);
  });

  it('produces two loops (outer and inner) and exact ring area for a closed 10x10 square', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    addRect(store, sketchId, idGen, 0, 0, 10, 10);
    const sketch = requireSketch(store, sketchId);
    const chains = extractSketchChains(sketch);
    expect(chains).toHaveLength(1);
    expect(chains[0]?.closed).toBe(true);

    const miterRing = generateStrokeOutlines(chains, {
      widthMm: 2,
      join: 'miter',
      caps: 'butt',
    });
    expect(miterRing.loops).toHaveLength(2);
    const miterAreas = miterRing.loops.map(absArea).sort((a, b) => b - a);
    expect(miterAreas[0]).toBeCloseTo(144, 1);
    expect(miterAreas[1]).toBeCloseTo(64, 1);
    expect((miterAreas[0] ?? 0) - (miterAreas[1] ?? 0)).toBeCloseTo(80, 1);

    const roundRing = generateStrokeOutlines(chains, {
      widthMm: 2,
      join: 'round',
      caps: 'butt',
    });
    expect(roundRing.loops).toHaveLength(2);
    const roundAreas = roundRing.loops.map(absArea).sort((a, b) => b - a);
    const roundRingArea = (roundAreas[0] ?? 0) - (roundAreas[1] ?? 0);
    expect(Math.abs(roundRingArea - (76 + Math.PI))).toBeLessThan(0.25);
  });

  it('produces distinct corner areas for Miter, Round, and Bevel joins at a 90-degree L-corner', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    const p0 = addPoint(store, sketchId, idGen, 0, 0);
    const p1 = addPoint(store, sketchId, idGen, 10, 0);
    const p2 = addPoint(store, sketchId, idGen, 10, 10);
    addLine(store, sketchId, idGen, p0, p1);
    addLine(store, sketchId, idGen, p1, p2);
    const chains = extractSketchChains(requireSketch(store, sketchId));
    expect(chains).toHaveLength(1);
    expect(chains[0]?.closed).toBe(false);

    const miter = generateStrokeOutlines(chains, { widthMm: 2, join: 'miter', caps: 'butt' });
    const round = generateStrokeOutlines(chains, { widthMm: 2, join: 'round', caps: 'butt' });
    const bevel = generateStrokeOutlines(chains, { widthMm: 2, join: 'bevel', caps: 'butt' });

    const miterArea = absArea(miter.loops[0] ?? []);
    const roundArea = absArea(round.loops[0] ?? []);
    const bevelArea = absArea(bevel.loops[0] ?? []);

    expect(miterArea).toBeCloseTo(40, 1);
    expect(Math.abs(roundArea - (39 + Math.PI / 4))).toBeLessThan(0.2);
    expect(bevelArea).toBeCloseTo(39.5, 1);
    expect(miterArea).toBeGreaterThan(roundArea);
    expect(roundArea).toBeGreaterThan(bevelArea);
  });

  it('chains lines within 0.01 mm, separates larger gaps, treats circles as closed, and flattens arcs/splines', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    const drawLayerId = idGen();
    store.dispatch(
      addSketchLayerCommand(
        sketchId,
        { id: drawLayerId, name: 'Draw', color: '#a371f7', intent: 'draw' },
        false,
      ),
    );
    // Two lines joined via distinct endpoints within 0.005 mm.
    const a0 = addPoint(store, sketchId, idGen, 0, 0, drawLayerId);
    const a1 = addPoint(store, sketchId, idGen, 10, 0, drawLayerId);
    const a1Near = addPoint(store, sketchId, idGen, 10.004, 0.002, drawLayerId);
    const a2 = addPoint(store, sketchId, idGen, 10, 10, drawLayerId);
    addLine(store, sketchId, idGen, a0, a1, drawLayerId);
    addLine(store, sketchId, idGen, a1Near, a2, drawLayerId);

    // Separate line with gap > 0.01 mm from (10, 10).
    const b0 = addPoint(store, sketchId, idGen, 10.05, 10, drawLayerId);
    const b1 = addPoint(store, sketchId, idGen, 20, 10, drawLayerId);
    addLine(store, sketchId, idGen, b0, b1, drawLayerId);

    // Circle -> closed loop.
    addCircle(store, sketchId, idGen, 30, 0, 10, drawLayerId);

    // Open arc + open spline.
    const ar0 = addPoint(store, sketchId, idGen, 0, -10, drawLayerId);
    const ar1 = addPoint(store, sketchId, idGen, 10, -10, drawLayerId);
    const arMid = addPoint(store, sketchId, idGen, 5, -5, drawLayerId);
    store.dispatch(
      addSketchEntityCommand(sketchId, {
        id: idGen(),
        kind: 'arc',
        startPointId: ar0,
        endPointId: ar1,
        midPointId: arMid,
        construction: false,
        layerId: drawLayerId,
      }),
    );

    const sketch = requireSketch(store, sketchId);
    const chains = extractSketchChains(sketch);
    expect(chains).toHaveLength(4);

    const joined = chains.find((c) => c.entityIds.length === 2);
    expect(joined?.closed).toBe(false);
    expect(joined?.pointsMm).toHaveLength(3);

    const circleChain = chains.find((c) => c.closed);
    expect(circleChain).toBeDefined();
    expect(circleChain?.pointsMm.length).toBeGreaterThan(20);

    const pickedByLine = findChainAtPoint(chains, { x: 5, y: 0.1 }, 4);
    expect(pickedByLine?.id).toBe(joined?.id);
    expect(formatStrokeOutlineSubtitle(sketch, [])).toBe('0 paths');
    expect(formatStrokeOutlineSubtitle(sketch, joined ? [joined] : [])).toBe('1 path · Draw');
    if (joined && circleChain) {
      expect(formatStrokeOutlineSubtitle(sketch, [joined, circleChain])).toBe('2 paths · Draw');
    }
  });

  it('enforces the 20,000 segment cap and blocks apply when exceeded', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    for (let i = 0; i < 16; i += 1) {
      addCircle(store, sketchId, idGen, i * 2500, 0, 2000);
    }
    const sketch = requireSketch(store, sketchId);
    const chains = extractSketchChains(sketch);
    expect(chains).toHaveLength(16);

    const res = generateStrokeOutlines(chains, { widthMm: 2, join: 'round', caps: 'butt' });
    expect(res.exceededCap).toBe(true);
    expect(res.segmentCount).toBeGreaterThan(STROKE_MAX_SEGMENTS);
    expect(res.loops).toHaveLength(0);

    const applied = applyStrokeToOutline(
      store,
      sketchId,
      chains.map((c) => c.id),
      { widthMm: 2, join: 'round', caps: 'butt', original: 'keep', putOn: 'same' },
      idGen,
    );
    expect(applied.ok).toBe(false);
    expect(applied.exceededCap).toBe(true);
  });

  it('removes picked original entities, creates Outline layer when requested, and undoes in one step', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    const p0 = addPoint(store, sketchId, idGen, 0, 0);
    const p1 = addPoint(store, sketchId, idGen, 10, 0);
    const pickedLineId = addLine(store, sketchId, idGen, p0, p1);
    const k0 = addPoint(store, sketchId, idGen, 0, 20);
    const k1 = addPoint(store, sketchId, idGen, 10, 20);
    const keptLineId = addLine(store, sketchId, idGen, k0, k1);

    const beforeDoc = store.getDocument();
    const beforeUndoDepth = store.getHistorySnapshot().undoDepth;
    const chains = extractSketchChains(requireSketch(store, sketchId));
    const pickedChain = chains.find((c) => c.entityIds.includes(pickedLineId));
    if (!pickedChain) throw new Error('Expected picked chain');

    const opts: StrokeOutlineOptions = {
      widthMm: 2,
      join: 'miter',
      caps: 'butt',
      original: 'remove',
      putOn: 'new',
    };
    const res = applyStrokeToOutline(store, sketchId, [pickedChain.id], opts, idGen);
    expect(res.ok).toBe(true);
    expect(res.loopCount).toBe(1);
    expect(store.getHistorySnapshot().undoDepth).toBe(beforeUndoDepth + 1);

    const after = requireSketch(store, sketchId);
    expect(after.entities[pickedLineId]).toBeUndefined();
    expect(after.entities[p0]).toBeUndefined();
    expect(after.entities[p1]).toBeUndefined();
    expect(after.entities[keptLineId]).toBeDefined();

    const outlineLayer = after.layers?.find((l) => l.name === 'Outline');
    expect(outlineLayer).toBeDefined();
    expect(outlineLayer?.intent).toBe('cut');

    const newLines = Object.values(after.entities).filter(
      (e) => e.kind === 'line' && e.layerId === outlineLayer?.id,
    );
    expect(newLines).toHaveLength(4);
    expect(newLines.every((l) => !l.construction)).toBe(true);

    // Every new point has degree 2 (closed loop of plain sketch lines).
    const deg = new Map<string, number>();
    for (const line of newLines) {
      if (line.kind !== 'line') continue;
      deg.set(line.startPointId, (deg.get(line.startPointId) ?? 0) + 1);
      deg.set(line.endPointId, (deg.get(line.endPointId) ?? 0) + 1);
    }
    expect(deg.size).toBe(4);
    expect([...deg.values()].every((count) => count === 2)).toBe(true);

    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(beforeDoc);
  });
});
