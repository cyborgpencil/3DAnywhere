import { describe, expect, it } from 'vitest';
import {
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  type Vec2Mm,
} from '@3da/core';

const makeNextId = () => {
  let n = 0;
  return () => {
    n += 1;
    return `id-${String(n)}`;
  };
};
import {
  CLEARANCE_PRESETS,
  buildSketchClearanceOffsetCommands,
  computeClearanceOffset,
} from './scanClearanceOffset';

function rectLoop(w: number, h: number): readonly Vec2Mm[] {
  return [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
}

describe('scanClearanceOffset (F3.3)', () => {
  it('computes outward and inward offsets via clipper2-ts and reports area delta', () => {
    const square = rectLoop(10, 10);
    const out = computeClearanceOffset([square], {
      offsetMm: CLEARANCE_PRESETS.normal.offsetMm,
      joinType: 'miter',
    });
    expect(out.offsetLoops2D).toHaveLength(1);
    expect(out.areaDeltaMm2).toBeGreaterThan(9);
    expect(out.collapsedCount).toBe(0);

    const inn = computeClearanceOffset([square], { offsetMm: -1.0 });
    expect(inn.offsetLoops2D).toHaveLength(1);
    expect(inn.areaDeltaMm2).toBeLessThan(-30);
  });

  it('produces dual-wall shell boundaries when wallThicknessMm > 0', () => {
    const out = computeClearanceOffset([rectLoop(20, 20)], {
      offsetMm: CLEARANCE_PRESETS.snug.offsetMm,
      wallThicknessMm: 1.4,
    });
    expect(out.offsetLoops2D).toHaveLength(1);
    expect(out.outerWallLoops2D).toHaveLength(1);
    expect(out.combinedLoops2D).toHaveLength(2);
  });

  it('safely collapses degenerate inward offsets without throwing', () => {
    const collapsed = computeClearanceOffset([rectLoop(4, 4)], { offsetMm: -5 });
    expect(collapsed.offsetLoops2D).toHaveLength(0);
    expect(collapsed.collapsedCount).toBe(1);
  });

  it('applies clearance offset directly onto an existing Parts SketchNode', () => {
    const store = createDocumentStore(createDocument());
    const nextId = makeNextId();
    const skId = nextId();
    const cId = nextId();
    store.dispatchBatch('Seed circle sketch', [
      createSketchCommand({ id: skId, name: 'Source', activate: true }),
      addSketchEntityCommand(skId, { id: cId, kind: 'point', xMm: 0, yMm: 0, construction: false }),
      addSketchEntityCommand(skId, {
        id: nextId(),
        kind: 'circle',
        centerPointId: cId,
        diameterMm: 20,
        construction: false,
      }),
    ]);
    const built = buildSketchClearanceOffsetCommands(
      store.getDocument(),
      skId,
      { offsetMm: CLEARANCE_PRESETS.loose.offsetMm, wallThicknessMm: 1.2 },
      nextId,
      'sc-1',
    );
    expect(built.result.combinedLoops2D).toHaveLength(2);
    store.dispatchBatch('Apply clearance offset', built.commands);
    const sk = store.getDocument().nodes[skId];
    expect(sk?.kind).toBe('sketch');
    if (sk?.kind === 'sketch') {
      expect(Object.values(sk.entities).filter((e) => e.kind === 'line').length).toBeGreaterThan(
        20,
      );
    }
    expect(
      store.getDocument().scanRe?.features?.some((f) => f.kind === 'scan-clearance-offset'),
    ).toBe(true);
  });
});
