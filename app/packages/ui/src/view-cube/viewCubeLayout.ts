import { BOTTOM_CLEARANCE, RAIL_EDGE_INSET, RAIL_WIDTH, TOP_CLEAR_Y } from '../shell/layout';

export type ViewCubeFaceId = 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right';
export type CardPosition = { readonly x: number; readonly y: number };
export type ViewportSize = { readonly width: number; readonly height: number };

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
/** The card: a handle column on the left (plus compact view tools below it), then the ring box. */
export const CARD_SIZE = {
  width: TOUCH_TARGET_PX + RING_BOX_PX,
  height: RING_BOX_PX,
} as const;
/** Keeps the card this far inside the window edges. */
export const CARD_EDGE_MARGIN_PX = 4;
/** First x right of the left thumb rail (inset + rail width + a small gap). */
const LEFT_RAIL_CLEAR_X = RAIL_EDGE_INSET + RAIL_WIDTH + CARD_EDGE_MARGIN_PX;

/** localStorage key for the card position (UI preference only, never in project files). */
export const VIEW_CUBE_POSITION_KEY = '3da.viewCube.cardPosition.v1';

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

/** Places the card top-right, clear of the status pill, left of the right rail. */
export function getViewCubeLayout(viewport: ViewportSize): {
  readonly cubeX: number;
  readonly cubeY: number;
} {
  const railWidth = viewport.width >= 1000 ? 76 : RAIL_WIDTH;
  const rightRailLeft = Math.max(RAIL_EDGE_INSET, viewport.width - RAIL_EDGE_INSET - railWidth);
  const right = rightRailLeft - 8;
  const preferred = {
    x: right - CARD_SIZE.width,
    y: TOP_CLEAR_Y + CARD_EDGE_MARGIN_PX,
  };
  const clamped = clampCardPosition(preferred, viewport);
  return { cubeX: clamped.x, cubeY: clamped.y };
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Keeps the whole card inside the window, below the top pill and clear of bottom tabs when room
 * allows (after a resize, fold, or stale save). The left edge also stays right of the left thumb
 * rail when there is room, so the handle (left column) is never trapped under a rail.
 */
export function clampCardPosition(pos: CardPosition, viewport: ViewportSize): CardPosition {
  const maxX = Math.max(0, viewport.width - CARD_EDGE_MARGIN_PX - CARD_SIZE.width);
  const minX = Math.min(LEFT_RAIL_CLEAR_X, maxX);
  const maxYRoom = Math.max(
    0,
    viewport.height - Math.max(CARD_EDGE_MARGIN_PX, BOTTOM_CLEARANCE) - CARD_SIZE.height,
  );
  const minY = Math.min(TOP_CLEAR_Y + CARD_EDGE_MARGIN_PX, maxYRoom);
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
