import type { GrayImage, Point2 } from '../../photo-calibration/src/index';

/** Options for `snapToEdge`. */
export type EdgeSnapOptions = {
  /** Search radius in photo pixels (default 8). */
  readonly radiusPx?: number;
  /** Minimum Sobel gradient magnitude that counts as an edge (default 60). */
  readonly minStrength?: number;
};

function at(img: GrayImage, x: number, y: number): number {
  const cx = Math.min(img.width - 1, Math.max(0, x));
  const cy = Math.min(img.height - 1, Math.max(0, y));
  return img.data[cy * img.width + cx] ?? 0;
}

/** Sobel gradient magnitude at an integer pixel (clamped at the image border). */
export function gradientMagnitude(img: GrayImage, x: number, y: number): number {
  const gx =
    -at(img, x - 1, y - 1) -
    2 * at(img, x - 1, y) -
    at(img, x - 1, y + 1) +
    at(img, x + 1, y - 1) +
    2 * at(img, x + 1, y) +
    at(img, x + 1, y + 1);
  const gy =
    -at(img, x - 1, y - 1) -
    2 * at(img, x, y - 1) -
    at(img, x + 1, y - 1) +
    at(img, x - 1, y + 1) +
    2 * at(img, x, y + 1) +
    at(img, x + 1, y + 1);
  return Math.hypot(gx, gy) / 4;
}

/**
 * Moves a picked point to the strongest nearby image edge. Points far from any clear edge are
 * returned unchanged, so a pick on flat texture never jumps. Nearer edges win ties.
 */
export function snapToEdge(img: GrayImage, p: Point2, opts: EdgeSnapOptions = {}): Point2 {
  const radius = Math.max(1, Math.round(opts.radiusPx ?? 8));
  const minStrength = opts.minStrength ?? 60;
  const cx = Math.round(p.x);
  const cy = Math.round(p.y);
  let best: Point2 | null = null;
  let bestScore = 0;
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const d = Math.hypot(dx, dy);
      if (d > radius) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (x < 1 || y < 1 || x >= img.width - 1 || y >= img.height - 1) continue;
      const g = gradientMagnitude(img, x, y);
      if (g < minStrength) continue;
      const score = g * (1 - (0.35 * d) / radius);
      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
  }
  return best ?? p;
}
