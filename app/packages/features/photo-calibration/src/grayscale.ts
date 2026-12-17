import type { GrayImage } from './types';

type RgbaLike = {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray | Uint8Array;
};

/** Converts RGBA pixels to 8-bit luma (Rec.601 weights in integer maths; alpha ignored). */
export function rgbaToGray(rgba: RgbaLike): GrayImage {
  const n = rgba.width * rgba.height;
  if (rgba.data.length < n * 4) {
    throw new RangeError('RGBA buffer is smaller than width * height * 4');
  }
  const out = new Uint8Array(n);
  const d = rgba.data;
  for (let i = 0, j = 0; i < n; i += 1, j += 4) {
    const r = d[j] ?? 0;
    const g = d[j + 1] ?? 0;
    const b = d[j + 2] ?? 0;
    out[i] = Math.floor((299 * r + 587 * g + 114 * b + 500) / 1000);
  }
  return { width: rgba.width, height: rgba.height, data: out };
}

/** Per-output-pixel source span `[lo, hi)` weights along one axis for an area-weighted box filter. */
function axisWeights(
  outLen: number,
  inLen: number,
  scale: number,
): {
  readonly start: Int32Array;
  readonly count: Int32Array;
  readonly weights: readonly Float64Array[];
} {
  const start = new Int32Array(outLen);
  const count = new Int32Array(outLen);
  const weights: Float64Array[] = [];
  for (let o = 0; o < outLen; o += 1) {
    const lo = o / scale;
    const hi = Math.min(inLen, (o + 1) / scale);
    const first = Math.floor(lo);
    const last = Math.min(inLen, Math.ceil(hi));
    const w = new Float64Array(last - first);
    let sum = 0;
    for (let i = first; i < last; i += 1) {
      const cover = Math.min(hi, i + 1) - Math.max(lo, i);
      w[i - first] = cover;
      sum += cover;
    }
    for (let k = 0; k < w.length; k += 1) {
      w[k] = (w[k] ?? 0) / sum;
    }
    start[o] = first;
    count[o] = last - first;
    weights.push(w);
  }
  return { start, count, weights };
}

/**
 * Box-filter downscale so the longer side is at most `maxSide`. `scale` is output size / input size
 * (<= 1, same factor on both axes): divide detected pixel coordinates by it to get original-photo pixels.
 * An image that already fits is returned unchanged with `scale` 1.
 */
export function downscaleGray(
  img: GrayImage,
  maxSide: number,
): { image: GrayImage; scale: number } {
  const longest = Math.max(img.width, img.height);
  if (!(maxSide >= 1) || longest <= maxSide) {
    return { image: img, scale: 1 };
  }
  const scale = maxSide / longest;
  const ow = Math.max(1, Math.floor(img.width * scale));
  const oh = Math.max(1, Math.floor(img.height * scale));
  const ax = axisWeights(ow, img.width, scale);
  const ay = axisWeights(oh, img.height, scale);
  const out = new Uint8Array(ow * oh);
  for (let oy = 0; oy < oh; oy += 1) {
    const wy = ay.weights[oy] ?? new Float64Array(0);
    const y0 = ay.start[oy] ?? 0;
    for (let ox = 0; ox < ow; ox += 1) {
      const wx = ax.weights[ox] ?? new Float64Array(0);
      const x0 = ax.start[ox] ?? 0;
      let acc = 0;
      for (let j = 0; j < wy.length; j += 1) {
        const row = (y0 + j) * img.width + x0;
        let rowAcc = 0;
        for (let i = 0; i < wx.length; i += 1) {
          rowAcc += (img.data[row + i] ?? 0) * (wx[i] ?? 0);
        }
        acc += rowAcc * (wy[j] ?? 0);
      }
      out[oy * ow + ox] = Math.round(acc);
    }
  }
  return { image: { width: ow, height: oh, data: out }, scale };
}
