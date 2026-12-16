import type { ParametricValues } from '@3da/core';
import {
  BEARING_SIZE_PRESETS,
  isStandardBearingSize,
  type BearingSizePresetId,
} from './bearingPresets';
import { r3 } from './ruggedBoxDims';

export type BearingMode = 'print-in-place' | 'replica';

export const BEARING_608_DEFAULTS = {
  bore: 8,
  outerDia: 22,
  width: 7,
  ballCount: 7,
  ballDia: 3.969,
  pitchDia: 14.7,
  innerShoulderDia: 11.8,
  outerShoulderDia: 17.6,
  grooveConformity: 0.52,
  edgeChamfer: 0.3,
  easeGap: 0.25,
} as const;

export type BearingDims = {
  readonly sizePreset: BearingSizePresetId;
  readonly mode: BearingMode;
  readonly easeGap: number;
  readonly engraveGap: boolean;
  readonly shields: boolean;
  readonly cage: boolean;
  readonly bore: number;
  readonly outerDia: number;
  readonly width: number;
  readonly ballCount: number;
  readonly ballDia: number;
  readonly pitchDia: number;
  readonly innerShoulderDia: number;
  readonly outerShoulderDia: number;
  readonly edgeChamfer: number;
};

export type BearingGeometry = {
  readonly dims: BearingDims;
  readonly rBore: number;
  readonly rOuter: number;
  readonly rInnerSh: number;
  readonly rOuterSh: number;
  readonly rPitch: number;
  readonly zMid: number;
  readonly rBallNom: number;
  readonly rBallEff: number;
  readonly rGroove: number;
  readonly rCenIn: number;
  readonly dzIn: number;
  readonly rGrooveBotIn: number;
  readonly rCenOut: number;
  readonly dzOut: number;
  readonly rGrooveBotOut: number;
  readonly shieldGap: number;
  readonly shieldThick: number;
  readonly shieldChamfer: number;
  readonly cageGap: number;
  readonly rCageIn: number;
  readonly rCageOut: number;
  readonly cageBaseBotZ: number;
  readonly cageBaseTopZ: number;
  readonly cagePostDia: number;
  readonly cagePostTopZ: number;
  readonly grooveArcMidIn: { readonly r: number; readonly z: number };
  readonly grooveArcMidOut: { readonly r: number; readonly z: number };
};

const num = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;

const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

const PRESET_DIM_KEYS = [
  'bore',
  'outerDia',
  'width',
  'ballCount',
  'ballDia',
  'pitchDia',
  'innerShoulderDia',
  'outerShoulderDia',
  'edgeChamfer',
] as const;

function hasCustomOverridesForPreset(
  values: ParametricValues,
  presetId: keyof typeof BEARING_SIZE_PRESETS,
): boolean {
  const def = BEARING_SIZE_PRESETS['608'];
  const target = BEARING_SIZE_PRESETS[presetId];
  return PRESET_DIM_KEYS.some((k) => {
    const raw = values[k];
    return (
      typeof raw === 'number' && Math.abs(raw - def[k]) > 1e-6 && Math.abs(raw - target[k]) > 1e-6
    );
  });
}

/** Reads and normalizes Bearing generator parameters with active metric preset defaults (608 default). */
export function readBearingDims(values: ParametricValues): BearingDims {
  const rawSize = values.sizePreset;
  const explicitStandard = isStandardBearingSize(rawSize);
  const sizePreset: BearingSizePresetId = explicitStandard
    ? rawSize
    : rawSize === 'custom'
      ? 'custom'
      : '608';
  const mode: BearingMode = values.mode === 'replica' ? 'replica' : 'print-in-place';
  const usePresetTable = explicitStandard && !hasCustomOverridesForPreset(values, rawSize);
  const d =
    sizePreset === 'custom' ? BEARING_SIZE_PRESETS['608'] : BEARING_SIZE_PRESETS[sizePreset];
  const rawEase = num(values.easeGap, BEARING_608_DEFAULTS.easeGap);
  const easeGap = r3(Math.max(0.15, Math.min(0.4, rawEase)));
  return {
    sizePreset,
    mode,
    easeGap,
    engraveGap: bool(values.engraveGap, false),
    shields: bool(values.shields, mode === 'replica'),
    cage: bool(values.cage, false),
    bore: usePresetTable ? d.bore : r3(num(values.bore, d.bore)),
    outerDia: usePresetTable ? d.outerDia : r3(num(values.outerDia, d.outerDia)),
    width: usePresetTable ? d.width : r3(num(values.width, d.width)),
    ballCount: usePresetTable ? d.ballCount : Math.round(num(values.ballCount, d.ballCount)),
    ballDia: usePresetTable ? d.ballDia : r3(num(values.ballDia, d.ballDia)),
    pitchDia: usePresetTable ? d.pitchDia : r3(num(values.pitchDia, d.pitchDia)),
    innerShoulderDia: usePresetTable
      ? d.innerShoulderDia
      : r3(num(values.innerShoulderDia, d.innerShoulderDia)),
    outerShoulderDia: usePresetTable
      ? d.outerShoulderDia
      : r3(num(values.outerShoulderDia, d.outerShoulderDia)),
    edgeChamfer: usePresetTable ? d.edgeChamfer : r3(num(values.edgeChamfer, d.edgeChamfer)),
  };
}

