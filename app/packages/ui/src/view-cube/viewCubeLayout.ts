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
/** Minimum touch target for the handle and satellite buttons. */
export const TOUCH_TARGET_PX = 44;
/** Side of the 3D cube scene. */
export const CUBE_SCENE_PX = 52;
/** Distance from the cube centre to each satellite button centre. */
export const SATELLITE_RING_RADIUS_PX = 56;
/** Square area that holds the cube and the satellite ring. */
export const RING_BOX_PX = 2 * (SATELLITE_RING_RADIUS_PX + TOUCH_TARGET_PX / 2);
/** Diameter of each round fan button. */
export const FAN_BUTTON_SIZE_PX = 36;
/** Top-left offset of the satellite ring box inside the card. */
export const RING_ORIGIN: CardPosition = { x: 112, y: 100 };
/** Top-left offset of the 44 px drag handle inside the card. */
export const HANDLE_POS: CardPosition = { x: 0, y: 212 };
/** Cube center inside the card. */
export const CUBE_CENTER_IN_CARD: CardPosition = {
  x: RING_ORIGIN.x + RING_BOX_PX / 2,
  y: RING_ORIGIN.y + RING_BOX_PX / 2,
};
/** Full card size enclosing the cube, 6 satellites, 10-button fan, and drag handle. */
export const CARD_SIZE = {
  width: 268,
  height: 256,
} as const;
/** Keeps the card this far inside the window edges. */
export const CARD_EDGE_MARGIN_PX = 4;
/** First x right of the left thumb rail (inset + rail width + a small gap). */
const LEFT_RAIL_CLEAR_X = RAIL_EDGE_INSET + RAIL_WIDTH + CARD_EDGE_MARGIN_PX;

/** localStorage key for the card position (UI preference only, never in project files). */
export const VIEW_CUBE_POSITION_KEY = '3da.viewCube.cardPosition.v1';

export type FanSlotId =
  | 'look-at'
  | 'home'
  | 'fit'
  | 'zoom-in'
  | 'projection'
  | 'roll-right'
  | 'pan'
  | 'iso'
  | 'zoom-out'
  | 'roll-left';

export type FanSlot = {
  readonly id: FanSlotId;
  readonly angleDeg: number;
  readonly radiusPx: number;
};

/**
 * Two-arc fan up and left of the cube: primary arc (R=104) matches main-ui-inner-v2, outer arc
 * (R=148) keeps every legacy view command one tap away without overlapping satellites or handle.
 */
export const VIEW_CUBE_FAN_SLOTS: readonly FanSlot[] = [
  { id: 'look-at', angleDeg: 162, radiusPx: 104 },
  { id: 'home', angleDeg: 187, radiusPx: 104 },
  { id: 'fit', angleDeg: 212, radiusPx: 104 },
  { id: 'zoom-in', angleDeg: 237, radiusPx: 104 },
  { id: 'projection', angleDeg: 262, radiusPx: 104 },
  { id: 'roll-right', angleDeg: 287, radiusPx: 104 },
  { id: 'pan', angleDeg: 178, radiusPx: 148 },
  { id: 'iso', angleDeg: 204, radiusPx: 148 },
  { id: 'zoom-out', angleDeg: 230, radiusPx: 148 },
  { id: 'roll-left', angleDeg: 256, radiusPx: 148 },
];

/** Top-left CSS position of a fan button inside the card for a given angle and radius. */
export function fanButtonPosition(angleDeg: number, radiusPx: number): CardPosition {
  const rad = (angleDeg * Math.PI) / 180;
  const cx = CUBE_CENTER_IN_CARD.x + radiusPx * Math.cos(rad);
  const cy = CUBE_CENTER_IN_CARD.y + radiusPx * Math.sin(rad);
  return {
    x: Math.round((cx - FAN_BUTTON_SIZE_PX / 2) * 10) / 10,
    y: Math.round((cy - FAN_BUTTON_SIZE_PX / 2) * 10) / 10,
  };
}

/**
 * Satellite ring order, clockwise from straight up. It follows the cube's fixed iso look (Front
 * and Left faces toward the viewer), so each button sits on the side its face points to.
 */
export const SATELLITE_FACES: readonly {
  readonly id: ViewCubeFaceId;
  readonly label: string;
  readonly short: string;
}[] = [
  { id: 'top', label: 'Top', short: 'TOP' },
  { id: 'right', label: 'Right', short: 'RGT' },
  { id: 'front', label: 'Front', short: 'FRT' },
  { id: 'bottom', label: 'Bottom', short: 'BOT' },
  { id: 'left', label: 'Left', short: 'LFT' },
  { id: 'back', label: 'Back', short: 'BCK' },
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
  const pullClear = isDesktop ? 44 * scale : 18;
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

/**
 * Keeps the whole card inside the window, below the top pill and clear of bottom tabs when room
 * allows (after a resize, fold, or stale save).
 */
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

/** Centre offset of satellite slot `index` from the cube centre (slot 0 is straight up). */
export function satelliteOffset(index: number): CardPosition {
  const angle = ((-90 + index * 60) * Math.PI) / 180;
  return {
    x: Math.round(SATELLITE_RING_RADIUS_PX * Math.cos(angle) * 10) / 10,
    y: Math.round(SATELLITE_RING_RADIUS_PX * Math.sin(angle) * 10) / 10,
  };
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Reads the saved card position, or null when missing or malformed. */
export function loadCardPosition(
  storage: StorageLike | null = defaultStorage(),
): CardPosition | null {
  if (storage === null) return null;
  try {
    const raw = storage.getItem(VIEW_CUBE_POSITION_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const { x, y } = parsed as { x?: unknown; y?: unknown };
    if (
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      !Number.isFinite(x) ||
      !Number.isFinite(y)
    ) {
      return null;
    }
    return { x, y };
  } catch {
    return null;
  }
}

/** Saves the card position; storage errors (private mode, quota) are ignored. */
export function saveCardPosition(
  pos: CardPosition,
  storage: StorageLike | null = defaultStorage(),
): void {
  if (storage === null) return;
  try {
    storage.setItem(
      VIEW_CUBE_POSITION_KEY,
      JSON.stringify({ x: Math.round(pos.x), y: Math.round(pos.y) }),
    );
  } catch {
    // A position that cannot be saved just resets next launch.
  }
}

export function px(value: number): string {
  return `${String(value)}px`;
}
