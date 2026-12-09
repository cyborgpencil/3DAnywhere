import { describe, expect, it } from 'vitest';
import {
  assignBodyMaterialCommand,
  clearBodyMaterialCommand,
  createDocument,
  createDocumentStore,
} from '@3da/core';
import { MATERIAL_PRESETS, bodyStyleFromPreset, materialPresetById } from './presets';

describe('materials feature (Item 16)', () => {
  it('provides the 10 curated Material presets including Aluminum, PLA Teal, and Matte Black', () => {
    expect(MATERIAL_PRESETS).toHaveLength(10);
    expect(materialPresetById('pla-teal')?.colorHex).toBe('#2EC4C6');
    expect(materialPresetById('aluminum')?.metalness).toBeGreaterThan(0.8);
    expect(materialPresetById('clear-acrylic')?.roughness).toBeLessThan(0.2);
  });

  it('assigns and clears bodyStyles in a single undoable step each', () => {
    const store = createDocumentStore(createDocument({ name: 'MatTest' }));
    const tealPreset = materialPresetById('pla-teal');
    if (!tealPreset) throw new Error('missing preset');
    const teal = bodyStyleFromPreset(tealPreset);
    store.dispatch(assignBodyMaterialCommand(['ex-1'], teal));
    expect(store.getDocument().bodyStyles?.['ex-1']).toEqual(teal);

    store.undo();
    expect(store.getDocument().bodyStyles).toBeUndefined();

    store.redo();
    expect(store.getDocument().bodyStyles?.['ex-1']?.colorHex).toBe('#2EC4C6');

    store.dispatch(clearBodyMaterialCommand(['ex-1']));
    expect(store.getDocument().bodyStyles).toBeUndefined();
    store.undo();
    expect(store.getDocument().bodyStyles?.['ex-1']?.colorHex).toBe('#2EC4C6');
  });
});
