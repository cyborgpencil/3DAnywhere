import { applyHomography, invertHomography, solveHomography } from './homography';
import type { GrayImage, Homography, Point2 } from './types';
import { mulberry32 } from './util';

/** Options for {@link renderCheckerboard}. */
export type BoardOpts = {
  readonly width: number;
  readonly height: number;
  /** Inner corner counts (a board has `cols + 1` by `rows + 1` squares). */
  readonly cols: number;
  readonly rows: number;
  /** Where the white-margin outline of the board lands in the image: TL, TR, BR, BL. */
  readonly quad: readonly [Point2, Point2, Point2, Point2];
  /** Gaussian noise sigma in gray levels (default 0). */
  readonly noiseSigma?: number;
  readonly seed?: number;
  /** Sub-samples per pixel axis (default 3). */
  readonly supersample?: number;
};

/** A rendered board plus the true image position of every inner corner (row-major). */
export type RenderedBoard = {
  readonly image: GrayImage;
  readonly corners: readonly Point2[];
  readonly plane: Homography;
};

const BLACK = 30;
const WHITE = 225;
const MARGIN = 1;

function planeToImage(opts: BoardOpts): Homography {
  const { cols, rows } = opts;
  const src: Point2[] = [
    { x: -MARGIN, y: -MARGIN },
    { x: cols + 1 + MARGIN, y: -MARGIN },
    { x: cols + 1 + MARGIN, y: rows + 1 + MARGIN },
    { x: -MARGIN, y: rows + 1 + MARGIN },
  ];
  const h = solveHomography(src, opts.quad);
  if (h === null) {
    throw new RangeError('degenerate board quad');
  }
  return h;
}

function shade(px: number, py: number, cols: number, rows: number): number {
  const inside = px >= 0 && py >= 0 && px < cols + 1 && py < rows + 1;
  if (!inside) {
    return WHITE;
  }
  return (Math.floor(px) + Math.floor(py)) % 2 === 0 ? BLACK : WHITE;
}

/** Test helper: rasterises a checkerboard (any pose or perspective) with a white margin. */
export function renderCheckerboard(opts: BoardOpts): RenderedBoard {
  const { width, height, cols, rows } = opts;
  const h = planeToImage(opts);
  const inv = invertHomography(h);
  if (inv === null) {
    throw new RangeError('board homography is not invertible');
  }
  const n = opts.supersample ?? 3;
  const rnd = mulberry32(opts.seed ?? 1);
  const sigma = opts.noiseSigma ?? 0;
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      for (let j = 0; j < n; j += 1) {
        for (let i = 0; i < n; i += 1) {
          const p = applyHomography(inv, { x: x + (i + 0.5) / n, y: y + (j + 0.5) / n });
          sum += shade(p.x, p.y, cols, rows);
        }
      }
      let v = sum / (n * n);
      if (sigma > 0) {
        const u1 = Math.max(1e-12, rnd());
        v += sigma * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * rnd());
      }
      out[y * width + x] = Math.max(0, Math.min(255, Math.round(v)));
    }
  }
  const corners: Point2[] = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      corners.push(applyHomography(h, { x: c + 1, y: r + 1 }));
    }
  }
  return { image: { width, height, data: out }, corners, plane: h };
}
