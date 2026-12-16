import { describe, expect, it } from 'vitest';
import { createDocument, createDocumentStore, setFeatureFlagOverride } from '@3da/core';
import { getTypeOptions } from './HolePanelSections';
import {
  applyHoleDraft,
  buildHoleFeature,
  buildHoleGhostMeshes,
  defaultHoleDraft,
  defaultHoleThreadDraft,
  draftFromHoleFeature,
  estimateCylinderFromFaceGroup,
  matchClosestThreadForDiameter,
  resolveHoleThreadSpec,
  validateHoleDraft,
} from './index';

describe('Threaded hole & external boss thread unit suite', () => {
  it('gates threaded and external-thread hole options behind default-OFF paramThreadsPlus', () => {
    setFeatureFlagOverride('paramThreadsPlus', false);
    expect(getTypeOptions().map((o) => o.value)).toEqual([
      'simple',
      'counterbore',
      'countersink',
      'counterdrill',
    ]);

    setFeatureFlagOverride('paramThreadsPlus', true);
    expect(getTypeOptions().map((o) => o.value)).toEqual([
      'simple',
      'counterbore',
      'countersink',
      'counterdrill',
      'threaded',
      'external-thread',
    ]);
    setFeatureFlagOverride('paramThreadsPlus', false);
  });

  it('resolves ISO/SAE/Tr/ACME/Custom fit-adjusted diameters and > 60 mm loose hint', () => {
    const base = defaultHoleThreadDraft();
    const std = resolveHoleThreadSpec(base, 'threaded');
    const loose = resolveHoleThreadSpec({ ...base, fitPreset: 'loose' }, 'threaded');
    expect(loose.spec.majorDiaMm).toBeGreaterThan(std.spec.majorDiaMm);
    expect(loose.spec.minorDiaMm).toBeGreaterThan(std.spec.minorDiaMm);
    expect(std.fitHint).toBeNull();

    const m100Std = resolveHoleThreadSpec({ ...base, sizeLabel: 'M100' }, 'threaded');
    expect(m100Std.fitHint).toContain('consider Loose');
    const m100Loose = resolveHoleThreadSpec(
      { ...base, sizeLabel: 'M100', fitPreset: 'loose' },
      'threaded',
    );
    expect(m100Loose.fitHint).toBeNull();

    const matched10 = matchClosestThreadForDiameter(10.05, base);
    expect(matched10.system).toBe('metric');
    expect(matched10.sizeLabel).toBe('M10');
    const matchedOdd = matchClosestThreadForDiameter(13.3, base);
    expect(matchedOdd.system).toBe('custom');
    expect(matchedOdd.customMajorDiaMm).toBe(13.3);
  });

  it('round-trips threaded & external-thread HoleFeatures through Timeline draft and ghosts', () => {
    const store = createDocumentStore(createDocument({ name: 'ThreadHoleDoc' }));
    const plane = {
      originMm: { x: 0, y: 0, z: 10 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    };
    const tSpec = resolveHoleThreadSpec(
      { ...defaultHoleThreadDraft(), fitPreset: 'snug', entryMode: 'countersink' },
      'threaded',
    );
    const thrDraft = {
      ...defaultHoleDraft({
        face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
        targetBodyId: 'ex-1',
        faceLabel: 'Block · top',
        facePlane: plane,
      }),
      holeType: 'threaded' as const,
      pointsMm: [{ x: 0, y: 0 }],
      thread: {
        ...defaultHoleThreadDraft(),
        fitPreset: 'snug' as const,
        entryMode: 'countersink' as const,
        resolvedSpec: tSpec.spec,
      },
    };
    expect(validateHoleDraft(thrDraft)).toEqual({ ok: true });
    const built = buildHoleFeature(thrDraft, 'h-1', 'Threaded 1');
    expect(built.threadSpec?.majorDiaMm).toBe(tSpec.spec.majorDiaMm);
    const restored = draftFromHoleFeature(built, 'Block · top', plane);
    expect(restored.holeType).toBe('threaded');
    expect(restored.thread?.fitPreset).toBe('snug');
    expect(restored.thread?.entryMode).toBe('countersink');
    expect(
      buildHoleGhostMeshes(thrDraft, {
        min: { x: -10, y: -10, z: 0 },
        max: { x: 10, y: 10, z: 10 },
      }).length,
    ).toBeGreaterThan(2);

    const extDraft = {
      ...thrDraft,
      holeType: 'external-thread' as const,
      thread: {
        ...defaultHoleThreadDraft(),
        cylinderAxis: {
          originMm: { x: 0, y: 0, z: 16 },
          axis: { x: 0, y: 0, z: -1 },
          radiusMm: 5,
          lengthMm: 16,
        },
      },
    };
    expect(validateHoleDraft(extDraft)).toEqual({ ok: true });
    expect(buildHoleGhostMeshes(extDraft).length).toBeGreaterThan(2);
    expect(applyHoleDraft(store, thrDraft, () => 'h-2')).toBeDefined();
  });

  it('estimates cylinder origin, inward axis, radius, and length from tessellated face group', () => {
    const segs = 16;
    const r = 5;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < segs; i += 1) {
      const a = (i / segs) * Math.PI * 2;
      pos.push(r * Math.cos(a), r * Math.sin(a), 0);
      pos.push(r * Math.cos(a), r * Math.sin(a), 16);
    }
    for (let i = 0; i < segs; i += 1) {
      const n = (i + 1) % segs;
      const b0 = i * 2;
      const t0 = i * 2 + 1;
      const b1 = n * 2;
      const t1 = n * 2 + 1;
      idx.push(b0, b1, t1, b0, t1, t0);
    }
    const cyl = estimateCylinderFromFaceGroup(
      {
        positionsMm: new Float32Array(pos),
        indices: new Uint32Array(idx),
        faceGroups: [{ faceId: 7, start: 0, count: idx.length, planar: false }],
      },
      7,
      { x: 5, y: 0, z: 15 },
    );
    expect(cyl).not.toBeNull();
    if (!cyl) return;
    expect(cyl.radiusMm).toBeCloseTo(5, 2);
    expect(cyl.lengthMm).toBeCloseTo(16, 2);
    expect(cyl.originMm.z).toBeCloseTo(16, 2);
    expect(cyl.axis.z).toBeCloseTo(-1, 3);
  });
});
