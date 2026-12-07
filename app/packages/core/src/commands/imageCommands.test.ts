import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  addImageCommand,
  createDocument,
  createDocumentStore,
  ensureImagesFolderCommand,
  findImagesFolder,
  getImageNodes,
  removeImageCommand,
  updateImageCommand,
  validateDocumentNodes,
  type ImageNode,
  type NodeId,
} from '../index';

function makeImageNode(
  id: NodeId,
  parentId: NodeId,
  overrides: Partial<ImageNode> = {},
): ImageNode {
  return {
    id,
    kind: 'image',
    name: 'bracket-ref.png',
    parentId,
    visible: true,
    locked: false,
    fileName: 'bracket-ref.png',
    mime: 'image/png',
    byteLength: 1024,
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

describe('image nodes and commands', () => {
  it('bumps document schema version to 3 and manages image add / update / remove with undo & redo', () => {
    expect(CURRENT_SCHEMA_VERSION).toBeGreaterThanOrEqual(3);
    const store = createDocumentStore(createDocument({ name: 'ImagesTest' }));
    const rootId = store.getDocument().rootAssemblyId;

    expect(findImagesFolder(store.getDocument())).toBeUndefined();

    const img = makeImageNode('img-1', 'pending-folder');
    store.dispatch(addImageCommand(img, 'folder-images'));

    let doc = store.getDocument();
    const folder = findImagesFolder(doc);
    expect(folder).toBeDefined();
    expect(folder?.kind).toBe('folder');
    expect(folder?.role).toBe('images');
    expect(folder?.parentId).toBe(rootId);
    expect(folder?.childIds).toEqual(['img-1']);
    expect(getImageNodes(doc)).toHaveLength(1);
    expect(doc.nodes['img-1']?.parentId).toBe(folder?.id);

    store.dispatch(
      updateImageCommand('img-1', {
        name: 'front-blueprint.png',
        opacity: 0.45,
        locked: true,
        visible: false,
        mmPerPixel: 0.25,
      }),
    );
    doc = store.getDocument();
    const updated = doc.nodes['img-1'] as ImageNode;
    expect(updated.name).toBe('front-blueprint.png');
    expect(updated.opacity).toBe(0.45);
    expect(updated.locked).toBe(true);
    expect(updated.visible).toBe(false);
    expect(updated.mmPerPixel).toBe(0.25);

    store.dispatch(removeImageCommand('img-1'));
    expect(getImageNodes(store.getDocument())).toHaveLength(0);
    expect(findImagesFolder(store.getDocument())?.childIds).toEqual([]);

    store.undo();
    expect(getImageNodes(store.getDocument())).toHaveLength(1);
    expect(findImagesFolder(store.getDocument())?.childIds).toEqual(['img-1']);

    store.redo();
    expect(getImageNodes(store.getDocument())).toHaveLength(0);

    // Undo back past update and add cleanly removes the node (and folder creation step).
    store.undo();
    store.undo();
    store.undo();
    expect(getImageNodes(store.getDocument())).toHaveLength(0);
    expect(findImagesFolder(store.getDocument())).toBeUndefined();
  });

  it('materializes the Images folder explicitly when toggled and reuses it for subsequent images', () => {
    const store = createDocumentStore(createDocument({ name: 'FolderTest' }));
    store.dispatch(ensureImagesFolderCommand('folder-images', { visible: false }));
    const folder = findImagesFolder(store.getDocument());
    expect(folder?.id).toBe('folder-images');
    expect(folder?.visible).toBe(false);

    store.dispatch(addImageCommand(makeImageNode('img-a', 'ignored'), 'folder-other'));
    const nextFolder = findImagesFolder(store.getDocument());
    expect(nextFolder?.id).toBe('folder-images');
    expect(nextFolder?.childIds).toEqual(['img-a']);
  });

  it('rejects hostile or corrupt ImageNode fields in validateDocumentNodes', () => {
    const base = createDocument({ name: 'Hostile' });
    const folderId = 'folder-images';
    const withFolder = {
      ...base,
      nodes: {
        ...base.nodes,
        [folderId]: {
          id: folderId,
          kind: 'folder' as const,
          role: 'images' as const,
          name: 'Images',
          parentId: base.rootAssemblyId,
          visible: true,
          locked: false,
          childIds: ['bad-img'],
        },
      },
    };

    const badOpacity = {
      ...withFolder,
      nodes: {
        ...withFolder.nodes,
        'bad-img': makeImageNode('bad-img', folderId, { opacity: 2.5 }),
      },
    };
    expect(() => {
      validateDocumentNodes(badOpacity);
    }).toThrow(/opacity/i);

    const badMime = {
      ...withFolder,
      nodes: {
        ...withFolder.nodes,
        'bad-img': makeImageNode('bad-img', folderId, {
          mime: 'image/svg+xml' as ImageNode['mime'],
        }),
      },
    };
    expect(() => {
      validateDocumentNodes(badMime);
    }).toThrow(/mime/i);

    const badDims = {
      ...withFolder,
      nodes: {
        ...withFolder.nodes,
        'bad-img': makeImageNode('bad-img', folderId, { pixelWidth: Number.NaN }),
      },
    };
    expect(() => {
      validateDocumentNodes(badDims);
    }).toThrow(/dimensions/i);

    const badScale = {
      ...withFolder,
      nodes: {
        ...withFolder.nodes,
        'bad-img': makeImageNode('bad-img', folderId, { mmPerPixel: -1 }),
      },
    };
    expect(() => {
      validateDocumentNodes(badScale);
    }).toThrow(/mmPerPixel/i);
  });
});
