import { describe, expect, it } from 'vitest';
import { createDocument, findBasePlaneId } from '../document/factory';
import { createDocumentStore } from '../store/documentStore';
import {
  addFeatureCommand,
  removeFeatureCommand,
  reorderFeatureCommand,
  setRollbackCommand,
  suppressFeatureCommand,
  updateFeatureCommand,
} from './featureCommands';

function seededStore() {
  const store = createDocumentStore(createDocument({ name: 'Test.3da' }));
  return store;
}

describe('feature timeline commands', () => {
  it('adds, updates, suppresses, reorders, rolls back, and removes features', () => {
    const store = seededStore();
    const componentId = store.getDocument().activeComponentId;
    const planeId = findBasePlaneId(store.getDocument(), 'XY');
    expect(planeId).toBeTruthy();

    const sketchId = 'sk-1';
    const f1 = {
      id: 'f-1',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude' as const,
      sketchId,
      profileId: null,
      distanceMm: 10,
      direction: 'positive' as const,
    };
    const f2 = { ...f1, id: 'f-2', name: 'Extrude 2', distanceMm: 5 };

    expect(store.dispatch(addFeatureCommand(componentId, f1))).toBe(true);
    expect(store.dispatch(addFeatureCommand(componentId, f2))).toBe(true);
    expect(store.dispatch(updateFeatureCommand(componentId, 'f-1', { distanceMm: 12 }))).toBe(true);
    expect(store.dispatch(suppressFeatureCommand(componentId, 'f-2', true))).toBe(true);
    expect(store.dispatch(reorderFeatureCommand(componentId, 'f-2', 0))).toBe(true);
    expect(
      store.dispatch(setRollbackCommand(componentId, { mode: 'after', featureId: 'f-2' })),
    ).toBe(true);

    const component = store.getDocument().nodes[componentId];
    expect(component?.kind).toBe('component');
    if (component?.kind !== 'component') return;
    expect(component.features.map((f) => f.id)).toEqual(['f-2', 'f-1']);
    expect(component.features[1]?.distanceMm).toBe(12);
    expect(component.features[0]?.suppressed).toBe(true);
    expect(component.rollback).toEqual({ mode: 'after', featureId: 'f-2' });

    expect(store.dispatch(removeFeatureCommand(componentId, 'f-2'))).toBe(true);
    const after = store.getDocument().nodes[componentId];
    expect(after?.kind === 'component' ? after.features.map((f) => f.id) : []).toEqual(['f-1']);
    store.undo();
    const undone = store.getDocument().nodes[componentId];
    expect(undone?.kind === 'component' ? undone.features.map((f) => f.id) : []).toEqual([
      'f-2',
      'f-1',
    ]);
  });
});
