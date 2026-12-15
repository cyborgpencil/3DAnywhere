import { describe, expect, it } from 'vitest';
import {
  addSketchEntitiesCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  getSketchNode,
  type SketchLineEntity,
  type SketchPointEntity,
} from '@3da/core';
import { buildProfileRegions, detectSketchProfiles } from '@3da/sketch';
import {
  buildPartFaceTextApplyCommands,
  buildSketchTextApplyCommands,
  buildTextLoopEntities,
  generateTextOutlines,
  lookupGlyph,
} from './index';

function makeIdGen() {
  let seq = 100;
  return () => `t-${String((seq += 1))}`;
}

function sketchRegionsFromLoops(
  loops: readonly (readonly { readonly x: number; readonly y: number }[])[],
) {
  const doc = createDocument({ name: 'TextRegionTest' });
  const xyId = findBasePlaneId(doc, 'XY') ?? 'plane-xy';
  const store = createDocumentStore(doc);
  store.dispatch(createSketchCommand({ id: 'sk-1', planeId: xyId, activate: true }));
  const nextId = makeIdGen();
  const entities = buildTextLoopEntities(loops, undefined, nextId);
  store.dispatch(addSketchEntitiesCommand('sk-1', entities));
  const sketch = getSketchNode(store.getDocument(), 'sk-1');
  if (!sketch) throw new Error('Missing test sketch');
  const analysis = detectSketchProfiles(sketch);
  return { sketch, regions: buildProfileRegions(analysis.profiles), profiles: analysis.profiles };
}

