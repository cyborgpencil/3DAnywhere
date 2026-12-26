import type { Vec3 } from './types';

/** Maximum model boxes (and therefore models) one blueprint sheet shows today. */
export const MAX_BLUEPRINT_BOXES = 3;

/** Most blueprints one project keeps (keeps the document bounded). */
export const MAX_BLUEPRINTS = 50;

/** Independent 3D view of one blueprint model box (ortho, orientation + zoom). */
export type DocumentBlueprintView = {
  /** Unit vector from the model centre toward the viewer. */
  readonly dir: Vec3;
  /** Unit up vector of the view. */
  readonly up: Vec3;
  /** Zoom multiplier on the auto-fitted model (1 = fit the box). */
  readonly zoom: number;
};

/** One model box (viewport frame) on a blueprint sheet. */
export type DocumentBlueprintBox = {
  readonly id: string;
  /** Outliner row id of the placed model, or `null` while the box is empty. */
  readonly modelRowId: string | null;
  /** Display name of the placed model (kept so a deleted model still labels its box). */
  readonly modelName: string | null;
  readonly view: DocumentBlueprintView;
};

/** One named blueprint sheet with up to {@link MAX_BLUEPRINT_BOXES} auto-arranged model boxes (additive, Schema 18 compatible). */
export type DocumentBlueprint = {
  readonly id: string;
  readonly name: string;
  readonly boxes: readonly DocumentBlueprintBox[];
};

/** Default isometric-style view of a new model box. */
export const DEFAULT_BLUEPRINT_VIEW: DocumentBlueprintView = {
  dir: { x: 0.5774, y: -0.5774, z: 0.5774 },
  up: { x: 0, y: 0, z: 1 },
  zoom: 1,
};

/** Normalized (0..1) rectangle of one box inside the white sheet. */
export type BlueprintBoxRect = {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
};
