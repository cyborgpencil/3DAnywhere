export const MENU_TRANSPARENCY_KEY = '3da.ui.menuTransparency';
export const MIN_MENU_TRANSPARENCY = 0;
export const MAX_MENU_TRANSPARENCY = 40;
export const DEFAULT_MENU_TRANSPARENCY = 20;

export type MenuTransparencyStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

/** Clamps a numeric transparency percentage to [0, 40], falling back to 20 when non-finite. */
export function clampMenuTransparency(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_MENU_TRANSPARENCY;
  }
  return Math.max(MIN_MENU_TRANSPARENCY, Math.min(MAX_MENU_TRANSPARENCY, Math.round(value)));
}

/** Parses a stored transparency string, falling back to 20 when missing or invalid. */
export function parseMenuTransparency(raw: string | null | undefined): number {
  if (raw === null || raw === undefined) {
    return DEFAULT_MENU_TRANSPARENCY;
  }
  const trimmed = raw.trim();
  if (trimmed === '') {
    return DEFAULT_MENU_TRANSPARENCY;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? clampMenuTransparency(parsed) : DEFAULT_MENU_TRANSPARENCY;
}

/** Converts a transparency percentage [0, 40] to a CSS opacity value [0.6, 1]. */
export function menuTransparencyToOpacity(transparencyPercent: number): number {
  const clamped = clampMenuTransparency(transparencyPercent);
  return (100 - clamped) / 100;
}

function resolveStorage(storage?: MenuTransparencyStorage | null): MenuTransparencyStorage | null {
  if (storage !== undefined) {
    return storage;
  }
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Reads and clamps menu transparency from storage, returning 20 on missing or failing reads. */
export function readMenuTransparency(storage?: MenuTransparencyStorage | null): number {
  try {
    const store = resolveStorage(storage);
    if (!store) {
      return DEFAULT_MENU_TRANSPARENCY;
    }
    return parseMenuTransparency(store.getItem(MENU_TRANSPARENCY_KEY));
  } catch {
    return DEFAULT_MENU_TRANSPARENCY;
  }
}

/** Clamps and writes menu transparency to storage, ignoring storage failures. */
export function writeMenuTransparency(
  value: number,
  storage?: MenuTransparencyStorage | null,
): number {
  const clamped = clampMenuTransparency(value);
  try {
    const store = resolveStorage(storage);
    store?.setItem(MENU_TRANSPARENCY_KEY, String(clamped));
  } catch {
    // Ignore private-mode or storage quota errors for UI-only preferences.
  }
  return clamped;
}