describe('glyphFont & textOutlineMath', () => {
  it('provides glyphs for A-Z, a-z, 0-9, space, and symbols without empty failures', () => {
    for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 -_.:;/+#()!&*') {
      const def = lookupGlyph(ch);
      expect(def.advance).toBeGreaterThan(0);
      if (ch !== ' ') expect(def.strokes.length).toBeGreaterThan(0);
    }
  });

  it('produces clean outer + inner hole regions for O, A, B, 0, and 8', () => {
    for (const sample of ['O', 'A', '0']) {
      const out = generateTextOutlines({
        text: sample,
        heightMm: 10,
        strokeWidthMm: 1.2,
        spacingMm: 1.2,
        align: 'center',
        xMm: 0,
        yMm: 0,
        angleDeg: 0,
      });
      expect(out.exceededCap).toBe(false);
      expect(out.loops.length).toBe(2);
      const { regions } = sketchRegionsFromLoops(out.loops);
      expect(regions.length).toBe(1);
      expect(regions[0]?.holes.length).toBe(1);
    }

    for (const dblHole of ['B', '8']) {
      const out = generateTextOutlines({
        text: dblHole,
        heightMm: 10,
        strokeWidthMm: 1.2,
        spacingMm: 1.2,
        align: 'left',
        xMm: 0,
        yMm: 0,
        angleDeg: 0,
      });
      expect(out.loops.length).toBe(3);
      const { regions } = sketchRegionsFromLoops(out.loops);
      expect(regions.length).toBe(1);
      expect(regions[0]?.holes.length).toBe(2);
    }
  });

  it('respects left, center, and right alignment plus rotation angle', () => {
    const base = {
      text: '3DA',
      heightMm: 10,
      strokeWidthMm: 1.2,
      spacingMm: 1.2,
      xMm: 20,
      yMm: 5,
      angleDeg: 0,
    };
    const left = generateTextOutlines({ ...base, align: 'left' });
    const center = generateTextOutlines({ ...base, align: 'center' });
    const right = generateTextOutlines({ ...base, align: 'right' });
    expect(left.boundsMm.minX).toBeGreaterThan(18);
    const centerMid = (center.boundsMm.minX + center.boundsMm.maxX) / 2;
    expect(Math.abs(centerMid - 20)).toBeLessThan(1.5);
    expect(right.boundsMm.maxX).toBeLessThan(22);

    const rot = generateTextOutlines({ ...base, align: 'left', xMm: 0, yMm: 0, angleDeg: 90 });
    expect(rot.boundsMm.maxY).toBeGreaterThan(rot.boundsMm.maxX);
  });

  it('clamps extreme stroke widths and enforces maxSegments cap', () => {
    const out = generateTextOutlines({
      text: '3DA',
      heightMm: 8,
      strokeWidthMm: 0.05,
      spacingMm: 1,
      align: 'left',
      xMm: 0,
      yMm: 0,
      angleDeg: 0,
    });
    expect(out.loops.length).toBeGreaterThanOrEqual(4);

    const capped = generateTextOutlines(
      {
        text: '3DA-08',
        heightMm: 10,
        strokeWidthMm: 1.2,
        spacingMm: 1.2,
        align: 'left',
        xMm: 0,
        yMm: 0,
        angleDeg: 0,
      },
      25,
    );
    expect(capped.exceededCap).toBe(true);
    expect(capped.loops.length).toBe(0);
  });

  it('applies sketch text and Part face emboss/deboss as single undoable batches', () => {
    const doc = createDocument({ name: 'TextUndo' });
    const xyId = findBasePlaneId(doc, 'XY') ?? 'plane-xy';
    const store = createDocumentStore(doc);
    store.dispatch(createSketchCommand({ id: 'sk-main', planeId: xyId, activate: true }));
    const nextId = makeIdGen();

    const sketchApply = buildSketchTextApplyCommands({
      doc: store.getDocument(),
      sketchId: 'sk-main',
      options: {
        text: 'OK',
        heightMm: 8,
        strokeWidthMm: 1.2,
        spacingMm: 1,
        align: 'center',
        xMm: 0,
        yMm: 0,
        angleDeg: 0,
      },
      mode: 'sketch',
      depthMm: 1.5,
      targetBodyId: null,
      nextId,
    });
    expect(sketchApply.exceededCap).toBe(false);
    expect(sketchApply.loopCount).toBe(3);
    store.dispatchBatch(sketchApply.label, [...sketchApply.commands]);
    const sk = getSketchNode(store.getDocument(), 'sk-main');
    expect(Object.keys(sk?.entities ?? {}).length).toBeGreaterThan(20);
    const ptCount = Object.values(sk?.entities ?? {}).filter(
      (e): e is SketchPointEntity => e.kind === 'point',
    ).length;
    const lineCount = Object.values(sk?.entities ?? {}).filter(
      (e): e is SketchLineEntity => e.kind === 'line',
    ).length;
    expect(ptCount).toBe(lineCount);

    store.undo();
    expect(Object.keys(getSketchNode(store.getDocument(), 'sk-main')?.entities ?? {}).length).toBe(
      0,
    );

    const faceApply = buildPartFaceTextApplyCommands({
      doc: store.getDocument(),
      face: { kind: 'face', featureId: 'feat-base', role: 'top' },
      planeFrame: {
        originMm: { x: 0, y: 0, z: 10 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
      },
      hostBodyId: 'feat-base',
      faceLabel: 'Base · top face',
      options: {
        text: 'A1',
        heightMm: 6,
        strokeWidthMm: 1.0,
        spacingMm: 1.0,
        align: 'center',
        xMm: 20,
        yMm: 15,
        angleDeg: 0,
      },
      mode: 'emboss',
      depthMm: 1.5,
      nextId,
    });
    expect(faceApply.featureId).toBeTruthy();
    expect(store.dispatchBatch(faceApply.label, [...faceApply.commands])).toBe(true);
    const activeComp = store.getDocument().nodes[store.getDocument().activeComponentId];
    expect(activeComp?.kind === 'component' ? activeComp.features.length : 0).toBe(1);
    store.undo();
    const afterUndoComp = store.getDocument().nodes[store.getDocument().activeComponentId];
    expect(afterUndoComp?.kind === 'component' ? afterUndoComp.features.length : 0).toBe(0);
  });
});
