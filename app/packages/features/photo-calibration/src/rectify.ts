import { applyHomography, invertHomography } from './homography';
import type { GrayImage, Homography, Point2 } from './types';

type RectifyOpts = {
  /** Output resolution in pixels per millimetre of the plane. */
  readonly pxPerMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  /** Plane position (mm) of the output's top-left corner; default 0,0. */
  readonly originMm?: Point2;
};

type Plan = {
  readonly width: number;
  readonly height: number;
  /** Source sample position (continuous px, pixel centres at +0.5) for output pixel (x, y). */
  readonly map: (x: number, y: number) => Point2;
};

const MAX_PIXELS = 64_000_000;

function plan(imageToPlane: Homography, opts: RectifyOpts): Plan {
  const inv = invertHomography(imageToPlane);
  if (inv === null) {
    throw new RangeError('imageToPlane is not invertible');
  }
  const width = Math.ceil(opts.widthMm * opts.pxPerMm);
  const height = Math.ceil(opts.heightMm * opts.pxPerMm);
  if (!(width >= 1) || !(height >= 1) || width * height > MAX_PIXELS) {
    throw new RangeError('rectified size is out of range');
  }
  const o = opts.originMm ?? { x: 0, y: 0 };
  return {
    width,
    height,
    map: (x, y) =>
      applyHomography(inv, {
        x: o.x + (x + 0.5) / opts.pxPerMm,
        y: o.y + (y + 0.5) / opts.pxPerMm,
      }),
  };
}

/** Bilinear sample weights for continuous position `p`, or `null` when outside the photo. */
function bilinear(
  p: Point2,
  w: number,
  h: number,
): { i00: number; i10: number; i01: number; i11: number; fx: number; fy: number } | null {
  const sx = p.x - 0.5;
  const sy = p.y - 0.5;
  if (!(sx > -0.5 && sy > -0.5 && sx < w - 0.5 && sy < h - 0.5)) {
    return null;
  }
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const cx0 = Math.max(0, x0);
  const cy0 = Math.max(0, y0);
  const cx1 = Math.min(w - 1, x0 + 1);
  const cy1 = Math.min(h - 1, y0 + 1);
  return {
    i00: cy0 * w + cx0,
    i10: cy0 * w + cx1,
    i01: cy1 * w + cx0,
    i11: cy1 * w + cx1,
    fx: sx - x0,
    fy: sy - y0,
  };
}

/**
 * Warps a grayscale photo into a straight-on, true-scale image of the plane (1 output pixel = 1/pxPerMm mm,
 * y down like the photo). Pixels that fall outside the photo are 0.
 */
export function rectifyGray(
  img: GrayImage,
  imageToPlane: Homography,
  opts: RectifyOpts,
): GrayImage {
  const pl = plan(imageToPlane, opts);
  const out = new Uint8Array(pl.width * pl.height);
  const d = img.data;
  for (let y = 0; y < pl.height; y += 1) {
    for (let x = 0; x < pl.width; x += 1) {
      const b = bilinear(pl.map(x, y), img.width, img.height);
      if (b !== null) {
        const top = (d[b.i00] ?? 0) * (1 - b.fx) + (d[b.i10] ?? 0) * b.fx;
        const bot = (d[b.i01] ?? 0) * (1 - b.fx) + (d[b.i11] ?? 0) * b.fx;
        out[y * pl.width + x] = Math.round(top * (1 - b.fy) + bot * b.fy);
      }
    }
  }
  return { width: pl.width, height: pl.height, data: out };
}

/** RGBA version of {@link rectifyGray}; pixels outside the photo are fully transparent. */
export function rectifyRgba(
  img: {
    readonly width: number;
    readonly height: number;
    readonly data: Uint8ClampedArray | Uint8Array;
  },
  imageToPlane: Homography,
  opts: RectifyOpts,
): { width: number; height: number; data: Uint8ClampedArray } {
  const pl = plan(imageToPlane, opts);
  const out = new Uint8ClampedArray(pl.width * pl.height * 4);
  const d = img.data;
  for (let y = 0; y < pl.height; y += 1) {
    for (let x = 0; x < pl.width; x += 1) {
      const b = bilinear(pl.map(x, y), img.width, img.height);
      if (b === null) {
        continue;
      }
      const o = (y * pl.width + x) * 4;
      for (let c = 0; c < 4; c += 1) {
        const top = (d[b.i00 * 4 + c] ?? 0) * (1 - b.fx) + (d[b.i10 * 4 + c] ?? 0) * b.fx;
        const bot = (d[b.i01 * 4 + c] ?? 0) * (1 - b.fx) + (d[b.i11 * 4 + c] ?? 0) * b.fx;
        out[o + c] = Math.round(top * (1 - b.fy) + bot * b.fy);
      }
    }
  }
  return { width: pl.width, height: pl.height, data: out };
}
