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
  it('persists and round-trips parametricObjects in .3da archive', () => {
    expect(CURRENT_SCHEMA_VERSION).toBeGreaterThanOrEqual(13);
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

  it('round-trips Move/Rotate/Scale (with pivotMm) alongside parametricObjects and rejects scale <= 0', () => {
    const store = createDocumentStore(createDocument({ name: 'ParamMoveSave' }));
    const doc = store.getDocument();
    const compId = doc.activeComponentId;
    store.dispatch(
      applyParametricObjectCommand({
        instanceId: 'p-inst-mv',
        definitionId: 'l-bracket',
        name: 'L-Bracket',
        componentId: compId,
        values: { width: 50, thickness: 6, legA: 100, legB: 100 },
        updatedAt: 5000,
        planes: [],
        sketches: [
          {
            id: 'p-sk-lb',
            name: 'Base',
            planeId: null,
            rects: [{ x: 0, y: 0, w: 50, h: 100 }],
          },
        ],
        features: [{ id: 'p-f-lb', name: 'Base', op: 'new', sketchId: 'p-sk-lb', distanceMm: 6 }],
      }),
    );
    const updatedDoc = store.getDocument();
    const comp = updatedDoc.nodes[compId];
    if (comp?.kind !== 'component') throw new Error('Missing component');
    store.replaceDocument(
      {
        ...updatedDoc,
        nodes: {
          ...updatedDoc.nodes,
          [compId]: {
            ...comp,
            features: [
              ...comp.features,
              {
                id: 'mv-param',
                kind: 'move',
                name: 'Transform 1',
                suppressed: false,
                targetKind: 'solid',
                targetIds: ['p-f-lb'],
                deltaMm: { x: 15, y: 20, z: 5 },
                rotationDeg: { x: 0, y: 0, z: 45 },
                scale: { x: 1.5, y: 1.5, z: 1.5 },
                pivotMm: { x: 25, y: 50, z: 3 },
              },
            ],
          },
        },
      },
      'Add parametric move',
    );

    const packed = packProjectArchive({ document: store.getDocument(), savedAt: 10 });
    const reopened = unpackProjectArchive(packed);
    const reopenedComp = reopened.document.nodes[reopened.document.activeComponentId];
    expect(reopenedComp?.kind).toBe('component');
    if (reopenedComp?.kind === 'component') {
      const mv = reopenedComp.features.find((f) => f.id === 'mv-param');
      expect(mv).toMatchObject({
        kind: 'move',
        deltaMm: { x: 15, y: 20, z: 5 },
        rotationDeg: { x: 0, y: 0, z: 45 },
        scale: { x: 1.5, y: 1.5, z: 1.5 },
        pivotMm: { x: 25, y: 50, z: 3 },
      });
    }

    // Regenerate after reload and verify Move targetIds remapped seamlessly
    const reloadStore = createDocumentStore(reopened.document);
    reloadStore.dispatch(
      applyParametricObjectCommand({
        instanceId: 'p-inst-mv',
        definitionId: 'l-bracket',
        name: 'L-Bracket',
        componentId: reopened.document.activeComponentId,
        values: { width: 65, thickness: 8, legA: 120, legB: 120 },
        updatedAt: 6000,
        planes: [],
        sketches: [
          {
            id: 'p-sk-lb2',
            name: 'Base',
            planeId: null,
            rects: [{ x: 0, y: 0, w: 65, h: 120 }],
          },
        ],
        features: [{ id: 'p-f-lb2', name: 'Base', op: 'new', sketchId: 'p-sk-lb2', distanceMm: 8 }],
      }),
    );
    const postReloadComp = reloadStore.getDocument().nodes[reopened.document.activeComponentId];
    if (postReloadComp?.kind === 'component') {
      const mv = postReloadComp.features.find((f) => f.id === 'mv-param');
      expect(mv).toMatchObject({ targetIds: ['p-f-lb2'] });
    }

    // Corrupt non-positive scale fails validation on open
    const cur = store.getDocument();
    const cNode = cur.nodes[compId];
    if (cNode?.kind !== 'component') throw new Error('Missing component');
    const corrupt = {
      ...cur,
      nodes: {
        ...cur.nodes,
        [compId]: {
          ...cNode,
          features: cNode.features.map((f) =>
            f.id === 'mv-param' && f.kind === 'move' ? { ...f, scale: { x: 0, y: 1, z: 1 } } : f,
          ),
        },
      },
    };
    const corruptBuf = packProjectArchive({ document: corrupt, savedAt: 11 });
    expect(() => unpackProjectArchive(corruptBuf)).toThrow(ImportSafetyError);
  });
});
