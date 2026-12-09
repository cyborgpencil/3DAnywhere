import { resolveImageSizeMm, type ImageNode, type ProjectDocument, type Vec3 } from '@3da/core';
import type { TraceImagePlacement } from '../../../features/svg-mode/src/index';
import type { ImageRuntimeRecord } from '../images/imageRegistry';
import { getActivePlaneFrame } from '../sketchProjection';

export type ExtractedRaster = {
  readonly rgba: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
};

const MAX_TRACE_DIM_PX = 1024;

function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/** Computes image placement in the active sketch plane's 2D mm coordinates. */
export function computeTraceImagePlacement(
  doc: ProjectDocument,
  img: ImageNode,
  rasterWidth: number,
  rasterHeight: number,
): TraceImagePlacement {
  const sketchFrame = getActivePlaneFrame(doc);
  const { originMm, normal, offsetMm, rotationDeg } = img.placement;
  const worldOrigin: Vec3 = {
    x: originMm.x + normal.x * offsetMm,
    y: originMm.y + normal.y * offsetMm,
    z: originMm.z + normal.z * offsetMm,
  };
  const delta: Vec3 = {
    x: worldOrigin.x - sketchFrame.origin.x,
    y: worldOrigin.y - sketchFrame.origin.y,
    z: worldOrigin.z - sketchFrame.origin.z,
  };
  const size = resolveImageSizeMm(img);
  return {
    imageId: img.id,
    rasterWidth,
    rasterHeight,
    widthMm: size.widthMm,
    heightMm: size.heightMm,
    centerMm: {
      x: dot3(delta, sketchFrame.xAxis),
      y: dot3(delta, sketchFrame.yAxis),
    },
    rotationDeg,
  };
}

function drawBitmapToRgba(source: CanvasImageSource, w: number, h: number): ExtractedRaster | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    return { rgba: new Uint8ClampedArray(data), width: w, height: h };
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    return { rgba: new Uint8ClampedArray(data), width: w, height: h };
  }
  return null;
}

/** Extracts clamped RGBA pixels from a decoded ImageRuntimeRecord for Trace worker input. */
export async function extractImagePixels(
  record: ImageRuntimeRecord,
): Promise<ExtractedRaster | null> {
  if (record.status !== 'ready') return null;
  if (record.bitmap) {
    const scale = Math.min(
      1,
      MAX_TRACE_DIM_PX / Math.max(1, record.bitmap.width, record.bitmap.height),
    );
    const w = Math.max(1, Math.round(record.bitmap.width * scale));
    const h = Math.max(1, Math.round(record.bitmap.height * scale));
    return drawBitmapToRgba(record.bitmap, w, h);
  }
  if (record.objectUrl && typeof Image !== 'undefined') {
    return new Promise((resolve) => {
      const imgEl = new Image();
      imgEl.onload = () => {
        const scale = Math.min(
          1,
          MAX_TRACE_DIM_PX / Math.max(1, imgEl.naturalWidth, imgEl.naturalHeight),
        );
        const w = Math.max(1, Math.round(imgEl.naturalWidth * scale));
        const h = Math.max(1, Math.round(imgEl.naturalHeight * scale));
        resolve(drawBitmapToRgba(imgEl, w, h));
      };
      imgEl.onerror = () => {
        resolve(null);
      };
      imgEl.src = record.objectUrl ?? '';
    });
  }
  return null;
}
