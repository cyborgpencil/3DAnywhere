export type DepthChannelMode = 'luma' | 'red' | 'green' | 'blue' | 'custom';

export type DepthMapSettings = {
  readonly channel: DepthChannelMode;
  readonly weightR: number;
  readonly weightG: number;
  readonly weightB: number;
  readonly brightness: number;
  readonly contrast: number;
  readonly gamma: number;
  readonly invert: boolean;
  readonly blurRadiusPx: number;
  readonly detailBoost: number;
};

export type DepthMapBuffer = {
  readonly width: number;
  readonly height: number;
  /** Normalized depth in `[0..1]`, row-major top-to-bottom. */
  readonly data: Float32Array;
};

export type DepthMapStats = {
  readonly min: number;
  readonly max: number;
  readonly mean: number;
};

export const DEFAULT_DEPTH_MAP_SETTINGS: DepthMapSettings = {
  channel: 'luma',
  weightR: 0.2126,
  weightG: 0.7152,
  weightB: 0.0722,
  brightness: 0,
  contrast: 0,
  gamma: 1,
  invert: false,
  blurRadiusPx: 1,
  detailBoost: 0.15,
};

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function sampleChannel01(
  rgba: Uint8ClampedArray | Uint8Array,
  pxOffset: number,
  s: DepthMapSettings,
): number {
  const a = (rgba[pxOffset + 3] ?? 255) / 255;
  // Composite transparent pixels over white so cutout PNG backgrounds start light/flat.
  const r = 1 - a + ((rgba[pxOffset] ?? 0) / 255) * a;
  const g = 1 - a + ((rgba[pxOffset + 1] ?? 0) / 255) * a;
  const b = 1 - a + ((rgba[pxOffset + 2] ?? 0) / 255) * a;
  if (s.channel === 'red') return r;
  if (s.channel === 'green') return g;
  if (s.channel === 'blue') return b;
  if (s.channel === 'custom') {
    const sum = s.weightR + s.weightG + s.weightB;
    if (Math.abs(sum) > 1e-6) {
      return clamp01((r * s.weightR + g * s.weightG + b * s.weightB) / sum);
    }
  }
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function buildGaussianKernel(radiusPx: number): Float32Array {
  const k = Math.max(1, Math.min(12, Math.ceil(radiusPx)));
  const sigma = Math.max(0.4, radiusPx * 0.55);
  const kernel = new Float32Array(k * 2 + 1);
  let sum = 0;
  for (let i = -k; i <= k; i += 1) {
    const w = Math.exp(-(i * i) / (2 * sigma * sigma));
    kernel[i + k] = w;
    sum += w;
  }
  for (let i = 0; i < kernel.length; i += 1) {
    kernel[i] = (kernel[i] ?? 0) / sum;
  }
  return kernel;
}

function blurSeparable(
  src: Float32Array,
  width: number,
  height: number,
  radiusPx: number,
): Float32Array {
  if (radiusPx <= 0.05) return src;
  const kernel = buildGaussianKernel(radiusPx);
  const half = (kernel.length - 1) >> 1;
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      let acc = 0;
      for (let i = -half; i <= half; i += 1) {
        const sx = x + i < 0 ? 0 : x + i >= width ? width - 1 : x + i;
        acc += (src[row + sx] ?? 0) * (kernel[i + half] ?? 0);
      }
      tmp[row + x] = acc;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let acc = 0;
      for (let i = -half; i <= half; i += 1) {
        const sy = y + i < 0 ? 0 : y + i >= height ? height - 1 : y + i;
        acc += (tmp[sy * width + x] ?? 0) * (kernel[i + half] ?? 0);
      }
      out[y * width + x] = clamp01(acc);
    }
  }
  return out;
}

function applyEdgeDetailBoost(
  src: Float32Array,
  width: number,
  height: number,
  boost: number,
): Float32Array {
  if (boost <= 1e-4) return src;
  const low = blurSeparable(src, width, height, 1.5);
  const out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 1) {
    const v = src[i] ?? 0;
    const detail = v - (low[i] ?? 0);
    out[i] = clamp01(v + boost * detail);
  }
  return out;
}

