import {
  BOTTOM_CLEARANCE,
  RAIL_EDGE_INSET,
  RAIL_WIDTH,
  TOP_CLEAR_Y,
  computeShellScale,
} from '../shell/layout';

export type ViewCubeFaceId = 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right';
export type ViewCubeCorner = 'bottom-right' | 'top-right' | 'bottom-left' | 'top-left';
export type CardPosition = { readonly x: number; readonly y: number };
export type ViewportSize = { readonly width: number; readonly height: number };

/** Default corner for the view-cube cluster (change this single constant to move the cube). */
export const VIEW_CUBE_CORNER: ViewCubeCorner = 'bottom-right';

/** Movement (CSS px) before a cube press becomes an orbit drag instead of a tap. */
export const CUBE_DRAG_THRESHOLD_PX = 4;
/** Side of the 3D cube scene (matches main-ui-inner-v2 and desk-01 frames). */
export const CUBE_SCENE_PX = 84;
/** Top-left offset of the cube inside the card. */
export const CUBE_ORIGIN_IN_CARD: CardPosition = { x: 95, y: 62 };
/** Diameter of the primary round fan buttons. */
export const FAN_BUTTON_SIZE_PX = 40;
/** Diameter of the smaller roll button at the upper right of the fan. */
export const FAN_ROLL_SIZE_PX = 36;
/** Full card size enclosing the 84 px cube and the 6-button fan arc. */
export const CARD_SIZE = {
  width: 214,
  height: 154,
} as const;
/** Keeps the card this far inside the window edges. */
export const CARD_EDGE_MARGIN_PX = 4;
/** First x right of the left thumb rail (inset + rail width + a small gap). */
const LEFT_RAIL_CLEAR_X = RAIL_EDGE_INSET + RAIL_WIDTH + CARD_EDGE_MARGIN_PX;

export type FanSlotId = 'look-at' | 'home' | 'fit' | 'zoom-in' | 'iso' | 'roll-right';

export type FanSlot = {
  readonly id: FanSlotId;
  readonly x: number;
  readonly y: number;
  readonly sizePx: number;
};

/**
 * Single arc of six round buttons up and left of the cube in frame order:
 * look-at, home, fit, zoom, iso, roll.
 */
export const VIEW_CUBE_FAN_SLOTS: readonly FanSlot[] = [
  { id: 'look-at', x: 2, y: 78, sizePx: FAN_BUTTON_SIZE_PX },
  { id: 'home', x: 42, y: 96, sizePx: FAN_BUTTON_SIZE_PX },
  { id: 'fit', x: 56, y: 42, sizePx: FAN_BUTTON_SIZE_PX },
  { id: 'zoom-in', x: 90, y: 12, sizePx: FAN_BUTTON_SIZE_PX },
  { id: 'iso', x: 140, y: 4, sizePx: FAN_BUTTON_SIZE_PX },
  { id: 'roll-right', x: 176, y: 30, sizePx: FAN_ROLL_SIZE_PX },
];

/** Places the card in the configured corner (`VIEW_CUBE_CORNER`), clear of rails and bottom tabs. */
export function getViewCubeLayout(
  viewport: ViewportSize,
  corner: ViewCubeCorner = VIEW_CUBE_CORNER,
): {
  readonly cubeX: number;
  readonly cubeY: number;
} {
  const scale = computeShellScale(viewport);
  const isDesktop = viewport.width >= 1000;
  const inset = (isDesktop ? 8 : RAIL_EDGE_INSET) * scale;
  const railWidth = (isDesktop ? 74 : RAIL_WIDTH) * scale;
  const bottomClear = (isDesktop ? 52 : BOTTOM_CLEARANCE) * scale;
  const pullClear = isDesktop ? 44 * scale : 22;
  const rightRailLeft = Math.max(inset, viewport.width - inset - railWidth);
  const leftRailRight = inset + railWidth;
  const isRight = corner === 'bottom-right' || corner === 'top-right';
  const isBottom = corner === 'bottom-right' || corner === 'bottom-left';
  const extraW = CARD_SIZE.width * (scale - 1);
  const extraH = CARD_SIZE.height * (scale - 1);
  const preferred = {
    x: isRight ? rightRailLeft - pullClear - CARD_SIZE.width : leftRailRight + pullClear + extraW,
    y: isBottom
      ? viewport.height - bottomClear - CARD_SIZE.height - 8 * scale
      : TOP_CLEAR_Y * scale + CARD_EDGE_MARGIN_PX + extraH,
  };
  const clamped = clampCardPosition(preferred, viewport);
  return { cubeX: clamped.x, cubeY: clamped.y };
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Keeps the whole card inside the window, below the status pill and clear of bottom tabs. */
export function clampCardPosition(pos: CardPosition, viewport: ViewportSize): CardPosition {
  const scale = computeShellScale(viewport);
  const extraW = CARD_SIZE.width * (scale - 1);
  const extraH = CARD_SIZE.height * (scale - 1);
  const isDesktop = viewport.width >= 1000;
  const leftClear = isDesktop ? (8 + 74) * scale + CARD_EDGE_MARGIN_PX : LEFT_RAIL_CLEAR_X;
  const bottomClear = isDesktop ? 52 * scale : BOTTOM_CLEARANCE;
  const maxX = Math.max(0, viewport.width - CARD_EDGE_MARGIN_PX - CARD_SIZE.width);
  const minX = Math.min(leftClear + extraW, maxX);
  const maxYRoom = Math.max(
    0,
    viewport.height - Math.max(CARD_EDGE_MARGIN_PX, bottomClear) - CARD_SIZE.height,
  );
  const minY = Math.min(TOP_CLEAR_Y * scale + CARD_EDGE_MARGIN_PX + extraH, maxYRoom);
  const maxY = Math.max(minY, maxYRoom);
  const x = Number.isFinite(pos.x) ? pos.x : minX;
  const y = Number.isFinite(pos.y) ? pos.y : minY;
  return {
    x: Math.round(clampNumber(x, minX, maxX)),
    y: Math.round(clampNumber(y, minY, maxY)),
  };
}

/** True once a press has travelled far enough to orbit. */
export function exceedsCubeDragThreshold(origin: CardPosition, point: CardPosition): boolean {
  return Math.hypot(point.x - origin.x, point.y - origin.y) >= CUBE_DRAG_THRESHOLD_PX;
}

export function px(value: number): string {
  return `${String(value)}px`;
}
