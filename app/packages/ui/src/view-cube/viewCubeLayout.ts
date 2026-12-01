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
/** SVG viewport side enclosing the 72 px-edge cube (half-edge 36 px) in any orientation. */
export const CUBE_SCENE_PX = 128;
/** Top-left offset of the 128 px cube SVG inside the card (cube centered at x=140, y=158). */
export const CUBE_ORIGIN_IN_CARD: CardPosition = { x: 76, y: 94 };
/** Diameter of the primary round fan buttons. */
export const FAN_BUTTON_SIZE_PX = 40;
/** Full card size enclosing the 128 px cube SVG (72 px edge) and the redesigned fan arc. */
export const CARD_SIZE = {
  width: 226,
  height: 222,
} as const;
/** Keeps the card this far inside the window edges. */
export const CARD_EDGE_MARGIN_PX = 4;
/** First x right of the left rail (inset + rail width + a small gap). */
const LEFT_RAIL_CLEAR_X = RAIL_EDGE_INSET + RAIL_WIDTH + CARD_EDGE_MARGIN_PX;

export type FanSlotId = 'look-at' | 'fit' | 'roll-left' | 'roll-right';

export type FanSlot = {
  readonly id: FanSlotId;
  readonly x: number;
  readonly y: number;
  readonly sizePx: number;
};

export type ProjectionSlot = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/** Two-segment Ortho | Persp toggle sitting above the cube and roll buttons. */
export const VIEW_CUBE_PROJECTION_SLOT: ProjectionSlot = {
  x: 82,
  y: 0,
  width: 118,
  height: 36,
};

/**
 * Single arc of four round buttons around the top-left of the cube in frame order:
 * Look at…, Fit, 90° CCW, 90° CW (below the Ortho | Persp toggle).
 */
export const VIEW_CUBE_FAN_SLOTS: readonly FanSlot[] = [
  { id: 'look-at', x: 22, y: 158, sizePx: FAN_BUTTON_SIZE_PX },
  { id: 'fit', x: 2, y: 96, sizePx: FAN_BUTTON_SIZE_PX },
  { id: 'roll-left', x: 36, y: 44, sizePx: FAN_BUTTON_SIZE_PX },
  { id: 'roll-right', x: 184, y: 44, sizePx: FAN_BUTTON_SIZE_PX },
];

/** Places the card in the configured corner (`VIEW_CUBE_CORNER`), clear of rails, sliders, and bottom tabs. */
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
  const bottomGap = isDesktop ? 8 * scale : 0;
  const rightRailLeft = Math.max(inset, viewport.width - inset - railWidth);
  const leftRailRight = inset + railWidth;
  const isRight = corner === 'bottom-right' || corner === 'top-right';
  const isBottom = corner === 'bottom-right' || corner === 'bottom-left';
  const extraW = CARD_SIZE.width * (scale - 1);
  const extraH = CARD_SIZE.height * (scale - 1);
  const preferred = {
    x: isRight ? rightRailLeft - pullClear - CARD_SIZE.width : leftRailRight + pullClear + extraW,
    y: isBottom
      ? viewport.height - bottomClear - CARD_SIZE.height - bottomGap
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
