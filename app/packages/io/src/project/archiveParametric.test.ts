import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  applyParametricObjectCommand,
  createDocument,
  createDocumentStore,
  type ParametricObjectInstance,
} from '@3da/core';
import { ImportSafetyError } from '../safety/caps';
import { packProjectArchive, unpackProjectArchive } from './archive';

describe('project archive parametricObjects persistence', () => {
  it('stays on Schema 13 and round-trips parametricObjects in .3da archive', () => {
    expect(CURRENT_SCHEMA_VERSION).toBe(13);
    const store = createDocumentStore(createDocument({ name: 'ParamBox' }));
    const compId = store.getDocument().activeComponentId;
    store.dispatch(
      applyParametricObjectCommand({
        instanceId: 'p-inst-1',
        definitionId: 'organizer-bin',
        name: 'Parametric Organizer Bin',
        componentId: compId,
        values: { L: 120, W: 80, H: 35, cols: 3, rows: 2 },
        updatedAt: 123456,
        planes: [{ id: 'p-pl-1', name: 'Bin Top', offsetMm: 35 }],
        sketches: [
          {
            id: 'p-sk-1',
            name: 'Bin Outer',
            planeId: null,
            rects: [{ x: -60, y: -40, w: 120, h: 80 }],
          },
        ],
        features: [
          { id: 'p-f-1', name: 'Organizer Bin', op: 'new', sketchId: 'p-sk-1', distanceMm: 35 },
        ],
      }),
    );

    const packed = packProjectArchive({ document: store.getDocument(), savedAt: 2 });
    const reopened = unpackProjectArchive(packed);
    expect(reopened.document.parametricObjects).toHaveLength(1);
    expect(reopened.document.parametricObjects?.[0]?.definitionId).toBe('organizer-bin');
    expect(reopened.document.parametricObjects?.[0]?.values.L).toBe(120);
  });

  it('opens documents without parametricObjects unchanged', () => {
    const store = createDocumentStore(createDocument({ name: 'Plain' }));
    const packed = packProjectArchive({ document: store.getDocument(), savedAt: 1 });
    const reopened = unpackProjectArchive(packed);
    expect(reopened.document.parametricObjects).toBeUndefined();
  });

  it('rejects malformed parametricObjects entries', () => {
    const badArchive = (badList: unknown) => () => {
      const store = createDocumentStore(createDocument({ name: 'CorruptParam' }));
      const doc = store.getDocument();
      store.replaceDocument(
        { ...doc, parametricObjects: badList as readonly ParametricObjectInstance[] },
        'Corrupt',
      );
      return unpackProjectArchive(
        packProjectArchive({ document: store.getDocument(), savedAt: 1 }),
      );
    };

    expect(
      badArchive([
        {
          id: '',
          definitionId: 'x',
          name: 'y',
          componentId: 'c',
          values: {},
          ownedPlaneIds: [],
          ownedSketchIds: [],
          ownedFeatureIds: [],
          updatedAt: 1,
        },
      ]),
    ).toThrow(ImportSafetyError);
    expect(
      badArchive([
        {
          id: '1',
          definitionId: 'x',
          name: 'y',
          componentId: 'c',
          values: { L: Number.NaN },
          ownedPlaneIds: [],
          ownedSketchIds: [],
          ownedFeatureIds: [],
          updatedAt: 1,
        },
      ]),
    ).toThrow(ImportSafetyError);
    expect(
      badArchive([
        {
          id: 'dup',
          definitionId: 'x',
          name: 'y',
          componentId: 'c',
          values: {},
          ownedPlaneIds: [],
          ownedSketchIds: [],
          ownedFeatureIds: [],
          updatedAt: 1,
        },
        {
          id: 'dup',
          definitionId: 'x',
          name: 'y',
          componentId: 'c',
          values: {},
          ownedPlaneIds: [],
          ownedSketchIds: [],
          ownedFeatureIds: [],
          updatedAt: 2,
        },
      ]),
    ).toThrow(ImportSafetyError);
  });
});
