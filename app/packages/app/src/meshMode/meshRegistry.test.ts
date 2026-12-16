import { afterEach, describe, expect, it } from 'vitest';
import {
  addMeshBodyCommand,
  createDocument,
  createDocumentStore,
  meshAttachmentPath,
  type BodyNode,
} from '@3da/core';
import type { ProjectStorage } from '@3da/io';
import { createCubeMesh, encodeMesh } from '@3da/mesh';
import {
  clearMeshRegistry,
  exportLiveMeshAttachments,
  getMeshStore,
  persistMeshVersion,
  reloadProjectMeshes,
} from './meshRegistry';

type FakeStorage = Pick<ProjectStorage, 'readAttachment' | 'writeAttachment'>;

function fakeStorage(files: Map<string, Uint8Array>): ProjectStorage {
  const storage: FakeStorage = {
    readAttachment: (_id, path) => Promise.resolve(files.get(path) ?? null),
    writeAttachment: (_id, path, bytes) => {
      files.set(path, bytes);
      return Promise.resolve();
    },
  };
  return storage as ProjectStorage;
}

function docWithMesh(): ReturnType<ReturnType<typeof createDocumentStore>['getDocument']> {
  const store = createDocumentStore(createDocument({ name: 'Registry' }));
  const body: BodyNode = {
    id: 'b1',
    kind: 'body',
    name: 'Mesh 1',
    parentId: store.getDocument().activeComponentId,
    visible: true,
    locked: false,
    sourceFeatureId: null,
    geometry: 'mesh',
    meshRef: { id: 'm1', version: 1 },
    sourceKind: 'primitive',
  };
  store.dispatch(addMeshBodyCommand(body));
  return store.getDocument();
}

describe('mesh registry persistence', () => {
  afterEach(() => {
    clearMeshRegistry();
  });

  it('writes a new mesh version next to the project and exposes it for saving', async () => {
    const files = new Map<string, Uint8Array>();
    const doc = docWithMesh();
    await persistMeshVersion(
      fakeStorage(files),
      doc.id,
      { id: 'm1', version: 1 },
      createCubeMesh(1, 1, 1),
    );
    expect(files.has(meshAttachmentPath('m1'))).toBe(true);
    expect(Object.keys(await exportLiveMeshAttachments(doc))).toEqual([meshAttachmentPath('m1')]);
  });

  it('reloads payloads from storage and reports bodies whose payload is missing', async () => {
    const doc = docWithMesh();
    const files = new Map<string, Uint8Array>([
      [meshAttachmentPath('m1'), encodeMesh(createCubeMesh(2, 2, 2))],
    ]);
    expect(await reloadProjectMeshes(fakeStorage(files), doc)).toEqual([]);
    expect(getMeshStore().has({ id: 'm1', version: 1 })).toBe(true);
    expect(await reloadProjectMeshes(fakeStorage(new Map()), doc)).toEqual(['b1']);
    expect(getMeshStore().size()).toBe(0);
  });
});
