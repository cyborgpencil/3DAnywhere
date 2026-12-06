import {
  DEFAULT_IMAGE_OPACITY,
  addImageCommand,
  getImageNodes,
  type DocumentStore,
  type ImageMime,
  type ImageNode,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import {
  ImportSafetyError,
  imageAttachmentPath,
  inspectAndStripImage,
  type ProjectStorage,
} from '@3da/io';
import type { ShowToast } from '../files/projectFileActions';
import { decodeImageOffThread, type DecodedImageResult } from './imageDecoder';
import { clearImageRegistry, markImageMissing, registerReadyImage } from './imageRegistry';

export type ImageRuntimeDeps = {
  readonly store: DocumentStore;
  readonly storage: ProjectStorage;
  readonly nextId: () => NodeId;
};

export type ImportImageOptions = {
  readonly decode?:
    ((bytes: Uint8Array, mime: ImageMime) => Promise<DecodedImageResult>) | undefined;
};

function defaultPlacement(): ImageNode['placement'] {
  return {
    planeSource: { kind: 'base', plane: 'XY' },
    originMm: { x: 0, y: 0, z: 0 },
    rotationDeg: 0,
    offsetMm: 0,
    normal: { x: 0, y: 0, z: 1 },
    xAxis: { x: 1, y: 0, z: 0 },
  };
}

/**
 * Validates raw dropped/chosen image bytes, strips EXIF/metadata, decodes off the main thread,
 * adds an `ImageNode` under the `Images` folder in one undo step, and persists the attachment.
 */
export async function importImageBytes(
  runtime: ImageRuntimeDeps,
  fileName: string,
  bytes: Uint8Array,
  showToast: ShowToast,
  options?: ImportImageOptions,
): Promise<NodeId | null> {
  const doc = runtime.store.getDocument();
  let inspected;
  try {
    inspected = inspectAndStripImage(fileName, bytes, {
      existingImageCount: getImageNodes(doc).length,
    });
  } catch (error) {
    const message =
      error instanceof ImportSafetyError || error instanceof Error
        ? error.message
        : `Could not import "${fileName}".`;
    showToast(`Import rejected · ${message}`, 'warn');
    return null;
  }

  let decoded: DecodedImageResult;
  try {
    const decode = options?.decode ?? decodeImageOffThread;
    decoded = await decode(inspected.bytes, inspected.mime);
  } catch {
    showToast(
      `Import rejected · "${fileName}" could not be decoded. Your project is unchanged.`,
      'warn',
    );
    return null;
  }

  const imageId = runtime.nextId();
  const folderId = runtime.nextId();
  const node: ImageNode = {
    id: imageId,
    kind: 'image',
    name: fileName,
    parentId: folderId,
    visible: true,
    locked: false,
    fileName,
    mime: inspected.mime,
    byteLength: inspected.bytes.byteLength,
    pixelWidth: inspected.pixelWidth,
    pixelHeight: inspected.pixelHeight,
    mmPerPixel: null,
    placement: defaultPlacement(),
    opacity: DEFAULT_IMAGE_OPACITY,
  };
  registerReadyImage(imageId, inspected.mime, inspected.bytes, decoded);
  runtime.store.dispatch(addImageCommand(node, folderId));
  void runtime.storage.writeAttachment(
    doc.id,
    imageAttachmentPath(imageId, inspected.mime),
    inspected.bytes,
  );
  showToast(`Added ${fileName}`);
  return imageId;
}

/** Reloads and decodes persisted image attachments for an opened/restored project document. */
export async function reloadProjectImages(
  storage: ProjectStorage,
  doc: ProjectDocument,
  options?: ImportImageOptions,
): Promise<void> {
  clearImageRegistry();
  const nodes = getImageNodes(doc);
  if (nodes.length === 0) return;
  const decode = options?.decode ?? decodeImageOffThread;
  for (const node of nodes) {
    try {
      const bytes = await storage.readAttachment(doc.id, imageAttachmentPath(node.id, node.mime));
      if (!bytes) {
        markImageMissing(node.id, node.mime, 'missing');
        continue;
      }
      const inspected = inspectAndStripImage(node.fileName, bytes);
      const decoded = await decode(inspected.bytes, inspected.mime);
      registerReadyImage(node.id, inspected.mime, inspected.bytes, decoded);
    } catch {
      markImageMissing(node.id, node.mime, 'invalid');
    }
  }
}

function isDroppedImageFile(file: File | DataTransferItem): boolean {
  if ('name' in file) {
    const lower = file.name.toLowerCase();
    if (
      lower.endsWith('.png') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.webp')
    ) {
      return true;
    }
  }
  return file.type === 'image/png' || file.type === 'image/jpeg' || file.type === 'image/webp';
}

function hasDroppedImageItem(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  for (const file of Array.from(dt.files)) {
    if (isDroppedImageFile(file)) return true;
  }
  for (const item of Array.from(dt.items)) {
    if (
      item.kind === 'file' &&
      (isDroppedImageFile(item) || item.type === '' || item.type === 'application/octet-stream')
    ) {
      return true;
    }
  }
  return false;
}

/** Listens for PNG/JPEG/WebP image file drops on the main canvas element. */
export function attachImageCanvasDrop(
  element: HTMLElement,
  onDropImage: (file: File) => void,
): () => void {
  const onOver = (event: DragEvent): void => {
    if (hasDroppedImageItem(event.dataTransfer)) {
      event.preventDefault();
    }
  };
  const onDrop = (event: DragEvent): void => {
    const file = event.dataTransfer?.files[0];
    if (!file || file.name.toLowerCase().endsWith('.svg') || file.type === 'image/svg+xml') {
      return;
    }
    if (
      isDroppedImageFile(file) ||
      file.type.startsWith('image/') ||
      /\.(?:png|jpe?g|webp)$/i.test(file.name)
    ) {
      event.preventDefault();
      onDropImage(file);
    }
  };
  element.addEventListener('dragover', onOver);
  element.addEventListener('drop', onDrop);
  return () => {
    element.removeEventListener('dragover', onOver);
    element.removeEventListener('drop', onDrop);
  };
}
