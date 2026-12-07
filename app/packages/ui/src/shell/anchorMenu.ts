import {
  getFoldCreaseZone,
  intersectsFoldCrease,
  type LayoutRect,
  type ViewportSize,
} from './layout';

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Places a menu beside a toolbar control, on the side with more room, then keeps the
 * whole menu inside the window and off the inner-screen fold crease.
 */
export function anchorMenuBesideControl(
  control: LayoutRect,
  menu: { readonly width: number; readonly height: number },
  viewport: ViewportSize,
  gap = 8,
): { readonly x: number; readonly y: number } {
  const margin = 8;
  const maxX = Math.max(margin, viewport.width - menu.width - margin);
  const maxY = Math.max(margin, viewport.height - menu.height - margin);
  const spaceLeft = control.x - gap - margin;
  const spaceRight = viewport.width - (control.x + control.width + gap) - margin;
  const placeLeft = spaceLeft >= menu.width || spaceLeft >= spaceRight;
  let x = placeLeft ? control.x - gap - menu.width : control.x + control.width + gap;
  const y = control.y + (control.height - menu.height) / 2;
  x = clampNumber(x, margin, maxX);

  const crease = getFoldCreaseZone(viewport);
  if (
    crease !== null &&
    intersectsFoldCrease({ x, y, width: menu.width, height: menu.height }, crease.x, crease.margin)
  ) {
    const shifted = control.x >= crease.x ? crease.right : crease.left - menu.width;
    x = clampNumber(shifted, margin, maxX);
  }

  return {
    x: Math.round(x),
    y: Math.round(clampNumber(y, margin, maxY)),
  };
}
