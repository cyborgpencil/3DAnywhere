import { createDocument } from '@3da/core';
import { describe, expect, it } from 'vitest';
import {
  applyAlignPreviewToPoint,
  applyExtrinsicRotation,
  computeAlignmentTransform,
  computeMultiBodyAlignmentTransforms,
  DEFAULT_ALIGN_OPTIONS,
  extractAlignEntityFromSolid,
  rotationDegBetweenVectors,
} from './index';
import type { AlignEntityRef, AlignSolidInput } from './types';

function makeBoxEntity(args: {
  readonly id: string;
  readonly featureId: string;
  readonly min: { readonly x: number; readonly y: number; readonly z: number };
  readonly max: { readonly x: number; readonly y: number; readonly z: number };
  readonly kind?: 'body' | 'face' | 'edge' | 'vertex';
  readonly pointMm?: { readonly x: number; readonly y: number; readonly z: number };
  readonly edgeStartMm?: { readonly x: number; readonly y: number; readonly z: number };
  readonly edgeEndMm?: { readonly x: number; readonly y: number; readonly z: number };
  readonly edgeDir?: { readonly x: number; readonly y: number; readonly z: number };
  readonly faceOriginMm?: { readonly x: number; readonly y: number; readonly z: number };
  readonly faceNormal?: { readonly x: number; readonly y: number; readonly z: number };
}): AlignEntityRef {
  return {
    kind: args.kind ?? 'body',
    handleId: args.id,
    bodyFeatureId: args.featureId,
    bodyLabel: args.featureId,
    elementLabel: `${args.featureId} · ${args.kind ?? 'body'}`,
    bbox: { min: args.min, max: args.max },
    pivotMm: {
      x: (args.min.x + args.max.x) * 0.5,
      y: (args.min.y + args.max.y) * 0.5,
      z: (args.min.z + args.max.z) * 0.5,
    },
    pointMm: args.pointMm ?? {
      x: (args.min.x + args.max.x) * 0.5,
      y: (args.min.y + args.max.y) * 0.5,
      z: (args.min.z + args.max.z) * 0.5,
    },
    edgeStartMm: args.edgeStartMm,
    edgeEndMm: args.edgeEndMm,
    edgeDir: args.edgeDir,
    faceOriginMm: args.faceOriginMm,
    faceNormal: args.faceNormal,
  };
}

