type ImageUiHandlers = {
  readonly openPicker: () => void;
  readonly importFile: (file: File) => void;
};

let activeHandlers: ImageUiHandlers | null = null;

/** Registers active UI callbacks for image file picking and canvas file drops. */
export function registerImageUiHandlers(handlers: ImageUiHandlers | null): () => void {
  activeHandlers = handlers;
  return () => {
    if (activeHandlers === handlers) {
      activeHandlers = null;
    }
  };
}

/** Opens the hidden image file picker (used by Files menu, Outliner, and Command Search). */
export function triggerImageImportPicker(): boolean {
  if (!activeHandlers) return false;
  activeHandlers.openPicker();
  return true;
}

/** Routes a dropped image File on the canvas into the image import pipeline. */
export function triggerImageFileDrop(file: File): void {
  activeHandlers?.importFile(file);
}
