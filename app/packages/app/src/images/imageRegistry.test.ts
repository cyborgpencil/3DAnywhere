import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_MM_PER_PIXEL,
  addImageCommand,
  createDefaultCamera,
  createDocument,
  createDocumentStore,
  removeImageCommand,
  type ImageNode,
} from '@3da/core';
import { createMemoryFileBackend, createMemoryProjectStorage, imageAttachmentPath } from '@3da/io';
import {
  clearImageRegistry,
  getImageEntriesSnapshot,
  getLiveImageAttachments,
  markImageMissing,
  registerReadyImage,
} from './imageRegistry';
import { buildSketchImageRenderables, buildWorldImageQuads } from './imageProjection';
import { importImageBytes, reloadProjectImages } from './imageTransfer';

function tinyPng(width = 96, height = 48): Uint8Array {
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

describe('imageRegistry, import, reload, undo retention, and 2D/3D projection', () => {
  afterEach(() => {
    clearImageRegistry();
  });

  it('retains removed image bytes in memory for Undo while exporting only live images', () => {
    const store = createDocumentStore(createDocument({ name: 'UndoRetention' }));
    const node: ImageNode = {
      id: 'img-1',
      kind: 'image',
      name: 'ref.png',
      parentId: 'img-folder',
      visible: true,
      locked: false,
      fileName: 'ref.png',
      mime: 'image/png',
      byteLength: 50,
      pixelWidth: 96,
      pixelHeight: 96,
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
    const bytes = tinyPng(96, 96);
    store.dispatch(addImageCommand(node, 'img-folder'));
    registerReadyImage('img-1', 'image/png', bytes, {
      bitmap: null,
      objectUrl: 'blob:img-1',
    });

    expect(Object.keys(getLiveImageAttachments(store.getDocument()))).toEqual(['images/img-1.png']);

    // Removing the node removes it from exports, yet keeps registry bytes until project close.
    store.dispatch(removeImageCommand('img-1'));
    expect(getLiveImageAttachments(store.getDocument())).toEqual({});
    expect(getImageEntriesSnapshot()['img-1']?.sourceBytes).toEqual(bytes);

    store.undo();
    expect(Object.keys(getLiveImageAttachments(store.getDocument()))).toEqual(['images/img-1.png']);

    clearImageRegistry();
    expect(getImageEntriesSnapshot()).toEqual({});
  });

  it('rejects bad files with toast without changing document and reloads missing bytes as missing', async () => {
    const storage = createMemoryProjectStorage({ files: createMemoryFileBackend() });
    const doc = createDocument({ name: 'ReloadImages' });
    await storage.saveProject(doc);
    const store = createDocumentStore(doc);
    const toasts: Array<{ text: string; tone?: string | undefined }> = [];
    let seq = 1;
    const runtimeLike = {
      store,
      storage,
      nextId: () => `id-${String(seq++)}`,
    };

    const bad = await importImageBytes(
      runtimeLike,
      'fake.png',
      new TextEncoder().encode('<svg/>'),
      (text, tone) => toasts.push({ text, tone }),
    );
    expect(bad).toBeNull();
    expect(toasts[0]?.tone).toBe('warn');
    expect(toasts[0]?.text).toMatch(/Import rejected/i);
    expect(store.getDocument().nodes).toEqual(doc.nodes);

    const png = tinyPng(96, 48);
    const addedId = await importImageBytes(
      runtimeLike,
      'bracket.png',
      png,
      (text, tone) => toasts.push({ text, tone }),
      { decode: () => Promise.resolve({ bitmap: null, objectUrl: 'blob:bracket' }) },
    );
    expect(addedId).toBeTruthy();
    if (!addedId) throw new Error('expected image id');
    const imgPath = imageAttachmentPath(addedId, 'image/png');
    expect(await storage.readAttachment(doc.id, imgPath)).toEqual(png);

    // Reload when attachment is missing -> marks missing without failing model open.
    clearImageRegistry();
    const files2 = createMemoryFileBackend();
    const emptyStorage = createMemoryProjectStorage({ files: files2 });
    await reloadProjectImages(emptyStorage, store.getDocument());
    expect(getImageEntriesSnapshot()[addedId]?.status).toBe('missing');

    // Explicit markImageMissing + 96 dpi projection check.
    markImageMissing(addedId, 'image/png', 'missing');
    expect(getImageEntriesSnapshot()[addedId]?.status).toBe('missing');

    registerReadyImage(addedId, 'image/png', png, {
      bitmap: { width: 96, height: 48 } as unknown as ImageBitmap,
      objectUrl: 'blob:ready',
    });
    const quads = buildWorldImageQuads(store.getDocument(), getImageEntriesSnapshot(), null, {
      selectedIds: new Set([addedId]),
      activeId: addedId,
    });
    expect(quads).toHaveLength(1);
    expect(quads[0]?.widthMm).toBeCloseTo(96 * DEFAULT_MM_PER_PIXEL, 4);
    expect(quads[0]?.heightMm).toBeCloseTo(48 * DEFAULT_MM_PER_PIXEL, 4);
    expect(quads[0]?.selected).toBe(true);
    expect(quads[0]?.active).toBe(true);

    // Hidden image requested in ghostIds emits a ghost quad without unhiding
    const rawDoc = store.getDocument();
    const imgNode = rawDoc.nodes[addedId];
    if (!imgNode) throw new Error('Expected added image node');
    const ghostDoc = {
      ...rawDoc,
      nodes: {
        ...rawDoc.nodes,
        [addedId]: {
          ...imgNode,
          visible: false,
        },
      },
    };
    const ghostQuads = buildWorldImageQuads(ghostDoc, getImageEntriesSnapshot(), null, {
      ghostIds: new Set([addedId]),
    });
    expect(ghostQuads).toHaveLength(1);
    expect(ghostQuads[0]?.ghost).toBe(true);
    expect(ghostQuads[0]?.selected).toBeUndefined();

    const sketchImages = buildSketchImageRenderables(
      store.getDocument(),
      {
        origin: { x: 0, y: 0, z: 0 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        yAxis: { x: 0, y: 1, z: 0 },
      },
      createDefaultCamera(),
      { width: 1280, height: 720 },
      getImageEntriesSnapshot(),
      null,
      new Set([addedId]),
    );
    expect(sketchImages).toHaveLength(1);
    expect(sketchImages[0]?.opacity).toBe(0.6);
    expect(sketchImages[0]?.selected).toBe(true);
  });
});
