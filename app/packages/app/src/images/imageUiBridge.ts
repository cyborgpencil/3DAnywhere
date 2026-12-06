import type { NodeId } from '@3da/core';

type ImageUiHandlers = {
  readonly openPicker: () => void;
  readonly importFile: (file: File) => void;
};

type ImageSessionHandlers = {
  readonly openPlace: (id: NodeId, focusOpacity?: boolean) => void;
  readonly openScale: (id: NodeId) => void;
  readonly goToImage: (id: NodeId) => void;
  readonly runPlaceCommand: () => boolean;
};

let activeHandlers: ImageUiHandlers | null = null;
let activeSessionHandlers: ImageSessionHandlers | null = null;
let openPlaceAfterImport = false;

/** Registers active UI callbacks for image file picking and canvas file drops. */
export function registerImageUiHandlers(handlers: ImageUiHandlers | null): () => void {
  activeHandlers = handlers;
  return () => {
    if (activeHandlers === handlers) {
      activeHandlers = null;
    }
  };
}

/** Registers active session handlers for Place, Scale, and Go to image actions. */
export function registerImageSessionHandlers(handlers: ImageSessionHandlers | null): () => void {
  activeSessionHandlers = handlers;
  return () => {
    if (activeSessionHandlers === handlers) {
      activeSessionHandlers = null;
    }
  };
}

/** Opens the hidden image file picker (used by Files menu, Outliner, and empty Place image). */
export function triggerImageImportPicker(openPlaceOnImport = false): boolean {
  if (!activeHandlers) return false;
  openPlaceAfterImport = openPlaceOnImport;
  activeHandlers.openPicker();
  return true;
}

/** Consumes the one-shot post-import Place-open request after an empty `Place image` command. */
export function consumeOpenPlaceAfterImport(): boolean {
  const next = openPlaceAfterImport;
  openPlaceAfterImport = false;
  return next;
}

/** Routes a dropped image File on the canvas into the image import pipeline. */
export function triggerImageFileDrop(file: File): void {
  openPlaceAfterImport = false;
  activeHandlers?.importFile(file);
}

export function triggerOpenPlaceImage(id: NodeId, focusOpacity = false): void {
  activeSessionHandlers?.openPlace(id, focusOpacity);
}

export function triggerOpenScaleImage(id: NodeId): void {
  activeSessionHandlers?.openScale(id);
}

export function triggerGoToImage(id: NodeId): void {
  activeSessionHandlers?.goToImage(id);
}

/** Runs `image.place`: opens Place for the selected/first unlocked image, or prompts file import. */
export function triggerPlaceImageCommand(): boolean {
  if (activeSessionHandlers?.runPlaceCommand()) {
    return true;
  }
  return triggerImageImportPicker(true);
}
