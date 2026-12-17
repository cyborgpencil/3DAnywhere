import type { PhotoCalibration } from '../../photo-calibration/src/index';
import { exportableRows, type LabelOptions } from './exportMeasurements';
import { drawOverlay, type OverlayItem } from './measureOverlay';
import type { MeasurePhoto, MeasureSnap, MeasureUnit } from './measureTypes';
import type { StageView } from './stageView';
import { overlayLabelForRow, type ResultRow } from './ui/resultFormat';

type Surface = {
  readonly ctx: CanvasRenderingContext2D;
  readonly toBlob: () => Promise<Blob>;
};

/** An offscreen canvas at photo resolution (a document canvas when `OffscreenCanvas` is missing). */
function createSurface(width: number, height: number): Surface | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      return {
        ctx: ctx as unknown as CanvasRenderingContext2D,
        toBlob: () => canvas.convertToBlob({ type: 'image/png' }),
      };
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return {
    ctx,
    toBlob: () =>
      new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('PNG encoding failed'));
        }, 'image/png');
      }),
  };
}

function overlayItems(rows: readonly ResultRow[], opts: LabelOptions): readonly OverlayItem[] {
  return exportableRows(rows).flatMap((row) => {
    const label = overlayLabelForRow(row, opts.unit, opts.snap);
    return label ? [{ build: row.build, label }] : [];
  });
}

function drawScaleNote(
  ctx: CanvasRenderingContext2D,
  cal: PhotoCalibration,
  height: number,
  k: number,
): void {
  const text = `Scale ${cal.label} (+/- ${cal.confidenceMm.toFixed(2)} mm per 100 mm)`;
  const size = 13 * k;
  ctx.font = `600 ${size.toString()}px system-ui, sans-serif`;
  ctx.lineWidth = 4 * k;
  ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  ctx.strokeText(text, 8 * k, height - 8 * k);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, 8 * k, height - 8 * k);
}

/**
 * Renders the photo with every measurement drawn on top (the same overlay as the stage) into a PNG
 * at full photo resolution. Strokes and text grow with the photo size so they stay legible; pass
 * `view` to map photo pixels to canvas pixels yourself instead.
 */
export async function exportPng(
  photo: MeasurePhoto,
  rows: readonly ResultRow[],
  calibration: PhotoCalibration,
  unit: MeasureUnit,
  snap: MeasureSnap,
  view?: StageView,
): Promise<Blob> {
  const surface = createSurface(photo.width, photo.height);
  if (!surface) throw new Error('Canvas is not available');
  const { ctx } = surface;
  const image = ctx.createImageData(photo.width, photo.height);
  image.data.set(photo.data);
  ctx.putImageData(image, 0, 0);
  const k = view ? 1 : Math.max(1, Math.max(photo.width, photo.height) / 1000);
  const stageView = view ?? { scale: 1 / k, tx: 0, ty: 0 };
  ctx.save();
  ctx.setTransform(k, 0, 0, k, 0, 0);
  drawOverlay(ctx, {
    view: stageView,
    items: overlayItems(rows, { unit, snap }),
    picks: [],
    pickColor: 'measure',
    hover: null,
  });
  drawScaleNote(ctx, calibration, photo.height / k, k);
  ctx.restore();
  return surface.toBlob();
}
