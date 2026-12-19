import type {
  RenderFinishId,
  RenderLightingPresetId,
  RenderLookSpec,
  RenderSnapshotScale,
  RenderTurntableSpeed,
} from '@3da/core';

export type RenderLightingPresetDef = {
  readonly id: RenderLightingPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly keyAzimuthDeg: number;
  readonly keyElevationDeg: number;
  readonly keyIntensity: number;
  readonly ambientFill: number;
  readonly softShadows: boolean;
  readonly creviceAo: boolean;
  readonly creviceStrength: number;
};

export const RENDER_LIGHTING_PRESETS: readonly RenderLightingPresetDef[] = [
  {
    id: 'raking-relief',
    label: 'Raking Relief',
    shortLabel: 'Raking',
    keyAzimuthDeg: 35,
    keyElevationDeg: 18,
    keyIntensity: 2.35,
    ambientFill: 0.22,
    softShadows: true,
    creviceAo: true,
    creviceStrength: 0.68,
  },
  {
    id: 'studio-soft',
    label: 'Studio Soft',
    shortLabel: 'Studio',
    keyAzimuthDeg: 45,
    keyElevationDeg: 48,
    keyIntensity: 1.85,
    ambientFill: 0.55,
    softShadows: true,
    creviceAo: true,
    creviceStrength: 0.3,
  },
  {
    id: 'high-contrast',
    label: 'High-Contrast Inspection',
    shortLabel: 'Contrast',
    keyAzimuthDeg: 28,
    keyElevationDeg: 12,
    keyIntensity: 2.8,
    ambientFill: 0.1,
    softShadows: true,
    creviceAo: true,
    creviceStrength: 0.85,
  },
  {
    id: 'daylight',
    label: 'Daylight',
    shortLabel: 'Daylight',
    keyAzimuthDeg: 60,
    keyElevationDeg: 55,
    keyIntensity: 2.2,
    ambientFill: 0.65,
    softShadows: true,
    creviceAo: true,
    creviceStrength: 0.25,
  },
];

export type RenderFinishOption = {
  readonly id: RenderFinishId;
  readonly label: string;
  readonly isWood: boolean;
};

export const RENDER_FINISH_OPTIONS: readonly RenderFinishOption[] = [
  { id: 'scene', label: 'Scene', isWood: false },
  { id: 'hardwood', label: 'Hardwood', isWood: true },
  { id: 'walnut', label: 'Walnut', isWood: true },
  { id: 'maple', label: 'Maple', isWood: true },
  { id: 'brushed-aluminium', label: 'Brushed Alu', isWood: false },
  { id: 'steel', label: 'Steel', isWood: false },
  { id: 'matte-plastic', label: 'Matte Plastic', isWood: false },
  { id: 'clay', label: 'Clay', isWood: false },
];

export const RENDER_TURNTABLE_SPEEDS: readonly RenderTurntableSpeed[] = [0.25, 0.5, 1];
export const RENDER_SNAPSHOT_SCALES: readonly RenderSnapshotScale[] = [1, 2];

export const RENDER_MODE_PREFS_KEY = '3da:render-mode-prefs';

export type RenderModePrefs = {
  readonly presetId: RenderLightingPresetId;
  readonly keyAzimuthDeg: number;
  readonly keyElevationDeg: number;
  readonly keyIntensity: number;
  readonly ambientFill: number;
  readonly softShadows: boolean;
  readonly creviceAo: boolean;
  readonly creviceStrength: number;
  readonly finish: RenderFinishId;
  readonly slopeContrast: boolean;
  readonly woodGrain: boolean;
  readonly hideGrid: boolean;
  readonly turntableSpeed: RenderTurntableSpeed;
  readonly snapshotScale: RenderSnapshotScale;
};

export function findLightingPreset(id: RenderLightingPresetId): RenderLightingPresetDef {
  return (
    RENDER_LIGHTING_PRESETS.find((p) => p.id === id) ?? {
      id: 'raking-relief',
      label: 'Raking Relief',
      shortLabel: 'Raking',
      keyAzimuthDeg: 35,
      keyElevationDeg: 18,
      keyIntensity: 2.35,
      ambientFill: 0.22,
      softShadows: true,
      creviceAo: true,
      creviceStrength: 0.68,
    }
  );
}

