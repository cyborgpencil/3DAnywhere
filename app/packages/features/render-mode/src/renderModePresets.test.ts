import { beforeEach, describe, expect, it } from 'vitest';
import {
  RENDER_FINISH_OPTIONS,
  RENDER_LIGHTING_PRESETS,
  RENDER_MODE_PREFS_KEY,
  applyLightingPresetToPrefs,
  buildRenderLookSpec,
  clampRenderLookValues,
  defaultRenderModePrefs,
  loadRenderModePrefs,
  saveRenderModePrefs,
} from './renderModePresets';

describe('renderModePresets', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    });
  });

  it('defines 4 lighting presets with Raking Relief default low elevation', () => {
    expect(RENDER_LIGHTING_PRESETS.map((p) => p.id)).toEqual([
      'raking-relief',
      'studio-soft',
      'high-contrast',
      'daylight',
    ]);
    const def = defaultRenderModePrefs();
    expect(def.presetId).toBe('raking-relief');
    expect(def.keyElevationDeg).toBe(18);
    expect(def.ambientFill).toBeCloseTo(0.22, 4);
    expect(def.softShadows).toBe(true);
    expect(def.creviceAo).toBe(true);
  });

  it('defines all 8 material/finish options', () => {
    expect(RENDER_FINISH_OPTIONS.map((o) => o.id)).toEqual([
      'scene',
      'hardwood',
      'walnut',
      'maple',
      'brushed-aluminium',
      'steel',
      'matte-plastic',
      'clay',
    ]);
  });

  it('applies presets and clamps out-of-range values cleanly', () => {
    const base = defaultRenderModePrefs();
    const contrast = applyLightingPresetToPrefs('high-contrast', base);
    expect(contrast.keyElevationDeg).toBe(12);
    expect(contrast.ambientFill).toBeCloseTo(0.1, 4);

    const clamped = clampRenderLookValues(
      {
        keyAzimuthDeg: 999,
        keyElevationDeg: -10,
        keyIntensity: 9,
        ambientFill: -2,
        creviceStrength: 3,
      },
      base,
    );
    expect(clamped.keyAzimuthDeg).toBe(360);
    expect(clamped.keyElevationDeg).toBe(5);
    expect(clamped.keyIntensity).toBe(4);
    expect(clamped.ambientFill).toBe(0);
    expect(clamped.creviceStrength).toBe(1);
  });

  it('persists and loads preferences safely across reloads', () => {
    const next = {
      ...applyLightingPresetToPrefs('daylight', defaultRenderModePrefs()),
      finish: 'walnut' as const,
      slopeContrast: false,
      woodGrain: false,
      turntableSpeed: 1 as const,
      snapshotScale: 1 as const,
    };
    saveRenderModePrefs(next);
    expect(localStorage.getItem(RENDER_MODE_PREFS_KEY)).toBeTruthy();
    expect(loadRenderModePrefs()).toEqual(next);

    const specOff = buildRenderLookSpec(next, false, true);
    expect(specOff.active).toBe(false);
    expect(specOff.cleanView).toBe(false);

    const specOn = buildRenderLookSpec(next, true, true);
    expect(specOn.active).toBe(true);
    expect(specOn.cleanView).toBe(true);
    expect(specOn.finish).toBe('walnut');
  });
});
