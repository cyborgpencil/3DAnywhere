// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import {
  addImageCommand,
  createDocument,
  createDocumentStore,
  ensureImagesFolderCommand,
  type ImageNode,
} from '@3da/core';
import type { OutlinerRow } from '@3da/ui';
import { buildOutlinerRows } from '../../3d-view/src/outliner';
import {
  PROJECT_IMAGES_MANIFEST,
  RemoveImageDialog,
  SYNTHETIC_IMAGES_FOLDER_ID,
  buildProjectImageOutlinerRows,
  isImagePickable,
} from './index';

function sampleImage(id: string, overrides: Partial<ImageNode> = {}): ImageNode {
  return {
    id,
    kind: 'image',
    name: 'bracket-ref.png',
    parentId: 'folder-img',
    visible: true,
    locked: false,
    fileName: 'bracket-ref.png',
    mime: 'image/png',
    byteLength: 512,
    pixelWidth: 800,
    pixelHeight: 600,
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
    ...overrides,
  };
}

describe('project-images feature', () => {
  it('exposes the Place image command manifest', () => {
    expect(PROJECT_IMAGES_MANIFEST.actionId).toBe('image.place');
    expect(PROJECT_IMAGES_MANIFEST.label).toBe('Place image');
  });

  it('adds built-in Images folder with + Add image, thumbnails, missing badge, and lock rules', () => {
    const emptyDoc = createDocument({ name: 'Empty' });
    const emptyBase = buildOutlinerRows(emptyDoc, '') as unknown as OutlinerRow[];
    const emptyRows = buildProjectImageOutlinerRows(
      emptyDoc,
      emptyBase,
      '',
      {},
      {
        onAddImage: vi.fn(),
        onStartRename: vi.fn(),
        onRequestRemove: vi.fn(),
      },
    );
    const syntheticFolder = emptyRows.find((r) => r.id === SYNTHETIC_IMAGES_FOLDER_ID);
    expect(syntheticFolder?.name).toBe('Images');
    expect(syntheticFolder?.extraButton?.label).toBe('+ Add image');

    const store = createDocumentStore(createDocument({ name: 'WithImages' }));
    store.dispatch(addImageCommand(sampleImage('img-1'), 'folder-img'));
    store.dispatch(
      addImageCommand(sampleImage('img-2', { name: 'missing.png', locked: true }), 'folder-img'),
    );
    const doc = store.getDocument();
    expect(isImagePickable(doc, 'img-1')).toBe(true);
    expect(isImagePickable(doc, 'img-2')).toBe(false);

    store.dispatch(ensureImagesFolderCommand('folder-img', { visible: false }));
    expect(isImagePickable(store.getDocument(), 'img-1')).toBe(false);
    store.undo();

    const baseRows = buildOutlinerRows(store.getDocument(), '') as unknown as OutlinerRow[];
    const onRequestRemove = vi.fn();
    const rows = buildProjectImageOutlinerRows(
      store.getDocument(),
      baseRows,
      '',
      {
        'img-1': { status: 'ready', thumbnailUrl: 'blob:thumb-1' },
        'img-2': { status: 'missing', thumbnailUrl: undefined },
      },
      {
        onAddImage: vi.fn(),
        onStartRename: vi.fn(),
        onRequestRemove,
      },
    );
    const r1 = rows.find((r) => r.id === 'img-1');
    const r2 = rows.find((r) => r.id === 'img-2');
    expect(r1?.thumbnailUrl).toBe('blob:thumb-1');
    expect(r1?.statusTag).toBeUndefined();
    expect(r1?.menuActions?.map((a) => a.label)).toEqual(['Rename', 'Remove']);
    expect(r2?.statusTag).toEqual({ text: 'Image missing', tone: 'warn' });
    expect(r2?.menuActions?.find((a) => a.key === 'remove')?.disabled).toBe(true);
    r1?.menuActions?.find((a) => a.key === 'remove')?.run();
    expect(onRequestRemove).toHaveBeenCalledWith('img-1');
  });

  it('renders RemoveImageDialog with exact pi-05 copy and confirms removal', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    try {
      flushSync(() => {
        root.render(
          <RemoveImageDialog
            visible
            imageName="bracket-ref.png"
            onConfirm={onConfirm}
            onCancel={onCancel}
          />,
        );
      });
      expect(host.textContent).toContain('Remove image?');
      expect(host.textContent).toContain(
        'Removes bracket-ref.png and its placement. Undo brings it back until you close the project.',
      );
      const btn = Array.from(host.getElementsByTagName('button')).find(
        (el) => el.dataset.testid === 'image-remove-confirm',
      );
      expect(btn).toBeDefined();
      btn?.click();
      expect(onConfirm).toHaveBeenCalledTimes(1);
    } finally {
      flushSync(() => {
        root.unmount();
      });
      host.remove();
    }
  });
});