export function clampRenderLookValues(
  patch: Partial<RenderModePrefs>,
  base: RenderModePrefs,
): RenderModePrefs {
  const clamp = (v: number, lo: number, hi: number): number =>
    Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo;
  return {
    ...base,
    ...patch,
    keyAzimuthDeg: clamp(patch.keyAzimuthDeg ?? base.keyAzimuthDeg, 0, 360),
    keyElevationDeg: clamp(patch.keyElevationDeg ?? base.keyElevationDeg, 5, 85),
    keyIntensity: clamp(patch.keyIntensity ?? base.keyIntensity, 0.2, 4.0),
    ambientFill: clamp(patch.ambientFill ?? base.ambientFill, 0, 1),
    creviceStrength: clamp(patch.creviceStrength ?? base.creviceStrength, 0, 1),
  };
}

export function applyLightingPresetToPrefs(
  presetId: RenderLightingPresetId,
  current: RenderModePrefs,
): RenderModePrefs {
  const p = findLightingPreset(presetId);
  return {
    ...current,
    presetId: p.id,
    keyAzimuthDeg: p.keyAzimuthDeg,
    keyElevationDeg: p.keyElevationDeg,
    keyIntensity: p.keyIntensity,
    ambientFill: p.ambientFill,
    softShadows: p.softShadows,
    creviceAo: p.creviceAo,
    creviceStrength: p.creviceStrength,
  };
}

export function defaultRenderModePrefs(): RenderModePrefs {
  const p = findLightingPreset('raking-relief');
  return {
    presetId: p.id,
    keyAzimuthDeg: p.keyAzimuthDeg,
    keyElevationDeg: p.keyElevationDeg,
    keyIntensity: p.keyIntensity,
    ambientFill: p.ambientFill,
    softShadows: p.softShadows,
    creviceAo: p.creviceAo,
    creviceStrength: p.creviceStrength,
    finish: 'hardwood',
    slopeContrast: true,
    woodGrain: true,
    hideGrid: true,
    turntableSpeed: 0.5,
    snapshotScale: 2,
  };
}

export function loadRenderModePrefs(): RenderModePrefs {
  const fallback = defaultRenderModePrefs();
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(RENDER_MODE_PREFS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<RenderModePrefs>;
    const validPreset: RenderLightingPresetId =
      parsed.presetId && RENDER_LIGHTING_PRESETS.some((p) => p.id === parsed.presetId)
        ? parsed.presetId
        : fallback.presetId;
    const validFinish: RenderFinishId =
      parsed.finish && RENDER_FINISH_OPTIONS.some((f) => f.id === parsed.finish)
        ? parsed.finish
        : fallback.finish;
    const validSpeed = RENDER_TURNTABLE_SPEEDS.includes(
      parsed.turntableSpeed as RenderTurntableSpeed,
    )
      ? (parsed.turntableSpeed as RenderTurntableSpeed)
      : fallback.turntableSpeed;
    const validScale = RENDER_SNAPSHOT_SCALES.includes(parsed.snapshotScale as RenderSnapshotScale)
      ? (parsed.snapshotScale as RenderSnapshotScale)
      : fallback.snapshotScale;
    return clampRenderLookValues(
      {
        ...parsed,
        presetId: validPreset,
        finish: validFinish,
        turntableSpeed: validSpeed,
        snapshotScale: validScale,
      },
      fallback,
    );
  } catch {
    return fallback;
  }
}

export function saveRenderModePrefs(prefs: RenderModePrefs): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(RENDER_MODE_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota/privacy failures.
  }
}

export function buildRenderLookSpec(
  prefs: RenderModePrefs,
  active: boolean,
  cleanView: boolean,
): RenderLookSpec {
  return {
    active,
    presetId: prefs.presetId,
    keyAzimuthDeg: prefs.keyAzimuthDeg,
    keyElevationDeg: prefs.keyElevationDeg,
    keyIntensity: prefs.keyIntensity,
    ambientFill: prefs.ambientFill,
    softShadows: prefs.softShadows,
    creviceAo: prefs.creviceAo,
    creviceStrength: prefs.creviceStrength,
    finish: prefs.finish,
    slopeContrast: prefs.slopeContrast,
    woodGrain: prefs.woodGrain,
    cleanView: active && cleanView,
    hideGrid: prefs.hideGrid,
  };
}
