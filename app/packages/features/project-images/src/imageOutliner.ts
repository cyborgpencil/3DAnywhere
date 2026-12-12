import {
  DEFAULT_IMAGE_OPACITY,
  IMAGES_FOLDER_NAME,
  findImagesFolder,
  type ImageMime,
  type ImageNode,
  type ImagePlacement,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { OutlinerMenuAction, OutlinerRow } from '@3da/ui';

export const SYNTHETIC_IMAGES_FOLDER_ID = '__images_folder__' as NodeId;

export type OutlinerImageVisualState = {
  readonly status: 'loading' | 'ready' | 'missing' | 'invalid';
  readonly thumbnailUrl?: string | undefined;
};

export type ImageOutlinerCallbacks = {
  readonly onAddImage: () => void;
  readonly onStartRename: (id: NodeId, name: string) => void;
  readonly onRequestRemove: (id: NodeId) => void;
  readonly onPlaceImage?: ((id: NodeId, focusOpacity?: boolean) => void) | undefined;
  readonly onScaleImage?: ((id: NodeId) => void) | undefined;
  readonly onGoToImage?: ((id: NodeId) => void) | undefined;
};

/** True when a document image is visible (along with every ancestor) and unlocked for picking. */
export function isImagePickable(doc: ProjectDocument, imageId: NodeId): boolean {
  const node = doc.nodes[imageId];
  if (node?.kind !== 'image' || !node.visible || node.locked) {
    return false;
  }
  const seen = new Set<NodeId>();
  let parentId = node.parentId;
  while (parentId !== null && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = doc.nodes[parentId];
    if (!parent || !parent.visible || (parent.kind === 'folder' && parent.locked)) {
      return false;
    }
    parentId = parent.parentId;
  }
  return true;
}

export type CreateImageNodeInput = {
  readonly id: NodeId;
  readonly folderId: NodeId;
  readonly name: string;
  readonly fileName: string;
  readonly mime: ImageMime;
  readonly byteLength: number;
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  readonly placement?: ImagePlacement | undefined;
  readonly opacity?: number | undefined;
};

/** Builds a schema-3 ImageNode using default XY placement and 60% opacity when omitted. */
export function createImageNode(input: CreateImageNodeInput): ImageNode {
  return {
    id: input.id,
    kind: 'image',
    name: input.name,
    parentId: input.folderId,
    visible: true,
    locked: false,
    fileName: input.fileName,
    mime: input.mime,
    byteLength: input.byteLength,
    pixelWidth: input.pixelWidth,
    pixelHeight: input.pixelHeight,
    mmPerPixel: null,
    placement: input.placement ?? {
      planeSource: { kind: 'base', plane: 'XY' },
      originMm: { x: 0, y: 0, z: 0 },
      rotationDeg: 0,
      offsetMm: 0,
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    },
    opacity: input.opacity ?? DEFAULT_IMAGE_OPACITY,
  };
}

function imageMenuActions(
  row: OutlinerRow,
  callbacks: ImageOutlinerCallbacks,
): readonly OutlinerMenuAction[] {
  const lockedTip = row.locked ? 'Unlock image first' : undefined;
  return [
    ...(callbacks.onPlaceImage
      ? [
          {
            key: 'place',
            label: 'Place…',
            testId: `outliner-place-${row.id}`,
            disabled: row.locked,
            tooltip: lockedTip,
            run: () => {
              callbacks.onPlaceImage?.(row.id, false);
            },
          },
          {
            key: 'opacity',
            label: 'Opacity',
            testId: `outliner-opacity-${row.id}`,
            disabled: row.locked,
            tooltip: lockedTip,
            run: () => {
              callbacks.onPlaceImage?.(row.id, true);
            },
          },
        ]
      : []),
    ...(callbacks.onScaleImage
      ? [
          {
            key: 'scale',
            label: 'Scale…',
            testId: `outliner-scale-${row.id}`,
            disabled: row.locked,
            tooltip: lockedTip,
            run: () => {
              callbacks.onScaleImage?.(row.id);
            },
          },
        ]
      : []),
    ...(callbacks.onGoToImage
      ? [
          {
            key: 'goto',
            label: 'Go to image',
            testId: `outliner-goto-${row.id}`,
            run: () => {
              callbacks.onGoToImage?.(row.id);
            },
          },
        ]
      : []),
    {
      key: 'rename',
      label: 'Rename',
      testId: `outliner-rename-${row.id}`,
      disabled: row.locked,
      tooltip: lockedTip,
      run: () => {
        callbacks.onStartRename(row.id, row.name);
      },
    },
    {
      key: 'remove',
      label: 'Remove',
      testId: `outliner-remove-${row.id}`,
      danger: true,
      disabled: row.locked,
      tooltip: lockedTip,
      run: () => {
        callbacks.onRequestRemove(row.id);
      },
    },
  ];
}

/**
 * Enriches base Outliner rows with the built-in `Images` folder (`+ Add image`),
 * image thumbnails, amber `Image missing` badges, and image row menu actions (`pi-01`).
 */
export function buildProjectImageOutlinerRows(
  doc: ProjectDocument,
  baseRows: readonly OutlinerRow[],
  search: string,
  stateById: Readonly<Record<string, OutlinerImageVisualState>>,
  callbacks: ImageOutlinerCallbacks,
  filter?: 'all' | 'bodies' | 'sketches' | 'construct' | 'hidden',
): readonly OutlinerRow[] {
  const folder = findImagesFolder(doc);
  const query = search.trim().toLowerCase();
  const addButton = {
    label: '+ Add image',
    testId: 'outliner-add-image',
    onClick: callbacks.onAddImage,
  };
  const enriched = baseRows.map((row): OutlinerRow => {
    if (folder && row.id === folder.id) {
      return { ...row, role: 'images', extraButton: addButton };
    }
    if (row.kind !== 'image') {
      return row;
    }
    const visual = stateById[row.id];
    const missing =
      visual !== undefined && (visual.status === 'missing' || visual.status === 'invalid');
    const docNode = doc.nodes[row.id];
    const fixedPlacement = docNode?.kind === 'image' && docNode.placement.fixedPlacement === true;
    const statusTag = missing
      ? { text: 'Image missing', tone: 'warn' as const }
      : fixedPlacement
        ? { text: 'Fixed placement', tone: 'warn' as const }
        : undefined;
    return {
      ...row,
      thumbnailUrl: visual?.thumbnailUrl,
      ...(statusTag ? { statusTag } : {}),
      menuActions: imageMenuActions(row, callbacks),
    };
  });
  if (
    !folder &&
    (filter === undefined || filter === 'all') &&
    (query.length === 0 || IMAGES_FOLDER_NAME.toLowerCase().includes(query))
  ) {
    enriched.push({
      id: SYNTHETIC_IMAGES_FOLDER_ID,
      name: IMAGES_FOLDER_NAME,
      kind: 'folder',
      role: 'images',
      depth: 1,
      visible: true,
      locked: false,
      parentId: doc.rootAssemblyId,
      canDuplicate: false,
      canDelete: false,
      canReparent: false,
      constraints: [],
      modeTag: null,
      extraButton: addButton,
    });
  }
  return enriched;
}