function validateOptionalAccessories(
  dims: BearingDims,
  radialShoulderGap: number,
  chordSpacing: number,
  rBallEff: number,
  errors: string[],
): void {
  const shieldGap = dims.mode === 'print-in-place' ? dims.easeGap : 0.15;
  const shieldThick = dims.mode === 'print-in-place' ? 0.5 : 0.4;
  if (dims.shields && radialShoulderGap - 2 * shieldGap < 0.4) {
    errors.push(
      'ZZ shields do not fit between the shoulders at this ease gap; disable shields or reduce ease gap.',
    );
  }
  if (!dims.cage) return;
  const cageGap = Math.max(0.15, shieldGap);
  const cageBaseBotZ = dims.shields ? shieldThick + cageGap : 0;
  const maxCageAxial = dims.width / 2 - rBallEff - cageGap;
  const postClearance = chordSpacing - 2 * rBallEff - 2 * cageGap;
  if (
    radialShoulderGap - 2 * cageGap < 0.4 ||
    maxCageAxial < cageBaseBotZ + 0.35 ||
    postClearance < 0.4
  ) {
    errors.push(
      'Ball retainer cage does not fit this bearing size at this ease gap; disable cage or reduce ease gap.',
    );
  }
}

/** Validates bearing rings, raceways, ball trapping, chamfer bounds, and circumferential ball spacing. */
export function validateBearingDims(dims: BearingDims): readonly string[] {
  const errors: string[] = [];
  if (dims.bore <= 1) errors.push('Bore diameter must be greater than 1 mm.');
  if (dims.outerDia <= dims.bore + 4) {
    errors.push('Outer diameter must exceed bore by at least 4 mm.');
  }
  if (dims.width < 3) errors.push('Width must be at least 3 mm.');
  if (dims.ballCount < 3 || dims.ballCount > 24) {
    errors.push('Ball count must be between 3 and 24.');
  }
  if (dims.ballDia < 1.2) errors.push('Ball diameter must be at least 1.2 mm.');
  if (dims.innerShoulderDia <= dims.bore + 1.2) {
    errors.push('Inner ring shoulder diameter must leave radial wall around the bore.');
  }
  if (dims.outerShoulderDia >= dims.outerDia - 1.2) {
    errors.push('Outer ring shoulder diameter must leave radial wall inside the OD.');
  }
  if (dims.outerShoulderDia <= dims.innerShoulderDia + 0.6) {
    errors.push('Outer shoulder diameter must exceed inner shoulder diameter.');
  }
  const rBallNom = dims.ballDia / 2;
  const rBallEff = dims.mode === 'print-in-place' ? rBallNom - dims.easeGap : rBallNom;
  if (rBallEff <= 0.35) {
    errors.push('Ease gap shrinks the balls too far for the selected ball diameter.');
  }
  const radialShoulderGap = (dims.outerShoulderDia - dims.innerShoulderDia) / 2;
  if (rBallEff * 2 <= radialShoulderGap + 0.15) {
    errors.push('Effective ball diameter must exceed radial shoulder gap so balls stay trapped.');
  }
  const rPitch = dims.pitchDia / 2;
  const chordSpacing = 2 * rPitch * Math.sin(Math.PI / Math.max(3, dims.ballCount));
  if (chordSpacing <= dims.ballDia + 0.3) {
    errors.push('Balls overlap circumferentially; reduce ball count or ball diameter.');
  }
  const rGroove = BEARING_608_DEFAULTS.grooveConformity * dims.ballDia;
  const drIn = rPitch - rBallNom + rGroove - dims.innerShoulderDia / 2;
  const drOut = dims.outerShoulderDia / 2 - (rPitch + rBallNom - rGroove);
  if (drIn <= 0 || drIn >= rGroove - 0.05 || drOut <= 0 || drOut >= rGroove - 0.05) {
    errors.push('Shoulder diameters do not form valid retaining raceway grooves.');
  } else {
    const dzIn = Math.sqrt(rGroove * rGroove - drIn * drIn);
    if (dims.edgeChamfer >= dims.width / 2 - dzIn - 0.15) {
      errors.push('Edge chamfer intersects the raceway groove.');
    }
  }
  validateOptionalAccessories(dims, radialShoulderGap, chordSpacing, rBallEff, errors);
  return errors;
}

