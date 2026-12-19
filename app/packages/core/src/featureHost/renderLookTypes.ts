/** Studio lighting preset identifiers for Render Mode (`Alt+0`). */
export type RenderLightingPresetId = 'raking-relief' | 'studio-soft' | 'high-contrast' | 'daylight';

/** Non-destructive material / finish override identifiers for Render Mode. */
export type RenderFinishId =
  | 'scene'
  | 'hardwood'
  | 'walnut'
  | 'maple'
  | 'brushed-aluminium'
  | 'steel'
  | 'matte-plastic'
  | 'clay';

/** Turntable orbit playback speed multipliers. */
export type RenderTurntableSpeed = 0.25 | 0.5 | 1;

/** Snapshot PNG export scale multiplier. */
export type RenderSnapshotScale = 1 | 2;

/**
 * Display-only Render Mode lighting, shading, finish, and stage parameters.
 * Passed across `@3da/core` -> `@3da/render` without mutating document or CAM state.
 */
export type RenderLookSpec = {
  readonly active: boolean;
  readonly presetId: RenderLightingPresetId;
  /** Key-light horizontal azimuth in degrees (`0..360`). */
  readonly keyAzimuthDeg: number;
  /** Key-light elevation above the XY plane in degrees (`5..85`). */
  readonly keyElevationDeg: number;
  /** Directional key light intensity (`0.2..4.0`). */
  readonly keyIntensity: number;
  /** Ambient / hemisphere fill strength (`0..1`). */
  readonly ambientFill: number;
  /** Enable real shadow mapping and shadow-catching floor. */
  readonly softShadows: boolean;
  /** Enable multi-radius local crevice darkening / ambient occlusion on relief heightfields. */
  readonly creviceAo: boolean;
  /** Crevice ambient occlusion darkening strength (`0..1`). */
  readonly creviceStrength: number;
  /** Non-destructive material/finish override (`scene` preserves original colors/materials). */
  readonly finish: RenderFinishId;
  /** Emphasize steep carved walls/slopes on relief heightfields instead of flat height tinting. */
  readonly slopeContrast: boolean;
  /** Apply procedural directional wood grain on wood finish presets. */
  readonly woodGrain: boolean;
  /** Hide all surrounding UI chrome (rails, view cube, bottom bar). */
  readonly cleanView: boolean;
  /** Hide grid, sketch lines, and marks while in Render Mode. */
  readonly hideGrid: boolean;
};
