import { describe, expect, it } from 'vitest';
import { addMeshBodyCommand, createDocument, createDocumentStore, type BodyNode } from '@3da/core';
import {
  MeshError,
  createCubeMesh,
  createMeshBinaryStore,
  decodeMesh,
  encodeMesh,
  exportMeshAttachments,
  identityRemap,
  importMeshAttachments,
  remapElementRefs,
  type MeshElementKind,
  type MeshElementRef,
} from './index';

describe('mesh binary codec', () => {
  it('round-trips a mesh byte for byte', () => {
    const cube = createCubeMesh(10, 20, 30, 2);
    const back = decodeMesh(encodeMesh(cube));
    expect([...back.positionsMm]).toEqual([...cube.positionsMm]);
    expect([...back.faceOffsets]).toEqual([...cube.faceOffsets]);
    expect([...back.faceIndices]).toEqual([...cube.faceIndices]);
  });

  it('refuses truncated, mislabeled and inconsistent payloads', () => {
    const bytes = encodeMesh(createCubeMesh(1, 1, 1));
    expect(() => decodeMesh(bytes.subarray(0, 10))).toThrow(MeshError);
    expect(() => decodeMesh(bytes.subarray(0, bytes.length - 4))).toThrow(MeshError);
    const wrongMagic = Uint8Array.from(bytes);
    wrongMagic[0] = 0;
    expect(() => decodeMesh(wrongMagic)).toThrow(MeshError);
    const hostile = Uint8Array.from(bytes);
    new DataView(hostile.buffer).setUint32(8, 0xffffffff, true);
    expect(() => decodeMesh(hostile)).toThrow(MeshError);
    const badIndex = Uint8Array.from(bytes);
    new DataView(badIndex.buffer).setUint32(badIndex.length - 4, 999, true);
    expect(() => decodeMesh(badIndex)).toThrow(/invalid mesh/);
  });
});

describe('mesh store, remap and attachments', () => {
  it('stores immutable versions and collects the unreferenced ones', () => {
    const store = createMeshBinaryStore();
    const cube = createCubeMesh(1, 1, 1);
    store.put({ id: 'a', version: 1 }, cube);
    store.put({ id: 'a', version: 2 }, createCubeMesh(2, 2, 2));
    store.put({ id: 'b', version: 1 }, cube);
    expect(store.nextVersion('a')).toBe(3);
    expect(store.nextVersion('new')).toBe(1);
    expect(store.get({ id: 'a', version: 1 })).toBe(cube);
    expect(store.collectGarbage([{ id: 'a', version: 2 }])).toBe(2);
    expect(store.has({ id: 'a', version: 1 })).toBe(false);
    expect(store.size()).toBe(1);
  });

  it('carries selections across an edit and drops deleted elements', () => {
    const remap = identityRemap(3, 3, 3);
    remap.faceMap[1] = -1;
    remap.faceMap[2] = 0;
    const ref = (element: MeshElementKind, index: number): MeshElementRef => ({
      bodyId: 'm',
      element,
      index,
      meshVersion: 1,
    });
    const out = remapElementRefs([ref('face', 1), ref('face', 2), ref('vertex', 2)], remap, 2);
    expect(out).toEqual([
      { bodyId: 'm', element: 'face', index: 0, meshVersion: 2 },
      { bodyId: 'm', element: 'vertex', index: 2, meshVersion: 2 },
    ]);
  });

  it('saves and reloads mesh bodies as meshes/<id>.bin attachments', () => {
    const doc = createDocument({ name: 'Meshes' });
    const store = createDocumentStore(doc);
    const comp = store.getDocument().activeComponentId;
    const body: BodyNode = {
      id: 'b1',
      kind: 'body',
      name: 'Mesh 1',
      parentId: comp,
      visible: true,
      locked: false,
      sourceFeatureId: null,
      geometry: 'mesh',
      meshRef: { id: 'mesh-1', version: 3 },
      sourceKind: 'primitive',
    };
    store.dispatch(addMeshBodyCommand(body));
    const meshes = createMeshBinaryStore();
    meshes.put({ id: 'mesh-1', version: 3 }, createCubeMesh(5, 5, 5));
    const files = exportMeshAttachments(store.getDocument(), meshes);
    expect(Object.keys(files)).toEqual(['meshes/mesh-1.bin']);
    const reopened = createMeshBinaryStore();
    expect(importMeshAttachments(store.getDocument(), files, reopened)).toEqual([]);
    expect(reopened.has({ id: 'mesh-1', version: 3 })).toBe(true);
    expect(importMeshAttachments(store.getDocument(), {}, createMeshBinaryStore())).toEqual(['b1']);
  });
});
