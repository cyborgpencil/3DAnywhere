import type { FiducialLayout } from './calibration';
import { markerBits } from './markers';
import type { Point2 } from './types';

/** Options for {@link buildFiducialSheet}. */
export type FiducialSheetOptions = {
  readonly paper: 'a4' | 'letter';
  /** Outer side of each marker in mm (default 30). */
  readonly markerMm?: number;
  /** Distance from the page edge to each marker in mm (default 15). */
  readonly marginMm?: number;
};

const PAPER_MM = {
  a4: { width: 210, height: 297 },
  letter: { width: 215.9, height: 279.4 },
} as const;

const SCALE_BAR_MM = 100;
const SCALE_TEXT = 'Print at 100% scale. This bar must measure 100 mm.';

function num(v: number): string {
  return String(Math.round(v * 1000) / 1000);
}

function markerSvg(id: number, x: number, y: number, size: number): string {
  const cell = size / 6;
  const bits = markerBits(id);
  const rects = [
    `<rect x="${num(x)}" y="${num(y)}" width="${num(size)}" height="${num(size)}" fill="#000"/>`,
  ];
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      if (bits[r]?.[c] === true) {
        rects.push(
          `<rect x="${num(x + (c + 1) * cell)}" y="${num(y + (r + 1) * cell)}" width="${num(cell)}" height="${num(cell)}" fill="#fff"/>`,
        );
      }
    }
  }
  return `<g id="marker-${String(id)}" shape-rendering="crispEdges">${rects.join('')}</g>`;
}

function scaleBarSvg(pageWidth: number, y: number): string {
  const x0 = (pageWidth - SCALE_BAR_MM) / 2;
  const parts = [
    `<g shape-rendering="crispEdges" fill="#000">`,
    `<rect x="${num(x0)}" y="${num(y)}" width="${String(SCALE_BAR_MM)}" height="2"/>`,
  ];
  for (let t = 0; t <= SCALE_BAR_MM; t += 10) {
    const h = t % 50 === 0 ? 6 : 4;
    parts.push(
      `<rect x="${num(x0 + t - 0.15)}" y="${num(y - h)}" width="0.3" height="${String(h)}"/>`,
    );
  }
  parts.push('</g>');
  for (const t of [0, 50, 100]) {
    parts.push(
      `<text x="${num(x0 + t)}" y="${num(y - 7.5)}" font-size="3" text-anchor="middle" font-family="sans-serif">${String(t)}</text>`,
    );
  }
  parts.push(
    `<text x="${num(pageWidth / 2)}" y="${num(y + 8)}" font-size="3.2" text-anchor="middle" font-family="sans-serif">${SCALE_TEXT}</text>`,
  );
  return parts.join('');
}

/**
 * Builds a printable SVG calibration sheet (units: mm) with four fiducial markers (ids 0..3 = top-left,
 * top-right, bottom-right, bottom-left) and a 100 mm scale-check bar, plus the matching marker layout
 * (corners in sheet mm, origin top-left, y down, clockwise from each marker's own top-left).
 */
export function buildFiducialSheet(opts: FiducialSheetOptions): {
  svg: string;
  layout: FiducialLayout;
  paperMm: { width: number; height: number };
  scaleBarMm: number;
} {
  const paper = PAPER_MM[opts.paper];
  const size = opts.markerMm ?? 30;
  const margin = opts.marginMm ?? 15;
  const left = margin;
  const right = paper.width - margin - size;
  const top = margin;
  const bottom = paper.height - margin - size;
  const origins: readonly Point2[] = [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
  const markers = origins.map((o, id) => ({
    id,
    cornersMm: [
      { x: o.x, y: o.y },
      { x: o.x + size, y: o.y },
      { x: o.x + size, y: o.y + size },
      { x: o.x, y: o.y + size },
    ] as const,
  }));
  const w = paper.width;
  const h = paper.height;
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(w)}mm" height="${num(h)}mm" viewBox="0 0 ${num(w)} ${num(h)}">`,
    `<rect x="0" y="0" width="${num(w)}" height="${num(h)}" fill="#fff"/>`,
    `<text x="${num(w / 2)}" y="${num(top + 8)}" font-size="5" text-anchor="middle" font-family="sans-serif">Measure Mode calibration sheet</text>`,
    ...origins.map((o, id) => markerSvg(id, o.x, o.y, size)),
    scaleBarSvg(w, bottom - 14),
    '</svg>',
  ].join('\n');
  return { svg, layout: { markers }, paperMm: { width: w, height: h }, scaleBarMm: SCALE_BAR_MM };
}
