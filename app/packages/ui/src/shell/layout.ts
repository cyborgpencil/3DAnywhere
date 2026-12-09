export const INNER_SCREEN_WIDTH = 752;
export const INNER_SCREEN_HEIGHT = 835;
export const FOLD_CREASE_X = 376;
export const FOLD_CREASE_MARGIN = 8;
export const DESKTOP_MIN_WIDTH = 1000;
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

export type FoldCreaseZone = {
  readonly x: number;
  readonly margin: number;
  readonly left: number;
  readonly right: number;
};

export type SelectionBarBounds = {
  readonly top: number;
  readonly right: number;
  readonly minLeft: number;
  readonly maxWidth: number;
};

export type LayoutRegions = {
  readonly leftRail: LayoutRect;
  readonly rightRail: LayoutRect;
  readonly bottomTabs: LayoutRect;
  readonly popup: LayoutRect;
  readonly snapMenu: LayoutRect;
  readonly numberPad: LayoutRect;
};

export type TooltipPlacement = 'left' | 'right' | 'top' | 'bottom';

export const COARSE_MENU_OFFSET_Y = 56;
export const FOLD_BREAKPOINT_WIDTH = 1000;

export type CoarseContextMenuPlacement = 'above' | 'below';

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Auto-adjusts desktop shell scale above 1600x960 so UI stays legible at 2560x1600. */
export function computeShellScale(viewport: ViewportSize): number {
  if (viewport.width <= 1600 || viewport.height <= 960) {
    return 1;
  }
  const raw = Math.min(viewport.width / 1600, viewport.height / 960);
  return Math.round(clampNumber(raw, 1, 1.5) * 100) / 100;
}

/** Clamps a floating context menu inside the window with an 8 px edge margin. */
export function clampContextMenuPosition(
  pos: { readonly x: number; readonly y: number },
  size: { readonly width: number; readonly height: number },
  viewport: ViewportSize,
): { readonly x: number; readonly y: number } {
  const margin = 8;
  const maxX = Math.max(margin, viewport.width - size.width - margin);
  const maxY = Math.max(margin, viewport.height - size.height - margin);
  return {
    x: Math.round(clampNumber(pos.x, margin, maxX)),
    y: Math.round(clampNumber(pos.y, margin, maxY)),
  };
}

/**
 * Left edge for a coarse-pointer menu of `width` centred on `pressX`: 8 px clear of both side
 * rails and the window, and (< 1000 px wide) wholly inside the press half of the fold crease.
 */
export function computeCoarseMenuLeft(
  pressX: number,
  width: number,
  viewportWidth: number,
): number {
  const margin = 8;
  const railEndX = RAIL_EDGE_INSET + RAIL_WIDTH;
  const leftBound = railEndX + margin;
  const rightBound = viewportWidth - railEndX - margin;
  const windowMaxX = Math.max(margin, viewportWidth - width - margin);
  const desiredX = pressX - width / 2;

  let minX = Math.min(windowMaxX, leftBound);
  let maxX = Math.max(minX, Math.min(windowMaxX, rightBound - width));

  if (viewportWidth < FOLD_BREAKPOINT_WIDTH) {
    const creaseX = viewportWidth / 2;
    if (pressX < creaseX) {
      const halfMax = Math.min(windowMaxX, creaseX - margin - width);
      minX = Math.min(leftBound, Math.max(margin, halfMax));
      maxX = Math.max(minX, halfMax);
    } else {
      const halfMin = Math.min(windowMaxX, creaseX + margin);
      minX = halfMin;
      maxX = Math.max(minX, Math.min(windowMaxX, rightBound - width));
    }
  }

  return Math.round(clampNumber(desiredX, minX, maxX));
}

/**
 * Places a coarse-pointer (touch/pen) context menu 56 px above the press point (or 56 px below
 * when there is no room above), centred horizontally, clamped inside the press half of the fold
 * crease (< 1000 px wide), 8 px clear of both side rails (78 px) and the window edges.
 */
export function computeCoarseContextMenuPosition(
  press: { readonly x: number; readonly y: number },
  size: { readonly width: number; readonly height: number },
  viewport: ViewportSize,
): { readonly x: number; readonly y: number; readonly placement: CoarseContextMenuPlacement } {
  const margin = 8;
  const x = computeCoarseMenuLeft(press.x, size.width, viewport.width);
  const maxY = Math.max(margin, viewport.height - size.height - margin);
  const aboveY = press.y - COARSE_MENU_OFFSET_Y - size.height;
  if (aboveY >= margin) {
    return { x, y: Math.round(clampNumber(aboveY, margin, maxY)), placement: 'above' };
  }
  const belowY = press.y + COARSE_MENU_OFFSET_Y;
  return { x, y: Math.round(clampNumber(belowY, margin, maxY)), placement: 'below' };
}

