import { depthMapToPreviewRgba, type DepthMapBuffer } from '@3da/mesh';

export type LoadedReliefImage = {
  readonly fileName: string;
  readonly width: number;
  readonly height: number;
  readonly naturalWidth: number;
  readonly naturalHeight: number;
  readonly rgba: Uint8ClampedArray;
};

function computeScaledDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxDim: number,
): { readonly width: number; readonly height: number } {
  const nw = Math.max(1, naturalWidth);
  const nh = Math.max(1, naturalHeight);
  if (nw <= maxDim && nh <= maxDim) return { width: nw, height: nh };
  const scale = maxDim / Math.max(nw, nh);
  return {
    width: Math.max(8, Math.round(nw * scale)),
    height: Math.max(8, Math.round(nh * scale)),
  };
}

async function loadHtmlImageElement(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        resolve(img);
      };
      img.onerror = () => {
        reject(new Error('Could not decode image file. Use PNG, JPG, or WebP.'));
      };
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Decodes a local PNG/JPG/WebP file into an RGBA buffer capped at `maxDim` for responsive relief editing. */
export async function decodeImageFileToRgba(file: File, maxDim = 420): Promise<LoadedReliefImage> {
  const canvas = document.createElement('canvas');
  let bitmap: ImageBitmap | null = null;
  let img: HTMLImageElement | null = null;
  let nw = 1;
  let nh = 1;

  if (typeof createImageBitmap === 'function') {
    try {
      bitmap = await createImageBitmap(file);
      nw = bitmap.width;
      nh = bitmap.height;
    } catch {
      bitmap = null;
    }
  }
  if (!bitmap) {
    img = await loadHtmlImageElement(file);
    nw = img.naturalWidth || img.width;
    nh = img.naturalHeight || img.height;
  }

  const { width, height } = computeScaledDimensions(nw, nh, maxDim);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap?.close();
    throw new Error('2D canvas context unavailable for image decoding.');
  }
  ctx.clearRect(0, 0, width, height);
  if (bitmap) {
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
  } else if (img) {
    ctx.drawImage(img, 0, 0, width, height);
  }
  const data = ctx.getImageData(0, 0, width, height);
  return {
    fileName: file.name || 'relief-image.png',
    width,
    height,
    naturalWidth: nw,
    naturalHeight: nh,
    rgba: data.data,
  };
}

/** Draws a normalized grayscale depth map onto a preview `<canvas>` element. */
export function renderDepthMapToCanvas(canvas: HTMLCanvasElement, depth: DepthMapBuffer): void {
  if (canvas.width !== depth.width) canvas.width = depth.width;
  if (canvas.height !== depth.height) canvas.height = depth.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const rgba = depthMapToPreviewRgba(depth);
  const imageData = ctx.createImageData(depth.width, depth.height);
  imageData.data.set(rgba);
  ctx.putImageData(imageData, 0, 0);
}

/** Downloads the current grayscale depth map as a lossless PNG file. */
export async function exportDepthMapPng(
  depth: DepthMapBuffer,
  sourceName: string,
): Promise<string> {
  const canvas = document.createElement('canvas');
  renderDepthMapToCanvas(canvas, depth);
  const base = sourceName.replace(/\.[^.]+$/, '') || 'relief';
  const filename = `${base}-depth.png`;
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => {
      resolve(b);
    }, 'image/png');
  });
  if (!blob) throw new Error('Failed to encode depth map PNG.');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 500);
  return filename;
}
