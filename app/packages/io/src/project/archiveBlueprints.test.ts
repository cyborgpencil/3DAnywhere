import { describe, expect, it } from 'vitest';
import {
  addBlueprintBoxCommand,
  addBlueprintCommand,
  createBlueprintBox,
  createDocument,
  createDocumentStore,
  setBlueprintBoxModelCommand,
  setBlueprintBoxViewCommand,
} from '@3da/core';
import { ImportSafetyError } from '../safety/caps';
import { packProjectArchive, unpackProjectArchive } from './archive';
import { validateBlueprints } from './validateBlueprints';

describe('project archive blueprints persistence', () => {
  it('round-trips blueprints with placed models and per-box views in a .3da archive', () => {
    const store = createDocumentStore(createDocument({ name: 'Sheets' }));
    store.dispatch(addBlueprintCommand({ id: 'bp-1', name: 'Blueprint 1', boxes: [] }));
    store.dispatch(addBlueprintBoxCommand('bp-1', createBlueprintBox('b1')));
    store.dispatch(addBlueprintBoxCommand('bp-1', createBlueprintBox('b2')));
    store.dispatch(setBlueprintBoxModelCommand('bp-1', 'b1', 'body-1', 'Body 1'));
    store.applyTransient(
      setBlueprintBoxViewCommand('bp-1', 'b2', {
        dir: { x: 0, y: 0, z: 1 },
        up: { x: 0, y: 1, z: 0 },
        zoom: 1.5,
      }),
    );
    const reopened = unpackProjectArchive(
      packProjectArchive({ document: store.getDocument(), savedAt: 3 }),
    );
    const boxes = reopened.document.blueprints?.[0]?.boxes ?? [];
    expect(reopened.document.blueprints?.[0]?.name).toBe('Blueprint 1');
    expect(boxes).toHaveLength(2);
    expect(boxes[0]?.modelRowId).toBe('body-1');
    expect(boxes[1]?.view.zoom).toBe(1.5);
    expect(boxes[1]?.view.dir.z).toBe(1);
  });

  it('opens projects without blueprints and rejects malformed or oversized lists', () => {
    expect(() => {
      validateBlueprints(undefined);
    }).not.toThrow();
    expect(() => {
      validateBlueprints([]);
    }).not.toThrow();
    expect(() => {
      validateBlueprints('nope');
    }).toThrow(ImportSafetyError);
    const box = (id: string) => ({
      id,
      modelRowId: null,
      modelName: null,
      view: { dir: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 0, z: 1 }, zoom: 1 },
    });
    expect(() => {
      validateBlueprints([{ id: 'a', name: 'A', boxes: ['1', '2', '3', '4'].map(box) }]);
    }).toThrow(ImportSafetyError);
    expect(() => {
      validateBlueprints([{ id: 'a', name: 'A', boxes: [{ ...box('1'), view: { zoom: 0 } }] }]);
    }).toThrow(ImportSafetyError);
    expect(() => {
      validateBlueprints([
        { id: 'a', name: 'A', boxes: [] },
        { id: 'a', name: 'B', boxes: [] },
      ]);
    }).toThrow(ImportSafetyError);
  });
});
