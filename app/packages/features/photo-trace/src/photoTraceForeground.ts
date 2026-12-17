import type { AiPackModelPriors } from './photoTraceAiPack';
import type { PhotoTraceImage, PhotoTraceSeed } from './photoTraceTypes';

type Rgb = readonly [number, number, number];

type ColorStats = {
  readonly rgb: Rgb;
  readonly chroma: readonly [number, number];
  readonly luma: number;
};

export type ForegroundSegmentOptions = {
  readonly thresholdPct: number;
  readonly invert: boolean;
  readonly shadowCleanup: boolean;
  readonly ignoreSpecksPx: number;
  readonly seeds: readonly PhotoTraceSeed[];
  readonly priors?: AiPackModelPriors | null | undefined;
};

export type ForegroundSegmentResult = {
  readonly mask: Uint8Array;
  readonly confidencePct: number;
};

function rgbAt(data: Uint8ClampedArray, w: number, x: number, y: number): Rgb {
  const cx = Math.max(0, Math.min(w - 1, Math.round(x)));
  const cy = Math.max(0, Math.min(Math.floor(data.length / (w * 4)) - 1, Math.round(y)));
  const idx = (cy * w + cx) * 4;
  return [data[idx] ?? 255, data[idx + 1] ?? 255, data[idx + 2] ?? 255];
}

function luma(rgb: Rgb): number {
  return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
}

function chroma(rgb: Rgb): readonly [number, number] {
  const sum = rgb[0] + rgb[1] + rgb[2] + 18;
  return [rgb[0] / sum, rgb[1] / sum];
}

function statsFromRgb(rgb: Rgb): ColorStats {
  return { rgb, chroma: chroma(rgb), luma: luma(rgb) };
}

function sampleSeedPatch(image: PhotoTraceImage, xPx: number, yPx: number): Rgb {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const px = rgbAt(image.data, image.width, xPx + dx, yPx + dy);
      r += px[0];
      g += px[1];
      b += px[2];
      n += 1;
    }
  }
  return [r / n, g / n, b / n];
}

function collectBorderModel(image: PhotoTraceImage): ColorStats {
  const { width, height, data } = image;
  const margin = Math.max(2, Math.min(8, Math.floor(Math.min(width, height) * 0.04)));
  const stepX = Math.max(1, Math.floor(width / 48));
  const stepY = Math.max(1, Math.floor(height / 48));
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      if (x >= margin && x < width - margin && y >= margin && y < height - margin) continue;
      const idx = (y * width + x) * 4;
      r += data[idx] ?? 255;
      g += data[idx + 1] ?? 255;
      b += data[idx + 2] ?? 255;
      n += 1;
    }
  }
  const denom = Math.max(1, n);
  return statsFromRgb([r / denom, g / denom, b / denom]);
}

function estimateAutoFgModel(image: PhotoTraceImage, bg: ColorStats): ColorStats {
  const { width, height, data } = image;
  const x0 = Math.floor(width * 0.16);
  const x1 = Math.ceil(width * 0.84);
  const y0 = Math.floor(height * 0.16);
  const y1 = Math.ceil(height * 0.84);
  const step = Math.max(1, Math.floor(Math.min(width, height) / 48));
  const candidates: { readonly dist: number; readonly rgb: Rgb }[] = [];

  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const idx = (y * width + x) * 4;
      const rgb: Rgb = [data[idx] ?? 255, data[idx + 1] ?? 255, data[idx + 2] ?? 255];
      const dist = Math.hypot(rgb[0] - bg.rgb[0], rgb[1] - bg.rgb[1], rgb[2] - bg.rgb[2]);
      candidates.push({ dist, rgb });
    }
  }
  candidates.sort((a, b) => b.dist - a.dist);
  const topN = Math.max(1, Math.ceil(candidates.length * 0.18));
  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < topN; i += 1) {
    const item = candidates[i];
    if (!item) continue;
    r += item.rgb[0];
    g += item.rgb[1];
    b += item.rgb[2];
  }
  return statsFromRgb([r / topN, g / topN, b / topN]);
}

function colorDistance(a: Rgb, b: ColorStats, shadowCleanup: boolean, chromaW: number): number {
  const dr = a[0] - b.rgb[0];
  const dg = a[1] - b.rgb[1];
  const db = a[2] - b.rgb[2];
  const rgbDist = Math.hypot(dr, dg, db) / 255;
  if (!shadowCleanup) return rgbDist;
  const ca = chroma(a);
  const cDist = Math.hypot(ca[0] - b.chroma[0], ca[1] - b.chroma[1]);
  const l = luma(a);
  // Dark neutral shadow shifts mostly in luminance with near-identical chromaticity; damp pure
  // darkening when chromaticity stays close to the background surface.
  const isShadowLike = l < b.luma && l > b.luma * 0.35 && cDist < 0.04;
  return (isShadowLike ? rgbDist * 0.42 : rgbDist) + cDist * chromaW;
}

function buildProbabilityMap(
  image: PhotoTraceImage,
  bgModels: readonly ColorStats[],
  fgModels: readonly ColorStats[],
  options: ForegroundSegmentOptions,
): Float32Array {
  const { width, height, data } = image;
  const scores = new Float32Array(width * height);
  const chromaW = options.priors?.chromaWeight ?? 1.35;
  const bias = ((50 - options.thresholdPct) / 100) * 0.55;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const px: Rgb = [data[idx] ?? 255, data[idx + 1] ?? 255, data[idx + 2] ?? 255];
      let dBg = Infinity;
      for (const bg of bgModels) {
        const d = colorDistance(px, bg, options.shadowCleanup, chromaW);
        if (d < dBg) dBg = d;
      }
      let dFg = Infinity;
      for (const fg of fgModels) {
        const d = colorDistance(px, fg, false, chromaW * 0.8);
        if (d < dFg) dFg = d;
      }
      const raw = dBg - dFg * 0.92 + bias;
      scores[y * width + x] = options.invert ? -raw : raw;
    }
  }
  return scores;
}

