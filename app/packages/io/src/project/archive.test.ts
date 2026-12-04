import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  addFeatureCommand,
  createDocument,
  createDocumentStore,
  type BooleanFeature,
} from '@3da/core';
import { zipSync, strToU8 } from 'fflate';
import { ImportSafetyError } from '../safety/caps';
import { packProjectArchive, unpackProjectArchive } from './archive';

describe('project archive', () => {
  it('round-trips a schema 1 .3da archive and refuses newer schemas or missing manifests', () => {
    const store = createDocumentStore(createDocument({ name: 'Bracket.3da' }));
    const boolFeature: BooleanFeature = {
      id: 'bool-1',
      name: 'Boolean 1',
      suppressed: false,
      kind: 'boolean',
      operation: 'subtract',
      targetBodyId: 'ex-1',
      toolBodyIds: ['ex-2'],
      keepTools: true,
    };
    store.dispatch(addFeatureCommand(store.getDocument().activeComponentId, boolFeature));
    const document = store.getDocument();
    const stl = new Uint8Array([0, 1, 2, 3]);
    const packed = packProjectArchive({
      document,
      appVersion: '0.0.0',
      savedAt: 1,
      attachments: { 'imports/body-1.stl': stl },
    });
    const opened = unpackProjectArchive(packed);
    expect(opened.format).toBe('3da');
    expect(opened.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(opened.appVersion).toBe('0.0.0');
    expect(opened.document.name).toBe('Bracket.3da');
    expect(opened.document.id).toBe(document.id);
    const comp = opened.document.nodes[opened.document.activeComponentId];
    expect(comp?.kind).toBe('component');
    expect(comp?.kind === 'component' ? comp.features[0] : null).toEqual(boolFeature);
    expect(Array.from(opened.attachments['imports/body-1.stl'] ?? [])).toEqual([0, 1, 2, 3]);

    const badOpZip = zipSync({
      'project.json': strToU8(
        JSON.stringify({
          format: '3da',
          schemaVersion: CURRENT_SCHEMA_VERSION,
          document: {
            ...document,
            nodes: {
              ...document.nodes,
              [document.activeComponentId]: {
                ...comp,
                features: [{ ...boolFeature, operation: 'xor' }],
              },
            },
          },
        }),
      ),
    });
    expect(() => unpackProjectArchive(badOpZip)).toThrow(ImportSafetyError);

    const emptyToolsZip = zipSync({
      'project.json': strToU8(
        JSON.stringify({
          format: '3da',
          schemaVersion: CURRENT_SCHEMA_VERSION,
          document: {
            ...document,
            nodes: {
              ...document.nodes,
              [document.activeComponentId]: {
                ...comp,
                features: [{ ...boolFeature, toolBodyIds: [] }],
              },
            },
          },
        }),
      ),
    });
    expect(() => unpackProjectArchive(emptyToolsZip)).toThrow(ImportSafetyError);

    const futureDoc = { ...createDocument({ name: 'Future.3da' }), schemaVersion: 99 };
    const packedFuture = packProjectArchive({ document: futureDoc, savedAt: 1 });
    expect(() => unpackProjectArchive(packedFuture)).toThrow(ImportSafetyError);
    const empty = zipSync({ 'readme.txt': strToU8('nope') });
    expect(() => unpackProjectArchive(empty)).toThrow(ImportSafetyError);
  });
});
