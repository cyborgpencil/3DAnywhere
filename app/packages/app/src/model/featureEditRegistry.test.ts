import { describe, expect, it, vi } from 'vitest';
import type { Feature } from '@3da/core';
import {
  ALL_EDITABLE_FEATURE_KINDS,
  openRegisteredFeatureEdit,
  resolveRegisteredEditingFeatureId,
  type FeatureEditSessions,
} from './featureEditRegistry';

function makeFeature(kind: Feature['kind'], targetKind?: 'solid' | 'sketch'): Feature {
  const base = { id: `f-${kind}-${targetKind ?? 'd'}`, name: kind, suppressed: false };
  switch (kind) {
    case 'extrude':
      return {
        ...base,
        kind,
        sketchId: 's1',
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
      };
    case 'cut':
      return {
        ...base,
        kind,
        sketchId: 's1',
        profileId: null,
        distanceMm: 10,
        direction: 'negative',
        targetBodyIds: ['b1'],
      };
    case 'revolve':
      return {
        ...base,
        kind,
        sketchId: 's1',
        profileId: null,
        axis: { kind: 'line', entityId: 'l1' },
        angleMode: 'full',
        angleDeg: 360,
        flip: false,
        operation: 'new-body',
      };
    case 'move':
      return {
        ...base,
        kind,
        targetKind: targetKind ?? 'solid',
        targetIds: ['b1'],
        deltaMm: { x: 1, y: 0, z: 0 },
      };
    case 'boolean':
      return {
        ...base,
        kind,
        operation: 'union',
        targetBodyId: 'b1',
        toolBodyIds: ['b2'],
        keepTools: false,
      };
    case 'split':
      return {
        ...base,
        kind,
        bodyId: 'b1',
        tool: { kind: 'plane', plane: 'XY', offsetMm: 0 },
        keep: 'both',
      };
    case 'hole':
      return {
        ...base,
        kind,
        face: { kind: 'face', featureId: 'b1', role: 'top' },
        pointsMm: [{ x: 0, y: 0 }],
        holeType: 'simple',
        diameterMm: 4,
        depth: 'through',
      };
    case 'fillet':
      return {
        ...base,
        kind,
        mode: 'fillet',
        edges: [{ featureId: 'b1', roleA: 'top', roleB: 'side:0' }],
        radiusMm: 2,
        tangentChain: true,
      };
    case 'linear-pattern':
      return {
        ...base,
        kind,
        bodyId: 'b1',
        direction: { kind: 'base', axis: 'x' },
        count: 3,
        distanceMode: 'spacing',
        distanceMm: 10,
        result: 'new-bodies',
      };
    case 'shell':
      return { ...base, kind, bodyId: 'b1', thicknessMm: 2, direction: 'inside', openFaces: [] };
    case 'draft':
      return { ...base, kind, bodyId: 'b1', angleDeg: 5, neutralPlane: 'XY', faces: [] };
    case 'sweep':
      return { ...base, kind, profileSketchId: 's1', pathSketchId: 's2', operation: 'new-body' };
    case 'loft':
      return { ...base, kind, profileSketchIds: ['s1', 's2'], ruled: false, operation: 'new-body' };
    case 'circular-pattern':
      return {
        ...base,
        kind,
        bodyId: 'b1',
        axis: { kind: 'base', axis: 'z' },
        count: 4,
        totalAngleDeg: 360,
        result: 'new-bodies',
      };
    case 'mirror-body':
      return {
        ...base,
        kind,
        bodyId: 'b1',
        plane: { kind: 'base', plane: 'XY' },
        result: 'new-body',
      };
    case 'direct-edit':
      return {
        ...base,
        kind,
        bodyId: 'b1',
        mode: 'push-pull',
        face: { kind: 'face', featureId: 'b1', role: 'top' },
        distanceMm: 2,
      };
    case 'bridge':
      return {
        ...base,
        kind,
        nodeA: { sketchId: 's1', pointId: 'p1' },
        nodeB: { sketchId: 's2', pointId: 'p2' },
        profile: { kind: 'round', diameterMm: 4 },
        rotationDeg: 0,
        operation: 'new-body',
      };
  }
}

function makeMockSessions(): FeatureEditSessions {
  return {
    extrude: { editingFeatureId: null, openExtrude: vi.fn(), cancelDraft: vi.fn() },
    revolve: { editingFeatureId: null, openRevolve: vi.fn(), cancelDraft: vi.fn() },
    hole: { editingFeatureId: null, openHole: vi.fn(), cancelDraft: vi.fn() },
    fillet: { editingFeatureId: null, openFillet: vi.fn(), cancelDraft: vi.fn() },
    booleanSession: { editingFeatureId: null, openBoolean: vi.fn(), cancelBoolean: vi.fn() },
    moveGizmo: { editingFeatureId: null, openEditMove: vi.fn(), cancelMove: vi.fn() },
    bridge: { editingFeatureId: null, openBridge: vi.fn(), cancelDraft: vi.fn() },
    move: { editingFeatureId: null, openEdit: vi.fn(), cancel: vi.fn(() => false) },
    split: { editingFeatureId: null, openSplit: vi.fn(), cancelSplit: vi.fn(() => false) },
    pattern: { editingFeatureId: null, openPattern: vi.fn(), cancelPattern: vi.fn(() => false) },
    solidTools: { editingFeatureId: null, openFeature: vi.fn(), cancel: vi.fn(() => false) },
  };
}

describe('featureEditRegistry', () => {
  it('routes all 17 Feature kinds plus sketch move to their owning editor and cancels others', () => {
    expect(ALL_EDITABLE_FEATURE_KINDS).toHaveLength(17);
    for (const kind of ALL_EDITABLE_FEATURE_KINDS) {
      const sessions = makeMockSessions();
      const feat = makeFeature(kind, 'solid');
      expect(openRegisteredFeatureEdit(feat, sessions)).toBe(true);
      expect(sessions.extrude.cancelDraft).toHaveBeenCalledTimes(1);
    }

    const sketchMoveSessions = makeMockSessions();
    const sketchMove = makeFeature('move', 'sketch');
    expect(openRegisteredFeatureEdit(sketchMove, sketchMoveSessions)).toBe(true);
    expect(sketchMoveSessions.move?.openEdit).toHaveBeenCalledWith(sketchMove);
    expect(sketchMoveSessions.moveGizmo.openEditMove).not.toHaveBeenCalled();

    const solidMoveSessions = makeMockSessions();
    const solidMove = makeFeature('move', 'solid');
    expect(openRegisteredFeatureEdit(solidMove, solidMoveSessions)).toBe(true);
    expect(solidMoveSessions.moveGizmo.openEditMove).toHaveBeenCalledWith(solidMove);
  });

  it('resolves editingFeatureId across all sessions including solidTools and bridge', () => {
    const s1 = makeMockSessions();
    expect(resolveRegisteredEditingFeatureId(s1)).toBeNull();

    const sSolid: FeatureEditSessions = {
      ...makeMockSessions(),
      solidTools: { editingFeatureId: 'shell-7', openFeature: vi.fn(), cancel: vi.fn(() => false) },
    };
    expect(resolveRegisteredEditingFeatureId(sSolid)).toBe('shell-7');

    const sBridge: FeatureEditSessions = {
      ...makeMockSessions(),
      bridge: { editingFeatureId: 'br-2', openBridge: vi.fn(), cancelDraft: vi.fn() },
    };
    expect(resolveRegisteredEditingFeatureId(sBridge)).toBe('br-2');
  });
});