/** Converts an RGBA raster image into a processed normalized grayscale depth map `[0..1]`. */
export function computeDepthMapFromRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  settings: DepthMapSettings = DEFAULT_DEPTH_MAP_SETTINGS,
): DepthMapBuffer {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const count = w * h;
  const tone = new Float32Array(count);
  const contrastFactor =
    settings.contrast >= 0 ? 1 + settings.contrast * 3 : Math.max(0.1, 1 + settings.contrast);
  const invGamma = 1 / Math.max(0.2, Math.min(4, settings.gamma));
  for (let i = 0; i < count; i += 1) {
    let v = sampleChannel01(rgba, i * 4, settings);
    v = clamp01((v + settings.brightness * 0.5 - 0.5) * contrastFactor + 0.5);
    v = Math.pow(v, invGamma);
    tone[i] = settings.invert ? 1 - v : v;
  }
  const blurred = blurSeparable(tone, w, h, Math.max(0, Math.min(8, settings.blurRadiusPx)));
  const boosted = applyEdgeDetailBoost(
    blurred,
    w,
    h,
    Math.max(0, Math.min(2, settings.detailBoost)),
  );
  return { width: w, height: h, data: boosted };
}

/** Converts a normalized depth map buffer to opaque grayscale RGBA bytes for canvas preview/export. */
export function depthMapToPreviewRgba(depth: DepthMapBuffer): Uint8ClampedArray {
  const out = new Uint8ClampedArray(depth.width * depth.height * 4);
  for (let i = 0; i < depth.data.length; i += 1) {
    const byte = Math.round(clamp01(depth.data[i] ?? 0) * 255);
    const p = i * 4;
    out[p] = byte;
    out[p + 1] = byte;
    out[p + 2] = byte;
    out[p + 3] = 255;
  }
  return out;
}

/** Bilinearly resamples a depth map onto a target `(cols, rows)` vertex grid. */
export function resampleDepthMap(depth: DepthMapBuffer, cols: number, rows: number): Float32Array {
  const dstCols = Math.max(2, Math.floor(cols));
  const dstRows = Math.max(2, Math.floor(rows));
  const out = new Float32Array(dstCols * dstRows);
  for (let r = 0; r < dstRows; r += 1) {
    const fy = (r / (dstRows - 1)) * (depth.height - 1);
    const y0 = Math.floor(fy);
    const y1 = Math.min(depth.height - 1, y0 + 1);
    const ty = fy - y0;
    for (let c = 0; c < dstCols; c += 1) {
      const fx = (c / (dstCols - 1)) * (depth.width - 1);
      const x0 = Math.floor(fx);
      const x1 = Math.min(depth.width - 1, x0 + 1);
      const tx = fx - x0;
      const d00 = depth.data[y0 * depth.width + x0] ?? 0;
      const d10 = depth.data[y0 * depth.width + x1] ?? 0;
      const d01 = depth.data[y1 * depth.width + x0] ?? 0;
      const d11 = depth.data[y1 * depth.width + x1] ?? 0;
      const top = d00 * (1 - tx) + d10 * tx;
      const bot = d01 * (1 - tx) + d11 * tx;
      out[r * dstCols + c] = clamp01(top * (1 - ty) + bot * ty);
    }
  }
  return out;
}

export function computeDepthMapStats(depth: DepthMapBuffer): DepthMapStats {
  let min = 1;
  let max = 0;
  let sum = 0;
  for (let i = 0; i < depth.data.length; i += 1) {
    const v = depth.data[i] ?? 0;
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  return {
    min: depth.data.length > 0 ? min : 0,
    max: depth.data.length > 0 ? max : 0,
    mean: depth.data.length > 0 ? sum / depth.data.length : 0,
  };
}