const r4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** Computes derived radial/axial raceway groove, shield, and cage coordinates in mm. */
export function computeBearingGeometry(dims: BearingDims): BearingGeometry {
  const rBore = r3(dims.bore / 2);
  const rOuter = r3(dims.outerDia / 2);
  const rInnerSh = r3(dims.innerShoulderDia / 2);
  const rOuterSh = r3(dims.outerShoulderDia / 2);
  const rPitch = r3(dims.pitchDia / 2);
  const zMid = r3(dims.width / 2);
  const rBallNom = dims.ballDia / 2;
  const rBallEff = r4(dims.mode === 'print-in-place' ? rBallNom - dims.easeGap : rBallNom);
  const rGroove = BEARING_608_DEFAULTS.grooveConformity * dims.ballDia;
  const rGrooveBotIn = r4(rPitch - rBallNom);
  const rGrooveBotOut = r4(rPitch + rBallNom);
  const rCenIn = rGrooveBotIn + rGroove;
  const rCenOut = rGrooveBotOut - rGroove;
  const dzIn = r3(Math.sqrt(Math.max(0.01, rGroove * rGroove - (rCenIn - rInnerSh) ** 2)));
  const dzOut = r3(Math.sqrt(Math.max(0.01, rGroove * rGroove - (rOuterSh - rCenOut) ** 2)));

  const shieldGap = dims.mode === 'print-in-place' ? dims.easeGap : 0.15;
  const shieldThick = dims.mode === 'print-in-place' ? 0.5 : 0.4;
  const shieldRadialWidth = rOuterSh - rInnerSh - 2 * shieldGap;
  const shieldChamfer = r3(
    Math.min(dims.edgeChamfer, shieldThick * 0.45, Math.max(0.05, shieldRadialWidth * 0.35)),
  );

  const cageGap = Math.max(0.15, dims.mode === 'print-in-place' ? dims.easeGap : 0.15);
  const rCageIn = r3(rInnerSh + cageGap);
  const rCageOut = r3(rOuterSh - cageGap);
  const cageBaseBotZ = dims.shields ? r3(shieldThick + cageGap) : 0;
  const maxCageTopZ = r3(Math.min(zMid - rBallEff - cageGap, cageBaseBotZ + 0.85));
  const cageBaseTopZ = r3(Math.max(cageBaseBotZ + 0.55, maxCageTopZ));
  const chordBetweenBalls = 2 * rPitch * Math.sin(Math.PI / dims.ballCount);
  const radialCageWidth = rCageOut - rCageIn;
  const cagePostDia = r3(
    Math.min(1.2, radialCageWidth - 0.5, chordBetweenBalls - 2 * rBallEff - 2 * cageGap),
  );
  const cagePostTopZ = r3(Math.min(dims.width - shieldThick - cageGap, zMid + 0.35));

  return {
    dims,
    rBore,
    rOuter,
    rInnerSh,
    rOuterSh,
    rPitch,
    zMid,
    rBallNom,
    rBallEff,
    rGroove: r3(rGroove),
    rCenIn: r3(rCenIn),
    dzIn,
    rGrooveBotIn,
    rCenOut: r3(rCenOut),
    dzOut,
    rGrooveBotOut,
    shieldGap,
    shieldThick,
    shieldChamfer,
    cageGap,
    rCageIn,
    rCageOut,
    cageBaseBotZ,
    cageBaseTopZ,
    cagePostDia: Math.max(0.6, cagePostDia),
    cagePostTopZ,
    grooveArcMidIn: { r: rGrooveBotIn, z: zMid },
    grooveArcMidOut: { r: rGrooveBotOut, z: zMid },
  };
}
