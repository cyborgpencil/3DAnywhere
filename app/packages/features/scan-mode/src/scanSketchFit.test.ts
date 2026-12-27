import { describe, expect, it } from 'vitest';
import { createDocument, createDocumentStore, type Vec2Mm } from '@3da/core';

const makeNextId = () => {
  let n = 0;
  return () => {
    n += 1;
    return `id-${String(n)}`;
  };
};
import { buildFittedSketchCommands, fitSectionContoursToPrimitives } from './scanSketchFit';
import type { ScanSliceFrame } from './scanTypes';

const XY_FRAME: ScanSliceFrame = {
  originMm: { x: 0, y: 0, z: 10 },
  normal: { x: 0, y: 0, z: 1 },
  xAxis: { x: 1, y: 0, z: 0 },
  yAxis: { x: 0, y: 1, z: 0 },
};

describe('scanSketchFit (F3.2)', () => {
  it('recognizes concentric circles with concentric constraint and diameter dimensions', () => {
    const ring = (r: number, n = 36): Vec2Mm[] =>
      Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        return { x: Math.cos(a) * r, y: Math.sin(a) * r };
      });
    const fit = fitSectionContoursToPrimitives([ring(15), ring(8)]);
    expect(fit.counts.circles).toBe(2);
    expect(fit.counts.dimensions).toBe(2);
    expect(fit.constraintHints.some((c) => c.kind === 'concentric')).toBe(true);

    const store = createDocumentStore(createDocument());
    const nextId = makeNextId();
    const built = buildFittedSketchCommands(
      store.getDocument(),
      XY_FRAME,
      fit,
      [],
      nextId,
      'Fitted Collar Sketch',
      { scanId: 'sc-1' },
    );
    store.dispatchBatch('Create fitted sketch', built.commands);
    const sk = store.getDocument().nodes[built.sketchId];
    expect(sk?.kind).toBe('sketch');
    if (sk?.kind === 'sketch') {
      expect(Object.values(sk.entities).filter((e) => e.kind === 'circle')).toHaveLength(2);
      expect(Object.values(sk.constraints).some((c) => c.kind === 'concentric')).toBe(true);
      expect(Object.values(sk.dimensions).filter((d) => d.kind === 'diameter')).toHaveLength(2);
    }
  });

  it('fits a rectangle into 4 lines with horizontal and vertical constraints', () => {
    const rect: Vec2Mm[] = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 40, y: 0 },
      { x: 40, y: 10 },
      { x: 40, y: 20 },
      { x: 20, y: 20 },
      { x: 0, y: 20 },
      { x: 0, y: 10 },
    ];
    const fit = fitSectionContoursToPrimitives([rect]);
    expect(fit.counts.lines).toBe(4);
    expect(fit.constraintHints.filter((c) => c.kind === 'horizontal')).toHaveLength(2);
    expect(fit.constraintHints.filter((c) => c.kind === 'vertical')).toHaveLength(2);
    expect(fit.counts.dimensions).toBe(4);
  });

  it('emits spline or arc segments for curved open chains', () => {
    const curve: Vec2Mm[] = Array.from({ length: 16 }, (_, i) => {
      const t = i / 15;
      return { x: t * 30, y: Math.sin(t * Math.PI * 1.6) * 8 };
    });
    const fit = fitSectionContoursToPrimitives([], [curve], { toleranceMm: 0.1 });
    expect(fit.counts.splines + fit.counts.arcs).toBeGreaterThanOrEqual(1);
  });
});
