import { describe, expect, it } from 'vitest';
import { createDocument } from '@3da/core';
import { buildPointCloudData } from './scanParsers';
import {
  buildMultiSectionSketchCommands,
  computeParallelSections,
  computeRadialSections,
  computeSilhouetteOutline,
  computeStackedSections,
} from './scanMultiSection';

function makeHollowCollarCloud(outerR = 15, innerR = 8, height = 20, segs = 28) {
  const pos: number[] = [];
  const idx: number[] = [];
  const pushVert = (x: number, y: number, z: number) => {
    const id = Math.floor(pos.length / 3);
    pos.push(x, y, z);
    return id;
  };
  const pushQuad = (a: number, b: number, c: number, d: number) => {
    idx.push(a, b, c, a, c, d);
  };
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = (((i + 1) % segs) / segs) * Math.PI * 2;
    const o00 = pushVert(Math.cos(a0) * outerR, Math.sin(a0) * outerR, 0);
    const o10 = pushVert(Math.cos(a1) * outerR, Math.sin(a1) * outerR, 0);
    const o11 = pushVert(Math.cos(a1) * outerR, Math.sin(a1) * outerR, height);
    const o01 = pushVert(Math.cos(a0) * outerR, Math.sin(a0) * outerR, height);
    const i00 = pushVert(Math.cos(a0) * innerR, Math.sin(a0) * innerR, 0);
    const i10 = pushVert(Math.cos(a1) * innerR, Math.sin(a1) * innerR, 0);
    const i11 = pushVert(Math.cos(a1) * innerR, Math.sin(a1) * innerR, height);
    const i01 = pushVert(Math.cos(a0) * innerR, Math.sin(a0) * innerR, height);
    pushQuad(o00, o10, o11, o01);
    pushQuad(i10, i00, i01, i11);
    pushQuad(o01, o11, i11, i01);
    pushQuad(i00, i10, o10, o00);
  }
  return buildPointCloudData(new Float32Array(pos), undefined, undefined, {
    positions: new Float32Array(pos),
    indices: new Uint32Array(idx),
  });
}

describe('scanMultiSection (F3.6)', () => {
  it('computes parallel, radial, stacked sections and Clipper2 silhouette preserving inner hole', () => {
    const cloud = makeHollowCollarCloud();
    const entries = [{ scanId: 'scan-1', cloud }];
    const baseOptions = { plane: 'XY' as const, offsetMm: 10, flip: false };

    const par = computeParallelSections(entries, {
      baseOptions,
      startOffsetMm: 2,
      endOffsetMm: 18,
      count: 5,
    });
    expect(par.slices).toHaveLength(5);
    expect(par.spacingMm).toBeCloseTo(4, 3);
    expect(par.totalLoopCount).toBe(10); // outer + inner per plane

    const rad = computeRadialSections(entries, {
      axisOriginMm: { x: 0, y: 0, z: 10 },
      axisDirection: { x: 0, y: 0, z: 1 },
      count: 4,
      sweepDeg: 180,
    });
    expect(rad.slices).toHaveLength(4);
    expect(rad.totalLoopCount).toBeGreaterThanOrEqual(4);

    const sil = computeSilhouetteOutline(entries, { baseOptions });
    expect(sil.outerLoopCount).toBe(1);
    expect(sil.holeLoopCount).toBe(1); // open bore preserved!
    expect(sil.totalLoopCount).toBe(2);

    const stk = computeStackedSections(entries, {
      baseOptions,
      startOffsetMm: 4,
      endOffsetMm: 16,
      count: 3,
    });
    expect(stk.mode).toBe('stacked');
    expect(stk.combinedLoops2D.length).toBe(6);
  });

  it('emits batch Parts PlaneNode + SketchNode commands for parallel and silhouette modes', () => {
    const doc = createDocument();
    const cloud = makeHollowCollarCloud();
    const entries = [{ scanId: 'scan-1', cloud }];
    const par = computeParallelSections(entries, {
      baseOptions: { plane: 'XY', offsetMm: 10, flip: false },
      startOffsetMm: 4,
      endOffsetMm: 16,
      count: 3,
    });
    let seq = 1;
    const builtPar = buildMultiSectionSketchCommands(
      doc,
      'scan-1',
      par,
      () => `m-${String(seq++)}`,
    );
    expect(builtPar.sketchIds).toHaveLength(3);

    const sil = computeSilhouetteOutline(entries, {
      baseOptions: { plane: 'XY', offsetMm: 10, flip: false },
    });
    const builtSil = buildMultiSectionSketchCommands(
      doc,
      'scan-1',
      sil,
      () => `s-${String(seq++)}`,
    );
    expect(builtSil.sketchIds).toHaveLength(1);
  });
});