/** Places a desktop tooltip beside rail buttons or above/below other controls within the window. */
export function computeTooltipPosition(
  anchor: LayoutRect,
  size: { readonly width: number; readonly height: number },
  viewport: ViewportSize,
): { readonly x: number; readonly y: number; readonly placement: TooltipPlacement } {
  const gap = 8;
  const margin = 8;
  let placement: TooltipPlacement = 'top';
  let x = anchor.x + (anchor.width - size.width) / 2;
  let y = anchor.y - size.height - gap;

  if (anchor.x > viewport.width - 140) {
    placement = 'left';
    x = anchor.x - size.width - gap;
    y = anchor.y + (anchor.height - size.height) / 2;
  } else if (anchor.x + anchor.width < 140) {
    placement = 'right';
    x = anchor.x + anchor.width + gap;
    y = anchor.y + (anchor.height - size.height) / 2;
  } else if (anchor.y > viewport.height - 260) {
    placement = 'top';
  } else if (anchor.y < size.height + 16) {
    placement = 'bottom';
    y = anchor.y + anchor.height + gap;
  }

  const maxX = Math.max(margin, viewport.width - size.width - margin);
  const maxY = Math.max(margin, viewport.height - size.height - margin);
  return {
    x: Math.round(clampNumber(x, margin, maxX)),
    y: Math.round(clampNumber(y, margin, maxY)),
    placement,
  };
}

/** Returns the fold crease x-coordinate for inner-screen viewports (< 1000 px), or null on desktop. */
export function getFoldCreaseX(viewport: ViewportSize): number | null {
  return viewport.width < DESKTOP_MIN_WIDTH ? viewport.width / 2 : null;
}

/** Returns the fold crease x and ±margin exclusion band for inner-screen viewports, or null on desktop. */
export function getFoldCreaseZone(
  viewport: ViewportSize,
  margin = FOLD_CREASE_MARGIN,
): FoldCreaseZone | null {
  const x = getFoldCreaseX(viewport);
  if (x === null) {
    return null;
  }
  return {
    x,
    margin,
    left: x - margin,
    right: x + margin,
  };
}

/** Returns inner-screen placement bounds for the Part-mode selection bar right of the fold crease, or null on desktop. */
export function getInnerSelectionBarBounds(viewport: ViewportSize): SelectionBarBounds | null {
  const crease = getFoldCreaseZone(viewport);
  if (crease === null) {
    return null;
  }
  const right = viewport.width - (RAIL_EDGE_INSET + RAIL_WIDTH + 8);
  return {
    top: 52,
    right,
    minLeft: crease.right,
    maxWidth: Math.max(0, right - crease.right),
  };
}

/** Returns true when a rectangle spans across the vertical fold crease (plus optional margin). */
export function intersectsFoldCrease(
  rect: LayoutRect,
  creaseX: number | null = FOLD_CREASE_X,
  margin = 0,
): boolean {
  if (creaseX === null) {
    return false;
  }
  return rect.x < creaseX + margin && rect.x + rect.width > creaseX - margin;
}

