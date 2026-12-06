import {
  getImageNodes,
  type ImageMime,
  type ImageNode,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import { imageAttachmentPath, imageExtensionForMime } from '@3da/io';
import type { DecodedImageResult } from './imageDecoder';

export type ImageRuntimeStatus = 'loading' | 'ready' | 'missing' | 'invalid';

export type ImageRuntimeRecord = {
  readonly id: NodeId;
  readonly mime: ImageMime;
  readonly ext: 'png' | 'jpg' | 'webp';
  readonly sourceBytes: Uint8Array | null;
  readonly status: ImageRuntimeStatus;
  readonly objectUrl?: string | undefined;
  readonly thumbnailUrl?: string | undefined;
  readonly bitmap: ImageBitmap | null;
  readonly version: number;
};

let snapshot: Readonly<Record<string, ImageRuntimeRecord>> = {};
let versionCounter = 1;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of [...listeners]) {
    listener();
  }
}

function disposeRecordResources(record: ImageRuntimeRecord | undefined): void {
  if (!record) return;
  if (record.bitmap && typeof record.bitmap.close === 'function') {
    record.bitmap.close();
  }
  if (record.objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(record.objectUrl);
  }
}

/** Subscribes to project-image runtime registry changes. */
export function subscribeImages(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Returns the immutable snapshot map of image runtime records keyed by NodeId. */
export function getImageEntriesSnapshot(): Readonly<Record<string, ImageRuntimeRecord>> {
  return snapshot;
}

/** Looks up one image runtime record by NodeId. */
export function getImageEntry(id: NodeId): ImageRuntimeRecord | undefined {
  return snapshot[id];
}

/** Stores decoded bytes + texture/URL for an imported or reloaded image node. */
export function registerReadyImage(
  id: NodeId,
  mime: ImageMime,
  sourceBytes: Uint8Array,
  decoded: DecodedImageResult,
): void {
  const prev = snapshot[id];
  disposeRecordResources(prev);
  const version = versionCounter;
  versionCounter += 1;
  snapshot = {
    ...snapshot,
    [id]: {
      id,
      mime,
      ext: imageExtensionForMime(mime),
      sourceBytes,
      status: 'ready',
      objectUrl: decoded.objectUrl,
      thumbnailUrl: decoded.objectUrl,
      bitmap: decoded.bitmap,
      version,
    },
  };
  notify();
}

/** Marks an image node as missing or undecodable so Outliner displays the amber badge. */
export function markImageMissing(id: NodeId, mime: ImageMime, status: 'missing' | 'invalid'): void {
  const prev = snapshot[id];
  disposeRecordResources(prev);
  const version = versionCounter;
  versionCounter += 1;
  snapshot = {
    ...snapshot,
    [id]: {
      id,
      mime,
      ext: imageExtensionForMime(mime),
      sourceBytes: null,
      status,
      bitmap: null,
      version,
    },
  };
  notify();
}

let previewOverride: ImageNode | null = null;
const previewListeners = new Set<() => void>();

/** Subscribes to transient Place/Scale preview image overrides. */
export function subscribeImagePreview(listener: () => void): () => void {
  previewListeners.add(listener);
  return () => {
    previewListeners.delete(listener);
  };
}

/** Returns the current transient Place/Scale preview ImageNode override, if any. */
export function getPreviewImageOverride(): ImageNode | null {
  return previewOverride;
}

/** Sets or clears the live Place/Scale preview ImageNode without mutating DocumentStore. */
export function setPreviewImageOverride(node: ImageNode | null): void {
  previewOverride = node;
  for (const listener of [...previewListeners]) {
    listener();
  }
}

/** Disposes all loaded ImageBitmaps and blob URLs when closing or replacing the project. */
export function clearImageRegistry(): void {
  for (const entry of Object.values(snapshot)) {
    disposeRecordResources(entry);
  }
  snapshot = {};
  previewOverride = null;
  notify();
  for (const listener of [...previewListeners]) {
    listener();
  }
}

/** Collects `images/<id>.<ext>` attachment bytes ONLY for live ImageNodes in `doc`. */
export function getLiveImageAttachments(
  doc: ProjectDocument,
): Readonly<Record<string, Uint8Array>> {
  const out: Record<string, Uint8Array> = {};
  for (const node of getImageNodes(doc)) {
    const entry = snapshot[node.id];
    if (entry?.sourceBytes) {
      out[imageAttachmentPath(node.id, node.mime)] = entry.sourceBytes;
    }
  }
  return out;
}
