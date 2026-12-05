import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SKETCH_LAYER_COLOR,
  DEFAULT_SKETCH_LAYER_ID,
  addSketchEntityCommand,
  addSketchLayerCommand,
  createDefaultMachineExportSettings,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  getActiveSketchLayerId,
  getSketchLayers,
  getSketchNode,
  moveEntitiesToLayerCommand,
  nextDefaultLayerSpec,
  resolveEntityLayerId,
  setActiveSketchLayerCommand,
  setMachineExportSettingsCommand,
  updateSketchLayerCommand,
} from '@3da/core';

describe('sketch layers and machine export commands', () => {
  it('initializes new sketches with one Cut layer and assigns new geometry to the active layer', () => {
    const store = createDocumentStore(createDocument({ name: 'Bracket' }));
    store.dispatch(createSketchCommand({ id: 'sk-1' }));
    const sk = getSketchNode(store.getDocument(), 'sk-1');
    expect(sk).toBeDefined();
    if (!sk) return;
    expect(getSketchLayers(sk)).toEqual([
      {
        id: DEFAULT_SKETCH_LAYER_ID,
        name: 'Cut',
        color: DEFAULT_SKETCH_LAYER_COLOR,
        intent: 'cut',
      },
    ]);
    expect(getActiveSketchLayerId(sk)).toBe(DEFAULT_SKETCH_LAYER_ID);

    store.dispatch(
      addSketchEntityCommand('sk-1', {
        id: 'p1',
        kind: 'point',
        xMm: 0,
        yMm: 0,
        construction: false,
      }),
    );
    const afterPt = getSketchNode(store.getDocument(), 'sk-1');
    expect(afterPt?.entities.p1?.layerId).toBe(DEFAULT_SKETCH_LAYER_ID);
  });

  it('adds, updates, activates, moves entities between layers, and saves machine settings with undo/redo', () => {
    const store = createDocumentStore(createDocument({ name: 'Bracket' }));
    store.dispatch(createSketchCommand({ id: 'sk-1' }));
    store.dispatch(
      addSketchEntityCommand('sk-1', {
        id: 'p1',
        kind: 'point',
        xMm: 5,
        yMm: 5,
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk-1', {
        id: 'c1',
        kind: 'circle',
        centerPointId: 'p1',
        diameterMm: 10,
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk-1', {
        id: 'ref-p',
        kind: 'point',
        xMm: 0,
        yMm: 0,
        construction: false,
        reference: true,
      }),
    );

    const sk0 = getSketchNode(store.getDocument(), 'sk-1');
    if (!sk0) throw new Error('expected sketch');
    const spec = nextDefaultLayerSpec(getSketchLayers(sk0));
    expect(spec.name).toBe('Engrave');
    expect(spec.intent).toBe('engrave');

    const beforeAddJson = JSON.stringify(store.getDocument());
    store.dispatch(addSketchLayerCommand('sk-1', { id: 'layer-2', ...spec }, true));
    const skAfterAdd = getSketchNode(store.getDocument(), 'sk-1');
    if (!skAfterAdd) throw new Error('expected sketch');
    expect(getSketchLayers(skAfterAdd)).toHaveLength(2);
    expect(getActiveSketchLayerId(skAfterAdd)).toBe('layer-2');

    store.undo();
    expect(JSON.stringify(store.getDocument())).toBe(beforeAddJson);
    store.redo();

    store.dispatch(
      updateSketchLayerCommand('sk-1', 'layer-2', {
        name: 'Logo',
        color: '#2ec4c6',
        intent: 'score',
      }),
    );
    const skUpdated = getSketchNode(store.getDocument(), 'sk-1');
    if (!skUpdated) throw new Error('expected sketch');
    expect(getSketchLayers(skUpdated)[1]).toEqual({
      id: 'layer-2',
      name: 'Logo',
      color: '#2ec4c6',
      intent: 'score',
    });

    store.dispatch(setActiveSketchLayerCommand('sk-1', DEFAULT_SKETCH_LAYER_ID));
    const skActive = getSketchNode(store.getDocument(), 'sk-1');
    if (!skActive) throw new Error('expected sketch');
    expect(getActiveSketchLayerId(skActive)).toBe(DEFAULT_SKETCH_LAYER_ID);

    const beforeMove = JSON.stringify(store.getDocument());
    store.dispatch(moveEntitiesToLayerCommand('sk-1', ['c1', 'ref-p'], 'layer-2'));
    const skMoved = getSketchNode(store.getDocument(), 'sk-1');
    const c1 = skMoved?.entities.c1;
    if (!skMoved || !c1) throw new Error('expected sketch and circle');
    expect(resolveEntityLayerId(skMoved, c1)).toBe('layer-2');
    // Reference entities stay untouched
    expect(skMoved.entities['ref-p']?.layerId).toBeUndefined();
    store.undo();
    expect(JSON.stringify(store.getDocument())).toBe(beforeMove);

    const settings = createDefaultMachineExportSettings(
      getSketchLayers(skMoved),
      'laser',
      'Bracket',
    );
    store.dispatch(setMachineExportSettingsCommand(settings));
    expect(store.getDocument().machineExport).toEqual(settings);
    store.undo();
    expect(store.getDocument().machineExport).toBeUndefined();
  });
});
