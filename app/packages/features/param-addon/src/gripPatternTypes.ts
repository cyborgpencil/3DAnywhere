import type { ParametricContourBuildSpec, Vec2Mm } from '@3da/core';

export type BuiltinGripPatternId = 'diamond' | 'heart' | 'ridges' | 'dots' | 'none';
export type GripPatternId = BuiltinGripPatternId | (string & {});
export type GripReliefMode = 'raised' | 'cut';
export type GripSpacingMode = 'pitch' | 'count';

/**
 * Data-driven 2D tile definition in normalized cell space `[-0.5, 0.5] x [-0.5, 0.5]`.
 * Adding a new grip pattern (e.g. heart in Phase 2) only requires registering contour data.
 */
export type GripTileContourSpec = {
  readonly id: GripPatternId;
  readonly label: string;
  /** Closed contour in normalized tile coords `[-0.5, 0.5]^2`; null for smooth `'none'`. */
  readonly contour: ParametricContourBuildSpec | null;
  /** Row-to-row horizontal phase offset in tile fractions (0.5 = half-pitch stagger). */
  readonly rowStagger: number;
  /** Width of the inward bevel falloff relative to tile half-size before hitting flat plateau. */
  readonly bevelFraction: number;
  /** Continuous Z-shift response to helix angle: 'cross-knurl' | 'twist' | 'none'. */
  readonly helixMode: 'cross-knurl' | 'twist' | 'none';
  /** Circumferential samples per tile (minimum 1; 2 gives crisp diamond crests/valleys). */
  readonly samplesPerTile: number;
  /** Axial rings sampled per pattern row (minimum 1; 2 captures diamond middle & valley). */
  readonly slicesPerRow: number;
  /** Base valley offset factor `[0..0.3]` so staggered facets stay cleanly connected. */
  readonly valleyBias: number;
  /** Flattened polygon vertices sampled from `contour` for fast relief evaluation. */
  readonly polygon?: readonly Vec2Mm[] | undefined;
};

export type GripPatternParams = {
  readonly pattern: GripPatternId;
  readonly relief: GripReliefMode;
  readonly spacingMode: GripSpacingMode;
  readonly pitchAroundMm: number;
  readonly countAround: number;
  readonly pitchAlongMm: number;
  readonly rows: number;
  readonly depthMm: number;
  readonly helixAngleDeg: number;
  readonly bandStartMm: number;
  readonly bandHeightMm: number;
  readonly marginBottomMm: number;
  readonly marginTopMm: number;
};

export type GripResolvedSpec = {
  readonly tile: GripTileContourSpec;
  readonly outerRadiusMm: number;
  readonly cylinderHeightMm: number;
  readonly relief: GripReliefMode;
  readonly countAround: number;
  readonly pitchAroundMm: number;
  readonly rows: number;
  readonly pitchAlongMm: number;
  readonly depthMm: number;
  readonly helixAngleDeg: number;
  readonly activeStartZMm: number;
  readonly activeEndZMm: number;
  readonly activeBandHeightMm: number;
  readonly ringPointCount: number;
  readonly maxAxialSlices?: number | undefined;
};

export type GripRingSection = {
  readonly zMm: number;
  readonly pointsMm: readonly Vec2Mm[];
};
