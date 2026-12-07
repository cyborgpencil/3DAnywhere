import {
  DESKTOP_MIN_WIDTH,
  RAIL_EDGE_INSET,
  RAIL_WIDTH,
  clampContextMenuPosition,
  computeCoarseContextMenuPosition,
  computeShellScale,
  getFoldCreaseZone,
  intersectsFoldCrease,
  type LayoutRect,
  type ViewportSize,
} from './layout';

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** SIZE and STR slider boxes, matching rails.css at desktop and inner-screen sizes. */
export function railSliderRects(viewport: ViewportSize): readonly LayoutRect[] {
  const desktop = viewport.width >= DESKTOP_MIN_WIDTH;
  const scale = desktop ? computeShellScale(viewport) : 1;
  const railInset = (desktop ? 8 : RAIL_EDGE_INSET) * scale;
  const railWidth = (desktop ? 74 : RAIL_WIDTH) * scale;
  const short = viewport.height <= 670;
  const top = short ? 344 : desktop ? 356 * scale : clampNumber(viewport.height * 0.44, 354, 376);
  const height = short
    ? 136
    : desktop
      ? 180 * scale
      : clampNumber(viewport.height * 0.22, 120, 210);
  const width = desktop ? 32 * scale : 26;
  const inset = railInset + railWidth + 6;
  return [
    { x: inset, y: top, width, height },
    { x: viewport.width - inset - width, y: top, width, height },
  ];
}

function overlaps(a: LayoutRect, b: LayoutRect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function staysOffCrease(
  x: number,
  y: number,
  size: { readonly width: number; readonly height: number },
  viewport: ViewportSize,
): boolean {
  const crease = getFoldCreaseZone(viewport);
  if (crease === null) return true;
  return !intersectsFoldCrease(
    { x, y, width: size.width, height: size.height },
    crease.x,
    crease.margin,
  );
}

/** Shifts a context menu off the SIZE and STR sliders without leaving the window. */
export function clearContextMenuOfSliders(
  pos: { readonly x: number; readonly y: number },
  size: { readonly width: number; readonly height: number },
  viewport: ViewportSize,
): { readonly x: number; readonly y: number } {
  const margin = 8;
  const gap = 8;
  const maxX = Math.max(margin, viewport.width - size.width - margin);
  const maxY = Math.max(margin, viewport.height - size.height - margin);
  let x = pos.x;
  let y = pos.y;
  for (const slider of railSliderRects(viewport)) {
    if (!overlaps({ x, y, width: size.width, height: size.height }, slider)) continue;
    const horizontal = [slider.x + slider.width + gap, slider.x - gap - size.width]
      .map((nextX) => clampNumber(nextX, margin, maxX))
      .filter(
        (nextX) =>
          !overlaps({ x: nextX, y, width: size.width, height: size.height }, slider) &&
          staysOffCrease(nextX, y, size, viewport),
      )
      .sort((a, b) => Math.abs(a - pos.x) - Math.abs(b - pos.x))[0];
    if (horizontal !== undefined) {
      x = horizontal;
      continue;
    }
    const vertical = [slider.y - gap - size.height, slider.y + slider.height + gap]
      .map((nextY) => clampNumber(nextY, margin, maxY))
      .find((nextY) => !overlaps({ x, y: nextY, width: size.width, height: size.height }, slider));
    if (vertical !== undefined) y = vertical;
  }
  return { x: Math.round(x), y: Math.round(y) };
}

/** Clamps a context menu into the window, then keeps it off both rail sliders. */
export function placeCanvasContextMenu(
  coarse: boolean,
  press: { readonly x: number; readonly y: number },
  coarseSize: { readonly width: number; readonly height: number },
  fineHeight: number,
  viewport: ViewportSize,
): { readonly x: number; readonly y: number } {
  const raw = coarse
    ? computeCoarseContextMenuPosition(press, coarseSize, viewport)
    : clampContextMenuPosition(press, { width: 220, height: fineHeight }, viewport);
  const scale = computeShellScale(viewport);
  const painted = coarse
    ? { width: coarseSize.width * scale, height: coarseSize.height * scale }
    : { width: 196 * scale, height: fineHeight * scale };
  return clearContextMenuOfSliders(raw, painted, viewport);
}
