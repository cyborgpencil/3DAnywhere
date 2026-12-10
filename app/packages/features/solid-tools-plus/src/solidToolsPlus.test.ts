import { describe, expect, it } from 'vitest';
import {
  offsetMeshFacePatch,
  validateCircularPatternDraft,
  validateDirectEditDraft,
  validateLoftDraft,
  validateShellDraft,
  validateSweepDraft,
} from './solidToolsMath';
import { PART_MORE_DESCRIPTORS, SHELL_FEATURE_MANIFEST } from './manifest';

describe('solid-tools-plus manifests & math (C28-C30, C32)', () => {
  it('registers live Shell manifest and Part More descriptors', () => {
    expect(SHELL_FEATURE_MANIFEST.railId).toBe('shell');
    expect(SHELL_FEATURE_MANIFEST.actionId).toBe('tool.shell');
    expect(PART_MORE_DESCRIPTORS.map((d) => d.actionId)).toEqual([
      'tool.draft',
      'tool.sweep',
      'tool.loft',
      'tool.circularPattern',
      'tool.mirrorBody',
      'tool.directEdit',
    ]);
  });

  it('validates shell, sweep, loft, circular pattern, and broken direct-edit drafts', () => {
    expect(
      validateShellDraft({
        bodyId: 'ex-1',
        thicknessMm: 0,
        direction: 'inside',
        openFaces: [],
        faceLabel: 'Top',
      }),
    ).toMatch(/positive/);
    expect(
      validateSweepDraft({
        profileSketchId: 's1',
        pathSketchId: 's1',
        operation: 'new-body',
        targetBodyIds: [],
      }),
    ).toMatch(/different/);
    expect(
      validateLoftDraft({
        sketchAId: 's1',
        sketchBId: 's2',
        ruled: false,
        operation: 'new-body',
        targetBodyIds: [],
      }),
    ).toBeNull();
    expect(
      validateCircularPatternDraft({
        bodyId: 'ex-1',
        axisKind: 'base',
        baseAxis: 'z',
        axisId: '',
        count: 6,
        totalAngleDeg: 360,
        result: 'join',
      }),
    ).toBeNull();
    expect(
      validateDirectEditDraft({
        bodyId: 'ex-1',
        mode: 'push-pull',
        face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
        faceLabel: 'Top',
        distanceMm: 8,
        deltaMm: { x: 0, y: 0, z: 8 },
        broken: true,
      }),
    ).toMatch(/Pick/);
  });

  it('translates unique mesh patch vertices for imported STL/3MF direct editing (DE2)', () => {
    const pos = new Float32Array([0, 0, 10, 20, 0, 10, 20, 20, 10, 0, 0, 0]);
    const shifted = offsetMeshFacePatch(pos, [0, 1, 2, 1], { x: 0, y: 0, z: 5 });
    expect(Array.from(shifted)).toEqual([0, 0, 15, 20, 0, 15, 20, 20, 15, 0, 0, 0]);
  });

  it('validates multi-profile Loft drafts (>= 2 distinct sketches)', () => {
    expect(
      validateLoftDraft({
        sketchAId: 's1',
        sketchBId: 's2',
        profileSketchIds: ['s1', 's2', 's3'],
        ruled: false,
        operation: 'new-body',
        targetBodyIds: [],
      }),
    ).toBeNull();
    expect(
      validateLoftDraft({
        sketchAId: 's1',
        sketchBId: 's2',
        profileSketchIds: ['s1', 's2', 's1'],
        ruled: false,
        operation: 'new-body',
        targetBodyIds: [],
      }),
    ).toMatch(/distinct/);
  });
});