/** Computes the default main UI v2 layout regions for a given viewport. */
export function getDefaultLayoutRegions(viewport: ViewportSize): LayoutRegions {
  const scale = computeShellScale(viewport);
  const railInset = Math.round((viewport.width >= 1000 ? 8 : RAIL_EDGE_INSET) * scale);
  const railWidth = Math.round((viewport.width >= 1000 ? 74 : RAIL_WIDTH) * scale);
  const bottomTabsHeight = Math.round((viewport.width >= 1000 ? 38 : BOTTOM_TABS_HEIGHT) * scale);
  const bottomClear = Math.round((viewport.width >= 1000 ? 52 : BOTTOM_CLEARANCE) * scale);
  const popupLeft = Math.round((viewport.width >= 1000 ? 90 : POPUP_LEFT) * scale);
  const popupWidth = Math.round((viewport.width >= 1000 ? 264 : POPUP_WIDTH) * scale);
  const railHeight = Math.max(120, viewport.height - 12 - bottomClear);
  const rightX = Math.max(railInset, viewport.width - railInset - railWidth);
  const popupTop = clampNumber(
    viewport.height <= 680 ? 52 : Math.round((viewport.width >= 1000 ? 62 : 88) * scale),
    TOP_CLEAR_Y + 4,
    Math.round(96 * scale),
  );
  const snapHeight = 390;
  const snapX = Math.max(popupLeft, rightX - 8 - SNAP_MENU_WIDTH);
  const snapY = clampNumber(
    (viewport.height - snapHeight) / 2,
    TOP_CLEAR_Y + 8,
    Math.max(TOP_CLEAR_Y + 8, viewport.height - bottomClear - snapHeight),
  );
  const numpadWidth = Math.round(NUMPAD_WIDTH * scale);
  const numpadHeight = Math.round(226 * scale);
  const numpadRight = Math.round((viewport.width >= 1000 ? 126 : NUMPAD_RIGHT) * scale);
  const numpadX = Math.max(popupLeft, viewport.width - numpadRight - numpadWidth);
  const numpadBottom = Math.round(326 * scale);
  const numpadY = Math.max(TOP_CLEAR_Y + 8, viewport.height - numpadBottom - numpadHeight);

  return {
    leftRail: { x: railInset, y: 12, width: railWidth, height: railHeight },
    rightRail: { x: rightX, y: 12, width: railWidth, height: railHeight },
    bottomTabs: {
      x: railInset,
      y: Math.max(12, viewport.height - bottomTabsHeight - 8),
      width: Math.max(0, viewport.width - railInset * 2),
      height: bottomTabsHeight,
    },
    popup: { x: popupLeft, y: popupTop, width: popupWidth, height: Math.round(300 * scale) },
    snapMenu: { x: snapX, y: snapY, width: SNAP_MENU_WIDTH, height: snapHeight },
    numberPad: { x: numpadX, y: numpadY, width: numpadWidth, height: numpadHeight },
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

  const crease = getFoldCreaseZone(viewport);
  if (
    crease !== null &&
    intersectsFoldCrease({ x: nextX, y: nextY, ...size }, crease.x, crease.margin)
  ) {
    const leftChoice = clampNumber(crease.left - size.width, minX, maxX);
    const rightChoice = clampNumber(crease.right, minX, maxX);
    const canRight = !intersectsFoldCrease(
      { x: rightChoice, y: nextY, ...size },
      crease.x,
      crease.margin,
    );
    const canLeft = !intersectsFoldCrease(
      { x: leftChoice, y: nextY, ...size },
      crease.x,
      crease.margin,
    );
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

/** Computes the expected bounding box of the blocked-move auto-fix prompt across viewports. */
export function getBlockedMovePromptRect(viewport: ViewportSize): LayoutRect {
  const scale = computeShellScale(viewport);
  if (viewport.width >= 1000) {
    const width = Math.round(316 * scale);
    const height = Math.round(108 * scale);
    const bottomClear = Math.round((52 + 4) * scale);
    return {
      x: Math.round((viewport.width - width) / 2),
      y: Math.max(TOP_CLEAR_Y + 8, viewport.height - bottomClear - height),
      width,
      height,
    };
  }
  const width = Math.min(280, Math.max(0, viewport.width - 172));
  const height = 108;
  return {
    x: POPUP_LEFT,
    y: Math.max(TOP_CLEAR_Y + 8, viewport.height - BOTTOM_CLEARANCE - height),
    width,
    height,
  };
}

/** Clamps a floating Outliner row action menu inside the safe viewport area (clear of top bar, tabs, and crease). */
export function computeOutlinerMenuCoords(
  anchorRect: {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
  },
  menuSize: { readonly width: number; readonly height: number },
): { readonly left: number; readonly top: number } {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const width = Math.max(menuSize.width, 168);
  const minTop = TOP_CLEAR_Y + 4;
  const maxBottom = Math.max(minTop + 80, vh - BOTTOM_CLEARANCE);
  const height = Math.min(Math.max(menuSize.height, 40), maxBottom - minTop);
  const minLeft = vw > 0 && vw < DESKTOP_MIN_WIDTH ? Math.floor(vw / 2) + 8 : 8;
  const maxLeft = Math.max(minLeft, vw - width - 8);
  const rawLeft =
    vw >= DESKTOP_MIN_WIDTH && anchorRect.left - width - 8 >= 8
      ? anchorRect.left - width - 8
      : anchorRect.right - width;
  const left = Math.max(minLeft, Math.min(rawLeft, maxLeft));
  const fitsBelow = anchorRect.bottom + height + 8 <= maxBottom;
  const rawTop = fitsBelow ? anchorRect.bottom + 4 : anchorRect.top - height - 4;
  const maxTop = Math.max(minTop, maxBottom - height);
  const top = Math.max(minTop, Math.min(rawTop, maxTop));
  return { left, top };
}
