import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { DEFAULT_WORKSPACE_NAVIGATION, parseWorkspace, type WorkspaceNavigation } from '@3da/core';
import {
  DEFAULT_SNAP_RADIUS_PX,
  MAX_SNAP_RADIUS_PX,
  MIN_SNAP_RADIUS_PX,
  setSnapRadiusPx,
} from '@3da/sketch';
import { readMenuTransparency, writeMenuTransparency } from '@3da/ui';
import type { AppRuntime } from './runtime';

export const DISPLAY_SIZE_SCALE_KEY = '3da.ui.displaySizeScale.v1';
export const SNAP_STRENGTH_PX_KEY = '3da.ui.snapStrengthPx.v1';
export const SHOW_LOCKED_VIEW_GRID_KEY = '3da.ui.showLockedViewGrid.v1';
export const NAVIGATION_PREFS_KEY = '3da.ui.navigationPrefs.v1';
export const MIN_DISPLAY_SIZE_SCALE = 0.7;
export const MAX_DISPLAY_SIZE_SCALE = 1.6;
export const DEFAULT_DISPLAY_SIZE_SCALE = 1.0;

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function readStoredNumber(key: string, min: number, max: number, fallback: number): number {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? clampNumber(parsed, min, max) : fallback;
  } catch {
    return fallback;
  }
}

function writeStoredNumber(key: string, value: number): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, String(value));
  } catch {
    // Ignore private-mode or storage quota errors for UI-only preferences.
  }
}

function readStoredBoolean(key: string, fallback: boolean): boolean {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return fallback;
  } catch {
    return fallback;
  }
}

function writeStoredBoolean(key: string, value: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value ? 'true' : 'false');
  } catch {
    // Ignore private-mode or storage quota errors for UI-only preferences.
  }
}

function readStoredNavigationPrefs(): WorkspaceNavigation {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_WORKSPACE_NAVIGATION;
    const raw = localStorage.getItem(NAVIGATION_PREFS_KEY);
    if (!raw) return DEFAULT_WORKSPACE_NAVIGATION;
    const rawJson: unknown = JSON.parse(raw);
    const parsed = parseWorkspace({ navigation: rawJson });
    return parsed?.navigation ?? DEFAULT_WORKSPACE_NAVIGATION;
  } catch {
    return DEFAULT_WORKSPACE_NAVIGATION;
  }
}

function writeStoredNavigationPrefs(next: WorkspaceNavigation): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(NAVIGATION_PREFS_KEY, JSON.stringify(next));
  } catch {
    // Ignore private-mode or storage quota errors for UI-only preferences.
  }
}

function useSnapStrengthSync(runtime: AppRuntime): number {
  const snapSettings = useSyncExternalStore(
    runtime.snapSettings.subscribe,
    runtime.snapSettings.getSettings,
  );
  useEffect(() => {
    const saved = readStoredNumber(
      SNAP_STRENGTH_PX_KEY,
      MIN_SNAP_RADIUS_PX,
      MAX_SNAP_RADIUS_PX,
      DEFAULT_SNAP_RADIUS_PX,
    );
    if (saved !== runtime.snapSettings.getSettings().snapRadiusPx) {
      runtime.snapSettings.update((s) => setSnapRadiusPx(s, saved));
    }
  }, [runtime]);
  return snapSettings.snapRadiusPx;
}

/** Device-local SIZE (node/glyph scale) and STR (snap radius) slider state. */
export function useDeviceUiSettings(runtime: AppRuntime) {
  const [sizeScale, setSizeScaleState] = useState<number>(() =>
    readStoredNumber(
      DISPLAY_SIZE_SCALE_KEY,
      MIN_DISPLAY_SIZE_SCALE,
      MAX_DISPLAY_SIZE_SCALE,
      DEFAULT_DISPLAY_SIZE_SCALE,
    ),
  );
  const [menuTransparency, setMenuTransparencyState] = useState<number>(() =>
    readMenuTransparency(),
  );
  const [showLockedViewGrid, setShowLockedViewGridState] = useState<boolean>(() =>
    readStoredBoolean(SHOW_LOCKED_VIEW_GRID_KEY, false),
  );
  const navigationPrefs = useSyncExternalStore(
    runtime.subscribeNavigationPrefs,
    runtime.getNavigationPrefs,
  );
  const snapStrengthPx = useSnapStrengthSync(runtime);

  useEffect(() => {
    runtime.setNavigationPrefs(readStoredNavigationPrefs());
  }, [runtime]);

  const setSizeScale = useCallback((next: number) => {
    if (!Number.isFinite(next)) return;
    const clamped =
      Math.round(clampNumber(next, MIN_DISPLAY_SIZE_SCALE, MAX_DISPLAY_SIZE_SCALE) * 100) / 100;
    setSizeScaleState(clamped);
    writeStoredNumber(DISPLAY_SIZE_SCALE_KEY, clamped);
  }, []);

  const setSnapStrengthPx = useCallback(
    (next: number) => {
      if (!Number.isFinite(next)) return;
      const clamped = Math.round(clampNumber(next, MIN_SNAP_RADIUS_PX, MAX_SNAP_RADIUS_PX));
      runtime.snapSettings.update((s) => setSnapRadiusPx(s, clamped));
      writeStoredNumber(SNAP_STRENGTH_PX_KEY, clamped);
    },
    [runtime],
  );

  const setMenuTransparency = useCallback((next: number) => {
    setMenuTransparencyState(writeMenuTransparency(next));
  }, []);

  const setShowLockedViewGrid = useCallback((next: boolean) => {
    setShowLockedViewGridState(next);
    writeStoredBoolean(SHOW_LOCKED_VIEW_GRID_KEY, next);
  }, []);

  const toggleLockedViewGrid = useCallback(() => {
    setShowLockedViewGridState((prev) => {
      const next = !prev;
      writeStoredBoolean(SHOW_LOCKED_VIEW_GRID_KEY, next);
      return next;
    });
  }, []);

  const setNavigationPrefs = useCallback(
    (next: WorkspaceNavigation) => {
      writeStoredNavigationPrefs(next);
      runtime.setNavigationPrefs(next);
    },
    [runtime],
  );

  return {
    sizeScale,
    setSizeScale,
    snapStrengthPx,
    setSnapStrengthPx,
    menuTransparency,
    setMenuTransparency,
    showLockedViewGrid,
    setShowLockedViewGrid,
    toggleLockedViewGrid,
    navigationPrefs,
    setNavigationPrefs,
  };
}