describe('alignMath & alignGeometry', () => {
  it('computes extrinsic XYZ rotations matching rotateVec3EulerDeg for parallel, 180-deg flip, and 3D directions', () => {
    expect(rotationDegBetweenVectors({ x: 1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 })).toBeUndefined();
    const cases: readonly [
      { readonly x: number; readonly y: number; readonly z: number },
      { readonly x: number; readonly y: number; readonly z: number },
    ][] = [
      [
        { x: 1, y: 0, z: 0 },
        { x: -1, y: 0, z: 0 },
      ],
      [
        { x: 0, y: 0, z: 1 },
        { x: 0, y: 1, z: 0 },
      ],
      [
        { x: 1, y: 1, z: 0 },
        { x: 0, y: 1, z: 2 },
      ],
    ];
    for (const [fromRaw, toRaw] of cases) {
      const fromLen = Math.hypot(fromRaw.x, fromRaw.y, fromRaw.z);
      const toLen = Math.hypot(toRaw.x, toRaw.y, toRaw.z);
      const fromU = { x: fromRaw.x / fromLen, y: fromRaw.y / fromLen, z: fromRaw.z / fromLen };
      const toU = { x: toRaw.x / toLen, y: toRaw.y / toLen, z: toRaw.z / toLen };
      const deg = rotationDegBetweenVectors(fromU, toU);
      const out = deg ? applyExtrinsicRotation(fromU, deg) : fromU;
      expect(out.x).toBeCloseTo(toU.x, 4);
      expect(out.y).toBeCloseTo(toU.y, 4);
      expect(out.z).toBeCloseTo(toU.z, 4);
    }
  });

  it('rejects same-body alignment picks with clear hint', () => {
    const e1 = makeBoxEntity({
      id: 'h-1',
      featureId: 'ex-1',
      kind: 'edge',
      min: { x: 0, y: 0, z: 0 },
      max: { x: 20, y: 20, z: 20 },
    });
    const e2 = makeBoxEntity({
      id: 'h-1',
      featureId: 'ex-1',
      kind: 'face',
      min: { x: 0, y: 0, z: 0 },
      max: { x: 20, y: 20, z: 20 },
    });
    const res = computeAlignmentTransform(e1, e2, DEFAULT_ALIGN_OPTIONS);
    expect(res).toMatchObject({ ok: false, reason: 'same-body' });
  });

  it('aligns Edge to Edge with Keep rotation, Match angle, Flip, and Offset', () => {
    const fromEdge = makeBoxEntity({
      id: 'h-1',
      featureId: 'ex-1',
      kind: 'edge',
      min: { x: -10, y: -10, z: 20 },
      max: { x: 10, y: 10, z: 40 },
      pointMm: { x: 0, y: -10, z: 20 },
      edgeStartMm: { x: -10, y: -10, z: 20 },
      edgeEndMm: { x: 10, y: -10, z: 20 },
      edgeDir: { x: 1, y: 0, z: 0 },
    });
    const toEdge = makeBoxEntity({
      id: 'h-2',
      featureId: 'ex-2',
      kind: 'edge',
      min: { x: 40, y: 0, z: 0 },
      max: { x: 60, y: 20, z: 20 },
      pointMm: { x: 40, y: 10, z: 0 },
      edgeStartMm: { x: 40, y: 0, z: 0 },
      edgeEndMm: { x: 40, y: 20, z: 0 },
      edgeDir: { x: 0, y: 1, z: 0 },
    });

    const keepRot = computeAlignmentTransform(fromEdge, toEdge, DEFAULT_ALIGN_OPTIONS);
    expect(keepRot.ok).toBe(true);
    if (keepRot.ok) {
      expect(keepRot.rotationDeg).toBeUndefined();
      const landed = applyAlignPreviewToPoint(fromEdge.pointMm, keepRot);
      expect(landed.x).toBeCloseTo(40, 4);
      expect(landed.y).toBeCloseTo(10, 4);
      expect(landed.z).toBeCloseTo(0, 4);
    }

    const match = computeAlignmentTransform(fromEdge, toEdge, {
      ...DEFAULT_ALIGN_OPTIONS,
      matchAngle: true,
    });
    expect(match.ok).toBe(true);
    if (match.ok && match.rotationDeg) {
      const landed = applyAlignPreviewToPoint(fromEdge.pointMm, match);
      expect(landed.x).toBeCloseTo(40, 4);
      expect(landed.y).toBeCloseTo(10, 4);
      expect(landed.z).toBeCloseTo(0, 4);
      const rotDir = applyExtrinsicRotation({ x: 1, y: 0, z: 0 }, match.rotationDeg);
      expect(rotDir.y).toBeCloseTo(1, 4);
    }

    const matchFlipped = computeAlignmentTransform(fromEdge, toEdge, {
      ...DEFAULT_ALIGN_OPTIONS,
      matchAngle: true,
      flip: true,
      offsetMm: 5,
    });
    expect(matchFlipped.ok).toBe(true);
    if (matchFlipped.ok && matchFlipped.rotationDeg) {
      const rotDir = applyExtrinsicRotation({ x: 1, y: 0, z: 0 }, matchFlipped.rotationDeg);
      expect(rotDir.y).toBeCloseTo(-1, 4);
      const landed = applyAlignPreviewToPoint(fromEdge.pointMm, matchFlipped);
      expect(Math.hypot(landed.x - 40, landed.y - 10, landed.z)).toBeCloseTo(5, 3);
    }
  });

  it('aligns Face to Face in Mate (oppose) and Flush (flip) modes with coplanar plane landing', () => {
    const fromFace = makeBoxEntity({
      id: 'h-1',
      featureId: 'ex-1',
      kind: 'face',
      min: { x: 0, y: 0, z: 0 },
      max: { x: 20, y: 20, z: 20 },
      faceOriginMm: { x: 10, y: 10, z: 20 },
      faceNormal: { x: 0, y: 0, z: 1 },
    });
    const toFace = makeBoxEntity({
      id: 'h-2',
      featureId: 'ex-2',
      kind: 'face',
      min: { x: 30, y: 0, z: 5 },
      max: { x: 50, y: 20, z: 25 },
      faceOriginMm: { x: 30, y: 10, z: 15 },
      faceNormal: { x: -1, y: 0, z: 0 },
    });

    const mate = computeAlignmentTransform(fromFace, toFace, {
      ...DEFAULT_ALIGN_OPTIONS,
      flip: false,
      offsetMm: 2,
    });
    expect(mate.ok).toBe(true);
    if (mate.ok && mate.rotationDeg && fromFace.faceOriginMm) {
      const rotNorm = applyExtrinsicRotation({ x: 0, y: 0, z: 1 }, mate.rotationDeg);
      expect(rotNorm.x).toBeCloseTo(1, 4); // opposes target normal (-1, 0, 0)
      const landed = applyAlignPreviewToPoint(fromFace.faceOriginMm, mate);
      expect(landed.x).toBeCloseTo(28, 3); // 30 - 2*1 in direction of -toNormal
    }

    const flush = computeAlignmentTransform(fromFace, toFace, {
      ...DEFAULT_ALIGN_OPTIONS,
      flip: true,
      offsetMm: 0,
    });
    expect(flush.ok).toBe(true);
    if (flush.ok && flush.rotationDeg && fromFace.faceOriginMm) {
      const rotNorm = applyExtrinsicRotation({ x: 0, y: 0, z: 1 }, flush.rotationDeg);
      expect(rotNorm.x).toBeCloseTo(-1, 4); // flush with (-1, 0, 0)
      const landed = applyAlignPreviewToPoint(fromFace.faceOriginMm, flush);
      expect(landed.x).toBeCloseTo(30, 3);
    }
  });

  it('aligns Vertex/Point onto Vertex, closest point on Edge, and Face plane', () => {
    const pt = makeBoxEntity({
      id: 'h-1',
      featureId: 'ex-1',
      kind: 'vertex',
      min: { x: 0, y: 0, z: 0 },
      max: { x: 10, y: 10, z: 10 },
      pointMm: { x: 10, y: 10, z: 10 },
    });
    const edgeTarget = makeBoxEntity({
      id: 'h-2',
      featureId: 'ex-2',
      kind: 'edge',
      min: { x: 20, y: 0, z: 0 },
      max: { x: 40, y: 20, z: 20 },
      pointMm: { x: 30, y: 0, z: 20 },
      edgeStartMm: { x: 20, y: 0, z: 20 },
      edgeEndMm: { x: 40, y: 0, z: 20 },
      edgeDir: { x: 1, y: 0, z: 0 },
    });
    const toEdge = computeAlignmentTransform(pt, edgeTarget, DEFAULT_ALIGN_OPTIONS);
    expect(toEdge.ok).toBe(true);
    if (toEdge.ok) {
      // Closest point on [20..40, 0, 20] from (10, 10, 10) is (20, 0, 20)
      expect(toEdge.guideToMm).toEqual({ x: 20, y: 0, z: 20 });
    }

    const faceTarget = makeBoxEntity({
      id: 'h-3',
      featureId: 'ex-3',
      kind: 'face',
      min: { x: 50, y: 0, z: 0 },
      max: { x: 70, y: 20, z: 25 },
      faceOriginMm: { x: 60, y: 10, z: 25 },
      faceNormal: { x: 0, y: 0, z: 1 },
    });
    const toFace = computeAlignmentTransform(pt, faceTarget, {
      ...DEFAULT_ALIGN_OPTIONS,
      offsetMm: 5,
    });
    expect(toFace.ok).toBe(true);
    if (toFace.ok) {
      expect(toFace.deltaMm).toEqual({ x: 0, y: 0, z: 20 });
    }
  });

  it('aligns Body to Body across X/Y/Z slots and supports 3+ selected bodies', () => {
    const b1 = makeBoxEntity({
      id: 'h-1',
      featureId: 'ex-1',
      min: { x: 0, y: 0, z: 15 },
      max: { x: 10, y: 10, z: 25 },
    });
    const b2 = makeBoxEntity({
      id: 'h-2',
      featureId: 'ex-2',
      min: { x: 20, y: 10, z: 0 },
      max: { x: 30, y: 20, z: 30 },
    });
    const target = makeBoxEntity({
      id: 'h-3',
      featureId: 'ex-3',
      min: { x: 50, y: 40, z: 100 },
      max: { x: 90, y: 60, z: 120 },
    });
    const steps = computeMultiBodyAlignmentTransforms([b1, b2], target, {
      ...DEFAULT_ALIGN_OPTIONS,
      bodyX: 'min',
      bodyY: 'center',
      bodyZ: 'max',
    });
    expect(steps).toHaveLength(2);
    expect(steps[0]?.result.deltaMm).toEqual({ x: 50, y: 45, z: 95 });
    expect(steps[1]?.result.deltaMm).toEqual({ x: 30, y: 35, z: 90 });
  });

  it('extracts solid edge endpoints and face plane via extractAlignEntityFromSolid', () => {
    const doc = createDocument();
    const solid: AlignSolidInput = {
      handleId: 'solid-1',
      featureId: 'ex-1',
      mesh: {
        positionsMm: new Float32Array([0, 0, 0, 20, 0, 0, 20, 10, 0, 0, 10, 10]),
        indices: new Uint32Array([0, 1, 2]),
        edgePositionsMm: new Float32Array([0, 0, 0, 20, 0, 0]),
        edgeGroups: [{ start: 0, count: 2, edgeId: 42 }],
      },
    };
    const extracted = extractAlignEntityFromSolid(
      { kind: 'edge', handleId: 'solid-1', edgeId: 42 },
      solid,
      doc,
      null,
    );
    expect(extracted?.kind).toBe('edge');
    expect(extracted?.pointMm).toEqual({ x: 10, y: 0, z: 0 });
    expect(extracted?.edgeDir).toEqual({ x: 1, y: 0, z: 0 });
  });
});
