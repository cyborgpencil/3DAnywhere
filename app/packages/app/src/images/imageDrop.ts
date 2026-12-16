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
