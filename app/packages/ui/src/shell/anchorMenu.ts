import { CARD_SIZE, getViewCubeLayout } from '../view-cube/viewCubeLayout';
import {
  computeShellScale,
  getFoldCreaseZone,
  intersectsFoldCrease,
  type LayoutRect,
  type ViewportSize,
} from './layout';

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function rectsOverlap(a: LayoutRect, b: LayoutRect, gap: number): boolean {
  return (
    a.x < b.x + b.width + gap &&
    a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap &&
    a.y + a.height + gap > b.y
  );
}

/** Visual view-cube card, including the desktop scale that grows up and left from its corner. */
function viewCubeRect(viewport: ViewportSize): LayoutRect {
  const { cubeX, cubeY } = getViewCubeLayout(viewport);
  const scale = computeShellScale(viewport);
  return {
    x: cubeX - CARD_SIZE.width * (scale - 1),
    y: cubeY - CARD_SIZE.height * (scale - 1),
    width: CARD_SIZE.width * scale,
    height: CARD_SIZE.height * scale,
  };
}

function clearOfViewCube(
  x: number,
  y: number,
  menu: { readonly width: number; readonly height: number },
  viewport: ViewportSize,
  gap: number,
  margin: number,
  maxY: number,
): number {
  const cube = viewCubeRect(viewport);
  if (!rectsOverlap({ x, y, width: menu.width, height: menu.height }, cube, gap)) {
    return y;
  }
  const above = cube.y - gap - menu.height;
  return above >= margin ? clampNumber(above, margin, maxY) : y;
}

/**
 * Places a menu beside a toolbar control, on the side with more room, then keeps the
 * whole menu inside the window, off the view cube, and off the inner-screen fold crease.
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
  const yClear = clearOfViewCube(
    x,
    clampNumber(y, margin, maxY),
    menu,
    viewport,
    gap,
    margin,
    maxY,
  );

  const crease = getFoldCreaseZone(viewport);
  if (
    crease !== null &&
    intersectsFoldCrease(
      { x, y: yClear, width: menu.width, height: menu.height },
      crease.x,
      crease.margin,
    )
  ) {
    const shifted = control.x >= crease.x ? crease.right : crease.left - menu.width;
    x = clampNumber(shifted, margin, maxX);
  }

  return {
    x: Math.round(x),
    y: Math.round(yClear),
  };
}
