import { describe, expect, it } from 'vitest';
import { createDocument, createDocumentStore, updateFeatureCommand, type EdgeRef } from '@3da/core';
import { applyFilletDraft, defaultFilletDraft, isFilletDraftValid } from './applyFillet';
import { canonicalizeEdgeRef, countTangentChainAdded, edgeRefKey, toggleEdgeRef } from './edgeRefs';
import {
  CHAMFER_TOOL_DESCRIPTOR,
  DEFAULT_CHAMFER_ANGLE_DEG,
  DEFAULT_CHAMFER_DISTANCE_MM,
  DEFAULT_FILLET_RADIUS_MM,
  FILLET_PART_TOOL_DESCRIPTORS,
  FILLET_TOOL_DESCRIPTOR,
} from './manifest';

function makeDocStore() {
  let nextSeq = 1;
  const store = createDocumentStore(createDocument({ name: 'FilletTest.3da' }));
  return { store, nextId: () => `id-${String(nextSeq++)}` };
}

const EDGE_A: EdgeRef = { featureId: 'ex-1', roleA: 'side:e1', roleB: 'cap:end' };
const EDGE_B: EdgeRef = { featureId: 'ex-1', roleA: 'cap:start', roleB: 'side:e1' };

describe('fillet feature module', () => {
  it('declares Part-mode tool descriptors with defaults and shortcuts', () => {
    expect(FILLET_PART_TOOL_DESCRIPTORS).toEqual([FILLET_TOOL_DESCRIPTOR, CHAMFER_TOOL_DESCRIPTOR]);
    expect(FILLET_TOOL_DESCRIPTOR.shortcut).toBe('Shift+F');
    expect(FILLET_TOOL_DESCRIPTOR.modes).toEqual(['model']);
    expect(CHAMFER_TOOL_DESCRIPTOR.shortcut).toBe('Shift+C');
    expect(DEFAULT_FILLET_RADIUS_MM).toBe(3);
    expect(DEFAULT_CHAMFER_DISTANCE_MM).toBe(3);
    expect(DEFAULT_CHAMFER_ANGLE_DEG).toBe(45);
  });

  it('canonicalizes, toggles, adds, and counts tangent-chain edges', () => {
    expect(canonicalizeEdgeRef(EDGE_A)).toEqual({
      featureId: 'ex-1',
      roleA: 'cap:end',
      roleB: 'side:e1',
    });
    const added = toggleEdgeRef([], EDGE_A, 'toggle');
    expect(added).toHaveLength(1);
    expect(toggleEdgeRef(added, EDGE_A, 'toggle')).toEqual([]);
    expect(toggleEdgeRef(added, EDGE_A, 'add')).toHaveLength(1);

    const chainMap = new Map<string, readonly EdgeRef[]>([[edgeRefKey(EDGE_A), [EDGE_B]]]);
    expect(countTangentChainAdded([EDGE_A], chainMap, true)).toBe(1);
    expect(countTangentChainAdded([EDGE_A], chainMap, false)).toBe(0);
  });

  it('validates fillet and chamfer draft dimensions', () => {
    const fillet = defaultFilletDraft('fillet', [EDGE_A]);
    expect(fillet.radiusMm).toBe(3);
    expect(fillet.tangentChain).toBe(true);
    expect(isFilletDraftValid(fillet)).toBe(true);
    expect(isFilletDraftValid({ ...fillet, edges: [] })).toBe(false);
    expect(isFilletDraftValid({ ...fillet, radiusMm: 0 })).toBe(false);

    const twoDist = {
      ...defaultFilletDraft('chamfer', [EDGE_A]),
      chamferType: 'two-distances' as const,
    };
    expect(isFilletDraftValid({ ...twoDist, distance2Mm: 0 })).toBe(false);
    const angle = {
      ...defaultFilletDraft('chamfer', [EDGE_A]),
      chamferType: 'distance-angle' as const,
    };
    expect(isFilletDraftValid({ ...angle, angleDeg: 90 })).toBe(false);
    expect(isFilletDraftValid({ ...angle, angleDeg: 35 })).toBe(true);
  });

  it('commits one Fillet or Chamfer per OK with single-step undo/redo and edit updates', () => {
    const { store, nextId } = makeDocStore();
    const res1 = applyFilletDraft(store, defaultFilletDraft('fillet', [EDGE_A]), nextId);
    const res2 = applyFilletDraft(
      store,
      {
        ...defaultFilletDraft('chamfer', [EDGE_B]),
        chamferType: 'distance-angle',
        distanceMm: 2,
        angleDeg: 30,
      },
      nextId,
    );
    expect(res1?.name).toBe('Fillet 1');
    expect(res2?.name).toBe('Chamfer 1');

    const active = () => {
      const comp = store.getDocument().nodes[store.getDocument().activeComponentId];
      return comp?.kind === 'component' ? comp.features : [];
    };
    expect(active().map((f) => f.name)).toEqual(['Fillet 1', 'Chamfer 1']);
    expect(store.undo()).toBe('document');
    expect(active().map((f) => f.name)).toEqual(['Fillet 1']);
    expect(store.redo()).toBe('document');
    expect(active()).toHaveLength(2);

    if (!res1) throw new Error('expected fillet feature id');
    const updated = store.dispatch(
      updateFeatureCommand(store.getDocument().activeComponentId, res1.featureId, {
        mode: 'fillet',
        edges: [canonicalizeEdgeRef(EDGE_A)],
        radiusMm: 1.5,
        tangentChain: false,
      }),
    );
    expect(updated).toBe(true);
    expect(active()[0]).toMatchObject({ kind: 'fillet', radiusMm: 1.5, tangentChain: false });

    const converted = applyFilletDraft(
      store,
      { ...defaultFilletDraft('chamfer', [EDGE_A]), distanceMm: 2 },
      nextId,
      res1.featureId,
    );
    expect(converted?.featureId).toBe(res1.featureId);
    expect(active()[0]).toMatchObject({
      id: res1.featureId,
      kind: 'fillet',
      mode: 'chamfer',
      distanceMm: 2,
    });
    expect(store.undo()).toBe('document');
    expect(active()[0]).toMatchObject({ id: res1.featureId, mode: 'fillet', radiusMm: 1.5 });
  });
});
