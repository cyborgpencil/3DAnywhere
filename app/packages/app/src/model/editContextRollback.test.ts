import { describe, expect, it, vi } from 'vitest';
import {
  addFeatureCommand,
  createDocument,
  createDocumentStore,
  type ExtrudeFeature,
  type Feature,
} from '@3da/core';
import type { Kernel } from '@3da/kernel';
import {
  computeEditRollback,
  computePreviewRollback,
  effectiveTimelineRollback,
  isFeatureBrokenReference,
} from './editContextRollback';
import { createRebuildController } from './rebuildController';

function makeExtrude(id: string, name: string): ExtrudeFeature {
  return {
    id,
    kind: 'extrude',
    name,
    suppressed: false,
    sketchId: 'sk-1',
    profileId: null,
    distanceMm: 10,
    direction: 'positive',
  };
}

describe('editContextRollback', () => {
  const f1 = makeExtrude('f1', 'Extrude 1');
  const f2: Feature = {
    id: 'f2',
    kind: 'fillet',
    name: 'Fillet 1',
    suppressed: false,
    mode: 'fillet',
    edges: [{ featureId: 'f1', roleA: 'cap:end', roleB: 'side:0' }],
    radiusMm: 2,
    tangentChain: true,
  };
  const features: readonly Feature[] = [f1, f2];

  it('computes pre-feature rollback for index 0 and index > 0, and clears in full mode', () => {
    expect(computeEditRollback(features, 'f1', 'pre-feature')).toEqual({ mode: 'start' });
    expect(computeEditRollback(features, 'f2', 'pre-feature')).toEqual({
      mode: 'after',
      featureId: 'f1',
    });
    expect(computeEditRollback(features, 'f2', 'full')).toBeNull();
    expect(computeEditRollback(features, null, 'pre-feature')).toBeNull();

    expect(computePreviewRollback(features, 'f2', 'pre-feature')).toEqual({
      mode: 'after',
      featureId: 'f2',
    });
    expect(computePreviewRollback(features, 'f2', 'full')).toBeUndefined();
    expect(effectiveTimelineRollback({ mode: 'end' }, { mode: 'after', featureId: 'f1' })).toEqual({
      mode: 'after',
      featureId: 'f1',
    });
  });

  it('flags any warning or failed timeline status for re-pick', () => {
    expect(isFeatureBrokenReference(undefined)).toBe(false);
    expect(isFeatureBrokenReference({ status: 'ok' })).toBe(false);
    expect(isFeatureBrokenReference({ status: 'warning', message: 'Missing face' })).toBe(true);
    expect(isFeatureBrokenReference({ status: 'failed', message: 'Rebuild failed' })).toBe(true);
  });

  it('applies transient edit context in rebuildController without creating undo entries', () => {
    const store = createDocumentStore(createDocument({ name: 'EditCtx.3da' }));
    const compId = store.getDocument().activeComponentId;
    store.dispatch(addFeatureCommand(compId, f1));
    store.dispatch(addFeatureCommand(compId, f2));
    expect(store.canUndo()).toBe(true);
    const rebuildCalls: unknown[] = [];
    const kernel: Kernel = {
      rebuild: vi.fn((req: { readonly rollback?: unknown }) => {
        rebuildCalls.push(req.rollback);
        return Promise.resolve({
          status: 'ok' as const,
          shapes: [],
          featureReports: [],
          rolledBackToLastGood: false,
        });
      }),
      tessellate: vi.fn(),
      dispose: vi.fn(),
    } as unknown as Kernel;

    const ctrl = createRebuildController(store, kernel);
    const docBefore = store.getDocument();
    ctrl.setEditContext({ mode: 'start' }, { mode: 'after', featureId: 'f1' });
    expect(ctrl.getEditContext()).toEqual({ mode: 'start' });
    expect(ctrl.getMeshes()).toEqual([]);
    expect(store.getDocument()).toBe(docBefore);

    // Clearing restores without mutating document or undo stack
    ctrl.setEditContext(null, null);
    expect(ctrl.getEditContext()).toBeNull();
    expect(store.getDocument()).toBe(docBefore);
    expect(rebuildCalls).toHaveLength(0);
    ctrl.dispose();
  });
});
