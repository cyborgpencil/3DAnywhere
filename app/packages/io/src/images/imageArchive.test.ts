import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  addImageCommand,
  createDocument,
  createDocumentStore,
  getImageNodes,
  type ImageNode,
} from '@3da/core';
import {
  createMemoryFileBackend,
  createMemoryProjectStorage,
  detectImportKind,
  imageAttachmentPath,
  ImportSafetyError,
  packProjectArchive,
  unpackProjectArchive,
} from '../index';

function tinyPng(width = 16, height = 12): Uint8Array {
  const ihdr = [
    (width >>> 24) & 0xff,
    (width >>> 16) & 0xff,
    (width >>> 8) & 0xff,
    width & 0xff,
    (height >>> 24) & 0xff,
    (height >>> 16) & 0xff,
    (height >>> 8) & 0xff,
    height & 0xff,
    8,
    6,
    0,
    0,
    0,
  ];
  const chunk = (type: string, data: number[]): number[] => [
    0,
    0,
    0,
    data.length,
    ...Array.from(type, (c) => c.charCodeAt(0)),
    ...data,
    0,
    0,
    0,
    0,
  ];
  return new Uint8Array([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...chunk('IHDR', ihdr),
    ...chunk('IDAT', [0x78, 0x9c, 0x63, 0x00, 0x01]),
    ...chunk('IEND', []),
  ]);
}

function makeNode(id: string, name: string, bytesLength: number): ImageNode {
  return {
    id,
    kind: 'image',
    name,
    parentId: 'img-folder',
    visible: true,
    locked: false,
    fileName: name,
    mime: 'image/png',
    byteLength: bytesLength,
    pixelWidth: 16,
    pixelHeight: 12,
    mmPerPixel: null,
    placement: {
      planeSource: { kind: 'base', plane: 'XY' },
      originMm: { x: 0, y: 0, z: 0 },
      rotationDeg: 0,
      offsetMm: 0,
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    },
    opacity: 0.6,
  };
}

describe('image archive and storage attachments', () => {
  it('round-trips two images under images/<id>.<ext> inside .3da and rejects corrupt image nodes', () => {
    const store = createDocumentStore(createDocument({ name: 'TwoImages' }));
    const pngA = tinyPng(16, 12);
    const pngB = tinyPng(32, 24);
    store.dispatch(addImageCommand(makeNode('img-a', 'ref-a.png', pngA.byteLength), 'img-folder'));
    store.dispatch(addImageCommand(makeNode('img-b', 'ref-b.png', pngB.byteLength), 'img-folder'));

    const doc = store.getDocument();
    const packed = packProjectArchive({
      document: doc,
      attachments: {
        [imageAttachmentPath('img-a', 'image/png')]: pngA,
        [imageAttachmentPath('img-b', 'image/png')]: pngB,
      },
      savedAt: 100,
    });
    const reopened = unpackProjectArchive(packed);
    expect(getImageNodes(reopened.document)).toHaveLength(2);
    expect(reopened.attachments['images/img-a.png']).toEqual(pngA);
    expect(reopened.attachments['images/img-b.png']).toEqual(pngB);

    const badDoc = {
      ...doc,
      nodes: {
        ...doc.nodes,
        'img-a': { ...doc.nodes['img-a'], opacity: 99 },
      },
    };
    const badZip = zipSync({
      'project.json': strToU8(
        JSON.stringify({ format: '3da', schemaVersion: 3, document: badDoc }),
      ),
    });
    expect(() => unpackProjectArchive(badZip)).toThrow(ImportSafetyError);
  });

  it('stores, lists, reads, and deletes images/<id>.<ext> attachments in projectStorage', async () => {
    const files = createMemoryFileBackend();
    const storage = createMemoryProjectStorage({ files });
    const doc = createDocument({ name: 'AttachmentStore' });
    await storage.saveProject(doc);
    const bytes = tinyPng();
    await storage.writeAttachment(doc.id, 'images/img-1.png', bytes);
    await storage.writeAttachment(doc.id, 'body-1.stl', new Uint8Array([1, 2, 3]));

    expect(await storage.listAttachments(doc.id)).toEqual(['body-1.stl', 'images/img-1.png']);
    expect(await storage.readAttachment(doc.id, 'images/img-1.png')).toEqual(bytes);
    expect(detectImportKind('photo.webp', bytes)).toBe('image');

    await storage.deleteProject(doc.id);
    expect(await storage.readAttachment(doc.id, 'images/img-1.png')).toBeNull();
  });
});
