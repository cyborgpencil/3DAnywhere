export const INNER_SCREEN_WIDTH = 752;
export const INNER_SCREEN_HEIGHT = 835;
export const FOLD_CREASE_X = 376;
export const TOP_CLEAR_Y = 48;
export const BOTTOM_TABS_HEIGHT = 40;
export const BOTTOM_CLEARANCE = 56;
export const RAIL_EDGE_INSET = 10;
export const RAIL_WIDTH = 68;
export const POPUP_LEFT = 86;
export const POPUP_WIDTH = 248;
export const SNAP_MENU_WIDTH = 262;
export const NUMPAD_RIGHT = 118;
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
  readonly leftRail: LayoutRect;
  readonly rightRail: LayoutRect;
  readonly bottomTabs: LayoutRect;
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

/** Computes the default main UI v2 layout regions for a given viewport. */
export function getDefaultLayoutRegions(viewport: ViewportSize): LayoutRegions {
  const railHeight = Math.max(120, viewport.height - 12 - BOTTOM_CLEARANCE);
  const rightX = Math.max(RAIL_EDGE_INSET, viewport.width - RAIL_EDGE_INSET - RAIL_WIDTH);
  const popupTop = clampNumber(viewport.height <= 680 ? 60 : 88, TOP_CLEAR_Y + 8, 96);
  const snapTop = clampNumber(viewport.height - 460, TOP_CLEAR_Y + 8, 300);
  const numpadRight = viewport.width >= 1000 ? 126 : NUMPAD_RIGHT;
  const numpadX = Math.max(POPUP_LEFT, viewport.width - numpadRight - NUMPAD_WIDTH);
  const numpadBottom = clampNumber(Math.round(viewport.height * 0.42), 292, 326);
  const numpadY = Math.max(TOP_CLEAR_Y + 8, viewport.height - numpadBottom - 226);

  return {
    leftRail: { x: RAIL_EDGE_INSET, y: 12, width: RAIL_WIDTH, height: railHeight },
    rightRail: { x: rightX, y: 12, width: RAIL_WIDTH, height: railHeight },
    bottomTabs: {
      x: RAIL_EDGE_INSET,
      y: Math.max(12, viewport.height - BOTTOM_TABS_HEIGHT - 8),
      width: Math.max(0, viewport.width - RAIL_EDGE_INSET * 2),
      height: BOTTOM_TABS_HEIGHT,
    },
    popup: { x: POPUP_LEFT, y: popupTop, width: POPUP_WIDTH, height: 360 },
    snapMenu: { x: POPUP_LEFT, y: snapTop, width: SNAP_MENU_WIDTH, height: 390 },
    numberPad: { x: numpadX, y: numpadY, width: NUMPAD_WIDTH, height: 226 },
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
  const minY = TOP_CLEAR_Y + 4;
  const maxY = Math.max(minY, viewport.height - BOTTOM_CLEARANCE - size.height);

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