function smoothScores(
  scores: Float32Array,
  width: number,
  height: number,
  passes: number,
): Float32Array {
  let cur = scores;
  for (let pass = 0; pass < passes; pass += 1) {
    const next = new Float32Array(width * height);
    for (let y = 0; y < height; y += 1) {
      const ym = Math.max(0, y - 1);
      const yp = Math.min(height - 1, y + 1);
      for (let x = 0; x < width; x += 1) {
        const xm = Math.max(0, x - 1);
        const xp = Math.min(width - 1, x + 1);
        const sum =
          (cur[ym * width + xm] ?? 0) +
          (cur[ym * width + x] ?? 0) +
          (cur[ym * width + xp] ?? 0) +
          (cur[y * width + xm] ?? 0) +
          (cur[y * width + x] ?? 0) * 2 +
          (cur[y * width + xp] ?? 0) +
          (cur[yp * width + xm] ?? 0) +
          (cur[yp * width + x] ?? 0) +
          (cur[yp * width + xp] ?? 0);
        next[y * width + x] = sum / 10;
      }
    }
    cur = next;
  }
  return cur;
}

function filterComponents(
  mask: Uint8Array,
  width: number,
  height: number,
  minAreaPx: number,
  fgSeedPx: readonly { readonly x: number; readonly y: number }[],
): number {
  const labels = new Int32Array(width * height);
  const areas: number[] = [0];
  const touchesSeed: boolean[] = [false];
  const queue = new Int32Array(width * height);
  let nextLabel = 1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const start = y * width + x;
      if (!mask[start] || labels[start] !== 0) continue;
      const lbl = nextLabel;
      nextLabel += 1;
      let qHead = 0;
      let qTail = 0;
      queue[qTail++] = start;
      labels[start] = lbl;
      let area = 0;
      while (qHead < qTail) {
        const cur = queue[qHead++] ?? 0;
        area += 1;
        const cx = cur % width;
        const cy = (cur - cx) / width;
        const nbs = [
          cx > 0 ? cur - 1 : -1,
          cx + 1 < width ? cur + 1 : -1,
          cy > 0 ? cur - width : -1,
          cy + 1 < height ? cur + width : -1,
        ];
        for (const nb of nbs) {
          if (nb >= 0 && mask[nb] && labels[nb] === 0) {
            labels[nb] = lbl;
            queue[qTail++] = nb;
          }
        }
      }
      areas.push(area);
      touchesSeed.push(false);
    }
  }

  for (const s of fgSeedPx) {
    const sx = Math.max(0, Math.min(width - 1, Math.round(s.x)));
    const sy = Math.max(0, Math.min(height - 1, Math.round(s.y)));
    const lbl = labels[sy * width + sx] ?? 0;
    if (lbl > 0) touchesSeed[lbl] = true;
  }

  const hasSelectedSeed = touchesSeed.some(Boolean);
  let keptArea = 0;
  for (let i = 0; i < mask.length; i += 1) {
    const lbl = labels[i] ?? 0;
    if (lbl <= 0) continue;
    const areaOk = (areas[lbl] ?? 0) >= Math.max(8, minAreaPx);
    const keep = hasSelectedSeed ? touchesSeed[lbl] && areaOk : areaOk;
    if (!keep) mask[i] = 0;
    else keptArea += 1;
  }
  return keptArea;
}

/**
 * Segments the foreground object cleanly from a cluttered/shadowed/glared photo using border
 * background priors, optional `+ Object` / `- Bg` seed pins, and chromaticity shadow suppression.
 */
export function segmentForegroundMask(
  image: PhotoTraceImage,
  pxPerMm: number,
  options: ForegroundSegmentOptions,
): ForegroundSegmentResult {
  const borderBg = collectBorderModel(image);
  const bgSeeds = options.seeds.filter((s) => s.kind === 'bg');
  const fgSeeds = options.seeds.filter((s) => s.kind === 'fg');
  const bgModels = [
    borderBg,
    ...bgSeeds.map((s) => statsFromRgb(sampleSeedPatch(image, s.xMm * pxPerMm, s.yMm * pxPerMm))),
  ];
  const fgModels =
    fgSeeds.length > 0
      ? fgSeeds.map((s) => statsFromRgb(sampleSeedPatch(image, s.xMm * pxPerMm, s.yMm * pxPerMm)))
      : [estimateAutoFgModel(image, borderBg)];

  const rawScores = buildProbabilityMap(image, bgModels, fgModels, options);
  const passes = options.priors?.smoothPasses ?? 2;
  const smooth = smoothScores(rawScores, image.width, image.height, passes);

  const mask = new Uint8Array(image.width * image.height);
  let confidenceSum = 0;
  let fgCount = 0;
  for (let i = 0; i < smooth.length; i += 1) {
    const score = smooth[i] ?? 0;
    if (score > 0.04) {
      mask[i] = 1;
      fgCount += 1;
      confidenceSum += Math.min(1, score * 3.2);
    }
  }

  const fgSeedPx = fgSeeds.map((s) => ({ x: s.xMm * pxPerMm, y: s.yMm * pxPerMm }));
  const kept = filterComponents(mask, image.width, image.height, options.ignoreSpecksPx, fgSeedPx);
  const ratio = fgCount > 0 && kept > 0 ? confidenceSum / fgCount : 0;
  const confidencePct = Math.max(45, Math.min(99, Math.round(52 + ratio * 46)));
  return { mask, confidencePct };
}
