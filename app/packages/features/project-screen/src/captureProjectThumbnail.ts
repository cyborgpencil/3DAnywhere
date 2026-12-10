/** Captures a small WebP thumbnail of the 3D/2D canvas only (never shell chrome, menus or names). */

export const THUMBNAIL_WIDTH_PX = 320;
export const THUMBNAIL_MAX_BYTES = 200_000;

function findFirstCanvas(node: Element): HTMLCanvasElement | null {
  if (node instanceof HTMLCanvasElement) return node;
  for (const child of Array.from(node.children)) {
    const found = findFirstCanvas(child);
    if (found) return found;
  }
  return null;
}

function findByTestId(node: Element, testId: string): Element | null {
  if (node.getAttribute('data-testid') === testId) return node;
  for (const child of Array.from(node.children)) {
    const found = findByTestId(child, testId);
    if (found) return found;
  }
  return null;
}

/** True when every pixel has the same colour (an empty or cleared canvas): not worth saving. */
export function isUniformImage(data: Uint8ClampedArray): boolean {
  if (data.length < 8) return true;
  const r = data[0];
  const g = data[1];
  const b = data[2];
  for (let i = 4; i < data.length; i += 4) {
    if (data[i] !== r || data[i + 1] !== g || data[i + 2] !== b) return false;
  }
  return true;
}

/** Size of the thumbnail for a canvas: 320 px wide (never upscaled), same aspect ratio. */
export function thumbnailSize(
  canvasWidth: number,
  canvasHeight: number,
): { readonly width: number; readonly height: number } | null {
  if (!(canvasWidth > 0) || !(canvasHeight > 0)) return null;
  const width = Math.min(THUMBNAIL_WIDTH_PX, Math.floor(canvasWidth));
  const height = Math.max(1, Math.round((canvasHeight / canvasWidth) * width));
  return { width, height };
}

const SKETCH_BACKGROUND = '#1b1e21';

async function encodeThumbnail(
  small: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
): Promise<Uint8Array | null> {
  if (isUniformImage(ctx.getImageData(0, 0, small.width, small.height).data)) return null;
  const blob = await new Promise<Blob | null>((resolve) => {
    small.toBlob(resolve, 'image/webp', 0.8);
  });
  if (!blob || blob.type !== 'image/webp' || blob.size === 0 || blob.size > THUMBNAIL_MAX_BYTES) {
    return null;
  }
  return new Uint8Array(await blob.arrayBuffer());
}

function createSmallCanvas(size: { readonly width: number; readonly height: number }) {
  const small = document.createElement('canvas');
  small.width = size.width;
  small.height = size.height;
  const ctx = small.getContext('2d');
  return ctx ? { small, ctx } : null;
}

/** 3D view: the WebGL canvas, redrawn synchronously first (`3da:prepare-capture`). */
async function captureWorldCanvas(scope: Element): Promise<Uint8Array | null> {
  const host = findByTestId(scope, 'world-view-canvas');
  const canvas = (host ? findFirstCanvas(host) : null) ?? findFirstCanvas(scope);
  const size = canvas ? thumbnailSize(canvas.width, canvas.height) : null;
  if (!canvas || !size) return null;
  canvas.dispatchEvent(new Event('3da:prepare-capture'));
  const target = createSmallCanvas(size);
  if (!target) return null;
  target.ctx.drawImage(canvas, 0, 0, size.width, size.height);
  return encodeThumbnail(target.small, target.ctx);
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve(img);
    };
    img.onerror = () => {
      reject(new Error('The sketch picture could not be decoded.'));
    };
    img.src = url;
  });
}

/** 2D sketch view: the sketch SVG (all paint is inline attributes) drawn on the graphite background. */
async function captureSketchSvg(scope: Element): Promise<Uint8Array | null> {
  const node = findByTestId(scope, 'sketch-svg');
  if (!(node instanceof SVGSVGElement)) return null;
  const rect = node.getBoundingClientRect();
  const size = thumbnailSize(rect.width, rect.height);
  if (!size) return null;
  const clone = node.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(rect.width));
  clone.setAttribute('height', String(rect.height));
  if (!clone.hasAttribute('viewBox')) {
    clone.setAttribute('viewBox', `0 0 ${String(rect.width)} ${String(rect.height)}`);
  }
  const xml = new XMLSerializer().serializeToString(clone);
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = await loadImage(url);
    const target = createSmallCanvas(size);
    if (!target) return null;
    target.ctx.fillStyle = SKETCH_BACKGROUND;
    target.ctx.fillRect(0, 0, size.width, size.height);
    target.ctx.drawImage(image, 0, 0, size.width, size.height);
    return await encodeThumbnail(target.small, target.ctx);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Renders the viewport into a small WebP: the 3D canvas when it shows something, else the 2D
 * sketch. Returns null when there is nothing to show (empty or uniform picture), the browser
 * cannot encode WebP, or the result is too large, so the previous thumbnail is kept.
 */
export async function captureProjectThumbnail(root: Element | null): Promise<Uint8Array | null> {
  const scope = root ?? (typeof document !== 'undefined' ? document.body : null);
  if (!scope) return null;
  try {
    return (await captureWorldCanvas(scope)) ?? (await captureSketchSvg(scope));
  } catch {
    return null;
  }
}
