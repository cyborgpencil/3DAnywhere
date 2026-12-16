import type { BearingGeometry } from './bearingDims';
import type { Rect, RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

// 7-segment bitmask [a(top), b(tr), c(br), d(bot), e(bl), f(tl), g(mid)]
const GLYPH_SEGMENTS: Readonly<Record<string, number>> = {
  '0': 0b0111111,
  '1': 0b0000110,
  '2': 0b1011011,
  '3': 0b1001111,
  '4': 0b1100110,
  '5': 0b1101101,
  '6': 0b1111101,
  '7': 0b0000111,
  '8': 0b1111111,
  '9': 0b1101111,
  '.': 0b10000000,
};

function digitRects(ch: string, ox: number, oy: number, w: number, h: number): Rect[] {
  const s = Math.min(0.42, w * 0.28);
  const g = 0.04;
  if (ch === '.') {
    return [{ x: r3(ox), y: r3(oy), w: r3(s * 1.15), h: r3(s * 1.15) }];
  }
  const mask = GLYPH_SEGMENTS[ch] ?? 0;
  const hw = r3(w - 2 * (s + g));
  const hx = r3(ox + s + g);
  const vH = r3((h - 3 * s - 4 * g) / 2);
  const vBotY = r3(oy + s + g);
  const midY = r3(oy + s + 2 * g + vH);
  const vTopY = r3(midY + s + g);
  const topY = r3(oy + h - s);
  const rects: Rect[] = [];
  if (mask & 0b0000001) rects.push({ x: hx, y: topY, w: hw, h: r3(s) });
  if (mask & 0b0000010) rects.push({ x: r3(ox + w - s), y: vTopY, w: r3(s), h: vH });
  if (mask & 0b0000100) rects.push({ x: r3(ox + w - s), y: vBotY, w: r3(s), h: vH });
  if (mask & 0b0001000) rects.push({ x: hx, y: r3(oy), w: hw, h: r3(s) });
  if (mask & 0b0010000) rects.push({ x: r3(ox), y: vBotY, w: r3(s), h: vH });
  if (mask & 0b0100000) rects.push({ x: r3(ox), y: vTopY, w: r3(s), h: vH });
  if (mask & 0b1000000) rects.push({ x: hx, y: midY, w: hw, h: r3(s) });
  return rects;
}

/** Cuts debossed ease-gap text (e.g. `0.25`) into the outer cylindrical rim (`+X` side, z centered). */
export function emitBearingRimEngrave(
  b: RuggedPlanBuilder,
  geo: BearingGeometry,
  bodyKey: string,
): void {
  const label = geo.dims.easeGap.toFixed(2);
  const charH = r3(Math.min(3.4, geo.dims.width * 0.48, geo.rOuter * 0.36));
  const charW = r3(charH * 0.56);
  const dotW = r3(charH * 0.28);
  const gapW = r3(charH * 0.24);
  const widths = Array.from({ length: label.length }, (_, i) => (label[i] === '.' ? dotW : charW));
  const totalW = widths.reduce((a, x) => a + x, 0) + gapW * Math.max(0, widths.length - 1);

  const rects: Rect[] = [];
  let cursor = -totalW / 2;
  const oy = r3(geo.zMid - charH / 2);
  for (let i = 0; i < label.length; i += 1) {
    const ch = label[i] ?? '0';
    const w = widths[i] ?? charW;
    rects.push(...digitRects(ch, cursor, oy, w, charH));
    cursor += w + gapW;
  }

  // Tangent plane just outside outer radius (+X): xAxis = +Y (circumferential), normal = +X (cut negative = inward -X).
  const cutPlaneId = b.customPlane('Engrave Rim Plane', {
    originMm: { x: r3(geo.rOuter + 0.15), y: 0, z: 0 },
    xAxis: { x: 0, y: 1, z: 0 },
    normal: { x: 1, y: 0, z: 0 },
  });
  b.step({
    body: bodyKey,
    name: 'Engrave Ease Gap',
    op: 'cut',
    base: 'YZ',
    planeId: cutPlaneId,
    distance: 0.5,
    direction: 'negative',
    rects,
  });
}
