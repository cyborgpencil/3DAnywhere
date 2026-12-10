import { describe, expect, it } from 'vitest';
import { createDocument } from './factory';
import { createDocumentStore } from '../store/documentStore';
import { addMeshBodyCommand, setMeshRefCommand } from '../commands/meshCommands';
import { validateDocumentNodes } from './imageValidation';
import {
  assertMeshBodyCount,
  assertValidBodyGeometry,
  getMeshBodies,
  isMeshBody,
  meshAttachmentPath,
} from './meshHelpers';
import type { BodyNode } from './types';

function meshBody(id: string, parentId: string, over: Partial<BodyNode> = {}): BodyNode {
  return {
    id,
    kind: 'body',
    name: 'Mesh 1',
    parentId,
    visible: true,
    locked: false,
    sourceFeatureId: null,
    geometry: 'mesh',
    meshRef: { id: `mesh-${id}`, version: 1 },
    sourceKind: 'primitive',
    ...over,
  };
}

describe('mesh body helpers', () => {
  it('treats a body without geometry as a B-rep solid and finds mesh bodies', () => {
    const store = createDocumentStore(createDocument({ name: 'Meshes' }));
    const comp = store.getDocument().activeComponentId;
    store.dispatch(addMeshBodyCommand(meshBody('m1', comp)));
    const doc = store.getDocument();
    expect(isMeshBody(doc.nodes['m1'])).toBe(true);
    expect(getMeshBodies(doc).map((n) => n.id)).toEqual(['m1']);
    expect(isMeshBody(undefined)).toBe(false);
    validateDocumentNodes(doc);
  });

  it('swaps the mesh reference in one undoable command', () => {
    const store = createDocumentStore(createDocument({ name: 'Meshes' }));
    const comp = store.getDocument().activeComponentId;
    store.dispatch(addMeshBodyCommand(meshBody('m1', comp)));
    store.dispatch(setMeshRefCommand('m1', { id: 'mesh-m1', version: 2 }));
    expect(getMeshBodies(store.getDocument())[0]?.meshRef).toEqual({ id: 'mesh-m1', version: 2 });
    store.undo();
    expect(getMeshBodies(store.getDocument())[0]?.meshRef).toEqual({ id: 'mesh-m1', version: 1 });
  });

  it('rejects hostile or inconsistent mesh fields', () => {
    expect(() => {
      assertValidBodyGeometry(meshBody('a', 'p', { meshRef: undefined }));
    }).toThrow();
    expect(() => {
      assertValidBodyGeometry(meshBody('a', 'p', { meshRef: { id: '../x', version: 1 } }));
    }).toThrow();
    expect(() => {
      assertValidBodyGeometry(meshBody('a', 'p', { meshRef: { id: '__proto__', version: 1 } }));
    }).toThrow();
    expect(() => {
      assertValidBodyGeometry(meshBody('a', 'p', { meshRef: { id: 'ok', version: -1 } }));
    }).toThrow();
    expect(() => {
      assertValidBodyGeometry(meshBody('a', 'p', { sourceKind: 'bogus' as never }));
    }).toThrow();
    expect(() => {
      assertValidBodyGeometry(meshBody('a', 'p', { geometry: 'brep' }));
    }).toThrow();
    expect(() => {
      assertValidBodyGeometry(meshBody('a', 'p', { geometry: undefined, meshRef: undefined }));
    }).not.toThrow();
    expect(() => {
      assertMeshBodyCount(65);
    }).toThrow();
    expect(meshAttachmentPath('abc')).toBe('meshes/abc.bin');
  });
});
