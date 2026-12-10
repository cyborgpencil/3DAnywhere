import { describe, expect, it } from 'vitest';
import {
  addMeshBodyCommand,
  createDocument,
  createDocumentStore,
  meshAttachmentPath,
  type BodyNode,
} from '@3da/core';
import { packProjectArchive, unpackProjectArchive } from './archive';

describe('project archive mesh body round-trip', () => {
  it('round-trips a mesh body and its meshes/<id>.bin attachment in .3da archives', () => {
    const store = createDocumentStore(createDocument({ name: 'MeshRoundTrip.3da' }));
    const compId = store.getDocument().activeComponentId;
    const body: BodyNode = {
      id: 'mesh-body-1',
      kind: 'body',
      name: 'Mesh 1',
      parentId: compId,
      visible: true,
      locked: false,
      sourceFeatureId: null,
      geometry: 'mesh',
      meshRef: { id: 'mesh-1', version: 2 },
      sourceKind: 'converted',
    };
    store.dispatch(addMeshBodyCommand(body));
    const bin = new Uint8Array([9, 8, 7, 6, 5, 4, 3, 2, 1]);
    const path = meshAttachmentPath('mesh-1');
    const packed = packProjectArchive({
      document: store.getDocument(),
      savedAt: 1,
      attachments: { [path]: bin },
    });
    const reopened = unpackProjectArchive(packed);
    expect(reopened.document.nodes['mesh-body-1']).toEqual(body);
    expect(reopened.attachments[path]).toEqual(bin);
  });

  it('rejects a project whose mesh body points at a hostile mesh id', () => {
    const store = createDocumentStore(createDocument({ name: 'Hostile.3da' }));
    const compId = store.getDocument().activeComponentId;
    store.dispatch(
      addMeshBodyCommand({
        id: 'evil',
        kind: 'body',
        name: 'Evil',
        parentId: compId,
        visible: true,
        locked: false,
        sourceFeatureId: null,
        geometry: 'mesh',
        meshRef: { id: '../../x', version: 1 },
      }),
    );
    const packed = packProjectArchive({ document: store.getDocument(), savedAt: 1 });
    expect(() => unpackProjectArchive(packed)).toThrow();
  });
});
