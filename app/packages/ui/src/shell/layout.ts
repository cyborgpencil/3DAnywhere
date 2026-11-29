export const INNER_SCREEN_WIDTH = 752;
export const INNER_SCREEN_HEIGHT = 835;
export const FOLD_CREASE_X = 376;
export const TOP_RAIL_HEIGHT = 40;
export const RAIL_EDGE_INSET = 12;
export const RAIL_WIDTH = 64;
export const POPUP_LEFT = 84;
export const POPUP_WIDTH = 212;
export const SNAP_MENU_WIDTH = 262;
export const NUMPAD_RIGHT = 84;
export const NUMPAD_WIDTH = 206;
export const HINT_MAX_WIDTH = 440;

export type LayoutRect = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type ViewportSize = {
  readonly width: number;
  readonly height: number;
};

export type LayoutRegions = {
  readonly topRail: LayoutRect;
  readonly leftUpperRail: LayoutRect;
  readonly leftLowerRail: LayoutRect;
  readonly rightUpperRail: LayoutRect;
  readonly rightLowerRail: LayoutRect;
  readonly popup: LayoutRect;
  readonly snapMenu: LayoutRect;
  readonly numberPad: LayoutRect;
};

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Returns true when a rectangle spans across the vertical fold crease. */
export function intersectsFoldCrease(rect: LayoutRect, creaseX = FOLD_CREASE_X): boolean {
  return rect.x < creaseX && rect.x + rect.width > creaseX;
}

/** Computes the default M1 Thumb Rails layout regions for a given viewport. */
export function getDefaultLayoutRegions(viewport: ViewportSize): LayoutRegions {
  const upperTop = clampNumber(viewport.height - 573, TOP_RAIL_HEIGHT + 12, 262);
  const lowerTop = clampNumber(viewport.height - 407, upperTop + 168, 428);
  const popupTop = clampNumber(viewport.height - 425, TOP_RAIL_HEIGHT + 16, 410);
  const snapTop = clampNumber(viewport.height - 425, TOP_RAIL_HEIGHT + 16, 410);
  const rightX = Math.max(RAIL_EDGE_INSET, viewport.width - RAIL_EDGE_INSET - RAIL_WIDTH);
  const numpadX = Math.max(POPUP_LEFT, viewport.width - NUMPAD_RIGHT - NUMPAD_WIDTH);
  const numpadY = Math.max(TOP_RAIL_HEIGHT + 16, viewport.height - 193 - 12);

  return {
    topRail: { x: 0, y: 0, width: viewport.width, height: TOP_RAIL_HEIGHT },
    leftUpperRail: { x: RAIL_EDGE_INSET, y: upperTop, width: RAIL_WIDTH, height: 56 },
    leftLowerRail: { x: RAIL_EDGE_INSET, y: lowerTop, width: RAIL_WIDTH, height: 248 },
    rightUpperRail: { x: rightX, y: upperTop, width: RAIL_WIDTH, height: 156 },
    rightLowerRail: { x: rightX, y: lowerTop, width: RAIL_WIDTH, height: 248 },
    popup: { x: POPUP_LEFT, y: popupTop, width: POPUP_WIDTH, height: 360 },
    snapMenu: { x: POPUP_LEFT, y: snapTop, width: SNAP_MENU_WIDTH, height: 390 },
    numberPad: { x: numpadX, y: numpadY, width: NUMPAD_WIDTH, height: 193 },
  };
}

/** Clamps a dragged popup within the canvas bounds and keeps it off the inner-screen fold crease. */
export function clampPopupPosition(
  pos: { readonly x: number; readonly y: number },
  size: { readonly width: number; readonly height: number },
  viewport: ViewportSize,
): { readonly x: number; readonly y: number } {
  const minX = POPUP_LEFT;
  const maxX = Math.max(minX, viewport.width - RAIL_EDGE_INSET - RAIL_WIDTH - 8 - size.width);
  const minY = TOP_RAIL_HEIGHT + 8;
  const maxY = Math.max(minY, viewport.height - 12 - size.height);

  let nextX = clampNumber(pos.x, minX, maxX);
  const nextY = clampNumber(pos.y, minY, maxY);

  if (viewport.width <= 800 && intersectsFoldCrease({ x: nextX, y: nextY, ...size })) {
    const leftChoice = clampNumber(FOLD_CREASE_X - size.width - 8, minX, maxX);
    const rightChoice = clampNumber(FOLD_CREASE_X + 8, minX, maxX);
    const canRight = !intersectsFoldCrease({ x: rightChoice, y: nextY, ...size });
    const canLeft = !intersectsFoldCrease({ x: leftChoice, y: nextY, ...size });
    if (canLeft && canRight) {
      nextX =
        Math.abs(nextX - leftChoice) <= Math.abs(nextX - rightChoice) ? leftChoice : rightChoice;
    } else if (canLeft) {
      nextX = leftChoice;
    } else if (canRight) {
      nextX = rightChoice;
    }
  }

  return { x: Math.round(nextX), y: Math.round(nextY) };
}
