import type { Unsubscribe } from '@3da/core';

export type SnapTypeKey =
  | 'grid'
  | 'node'
  | 'midpoint'
  | 'center'
  | 'faceCenter'
  | 'intersection'
  | 'onCurve'
  | 'perpendicular'
  | 'tangent'
  | 'alignment';

export type SnapSettings = {
  readonly enabled: boolean;
  readonly gridSizeMm: number;
  readonly snapRadiusPx: number;
  /** Drawn grid. Stays in step with `types.grid` when the grid snap row or Shift+G changes. */
  readonly showGrid: boolean;
  readonly types: Readonly<Record<SnapTypeKey, boolean>>;
};

export type SnapSettingsStore = {
  readonly getSettings: () => SnapSettings;
  readonly update: (updater: (current: SnapSettings) => SnapSettings) => void;
  readonly subscribe: (listener: () => void) => Unsubscribe;
};

export const DEFAULT_SNAP_RADIUS_PX = 14;
export const MIN_SNAP_RADIUS_PX = 4;
export const MAX_SNAP_RADIUS_PX = 32;
export const DEFAULT_SNAP_GRID_MM = 5;

export const DEFAULT_SNAP_SETTINGS: SnapSettings = {
  enabled: true,
  gridSizeMm: DEFAULT_SNAP_GRID_MM,
  snapRadiusPx: DEFAULT_SNAP_RADIUS_PX,
  showGrid: true,
  types: {
    grid: true,
    node: true,
    midpoint: true,
    center: true,
    faceCenter: true,
    intersection: true,
    onCurve: false,
    perpendicular: false,
    tangent: false,
    alignment: false,
  },
};

/** Sets the master snapping switch on or off. */
export function setSnapEnabled(settings: SnapSettings, enabled: boolean): SnapSettings {
  return { ...settings, enabled };
}

/** Toggles or explicitly sets an individual snap type. */
export function toggleSnapType(
  settings: SnapSettings,
  key: SnapTypeKey,
  value?: boolean,
): SnapSettings {
  const nextValue = value ?? !settings.types[key];
  return {
    ...settings,
    types: { ...settings.types, [key]: nextValue },
  };
}

/** Shows or hides the drawn grid and the grid snap type together. */
export function setGridShown(settings: SnapSettings, shown: boolean): SnapSettings {
  return {
    ...settings,
    showGrid: shown,
    types: { ...settings.types, grid: shown },
  };
}

/** Sets the grid snap spacing in millimetres (clamped positive). */
export function setSnapGridSize(settings: SnapSettings, gridSizeMm: number): SnapSettings {
  if (!Number.isFinite(gridSizeMm) || gridSizeMm <= 0) {
    return settings;
  }
  return { ...settings, gridSizeMm };
}

/** Sets the snap strength radius in CSS px, clamped to [MIN_SNAP_RADIUS_PX, MAX_SNAP_RADIUS_PX]. */
export function setSnapRadiusPx(settings: SnapSettings, snapRadiusPx: number): SnapSettings {
  if (!Number.isFinite(snapRadiusPx)) {
    return settings;
  }
  const clamped = Math.max(MIN_SNAP_RADIUS_PX, Math.min(MAX_SNAP_RADIUS_PX, snapRadiusPx));
  return { ...settings, snapRadiusPx: clamped };
}

/** Creates a lightweight reactive store for snap settings. */
export function createSnapSettingsStore(initial?: Partial<SnapSettings>): SnapSettingsStore {
  let current: SnapSettings = initial
    ? {
        ...DEFAULT_SNAP_SETTINGS,
        ...initial,
        types: { ...DEFAULT_SNAP_SETTINGS.types, ...initial.types },
      }
    : DEFAULT_SNAP_SETTINGS;
  const listeners = new Set<() => void>();

  return {
    getSettings: () => current,
    update: (updater) => {
      const next = updater(current);
      if (next === current) {
        return;
      }
      current = next;
      for (const listener of [...listeners]) {
        listener();
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
