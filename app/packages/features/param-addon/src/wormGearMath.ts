export type WormType = 'cylindrical' | 'single-enveloping';
export type WormDriveMode = 'teeth' | 'ratio';
export type WormUnitMode = 'module' | 'dp';
export type WormPressureAngle = '14.5' | '20' | '25';
export type WormQMode = 'q' | 'pitch-dia' | 'lead-angle' | 'center-distance';
export type WormHand = 'right' | 'left';
export type WormFrictionMat = 'pla' | 'petg' | 'greased';
export type WormBuildLayout = 'separate' | 'print-in-place';
export type WormBoreType = 'round' | 'd-flat' | 'keyway' | 'hex';

export type WormGearDims = {
  readonly wormType: WormType;
  readonly wormDriveMode: WormDriveMode;
  readonly wormStarts: number;
  readonly wormWheelTeeth: number;
  readonly wormTargetRatio: number;
  readonly wormUnitMode: WormUnitMode;
  readonly wormModule: number;
  readonly wormDp: number;
  readonly wormPressureAngle: WormPressureAngle;
  readonly wormQMode: WormQMode;
  readonly wormQ: string;
  readonly wormPitchDia: number;
  readonly wormLeadAngleDeg: number;
  readonly wormCenterDist: number;
  readonly wormHand: WormHand;
  readonly wormEase: number;
  readonly wormFrictionMat: WormFrictionMat;
  readonly wormBuildLayout: WormBuildLayout;
  readonly wormLength: number;
  readonly wormChamfer: number;
  readonly wormBoreType: WormBoreType;
  readonly wormBoreDia: number;
  readonly wormHubEnabled: boolean;
  readonly wormHubDia: number;
  readonly wormHubLength: number;
  readonly wheelFaceWidth: number;
  readonly wheelFaceWidthAuto: boolean;
  readonly wheelThroatFaceWidth: number;
  readonly wheelWrapAngleDeg: number;
  readonly wheelThroatOverride: boolean;
  readonly wheelThroatDia: number;
  readonly wheelThroatRadius: number;
  readonly wheelOutsideDia: number;
  readonly wheelChamfer: number;
  readonly wheelBoreType: WormBoreType;
  readonly wheelBoreDia: number;
  readonly wheelHubEnabled: boolean;
  readonly wheelHubDia: number;
  readonly wheelHubLength: number;
};

export type WormGearGeometry = {
  readonly dims: WormGearDims;
  readonly moduleMm: number;
  readonly z1: number;
  readonly z2: number;
  readonly ratio: number;
  readonly q: number;
  readonly d1: number;
  readonly r1: number;
  readonly ra1: number;
  readonly rf1: number;
  readonly d2: number;
  readonly r2: number;
  readonly ra2: number;
  readonly rf2: number;
  readonly throatDiaNomMm: number;
  readonly throatRadiusNomMm: number;
  readonly throatDiaMm: number;
  readonly throatRadiusMm: number;
  readonly wrapAngleDeg: number;
  readonly wrapAngleRad: number;
  readonly recommendedFaceWidthMm: number;
  readonly effectiveWheelFaceWidthMm: number;
  readonly throatHalfChordMm: number;
  readonly wheelOuterDiaNomMm: number;
  readonly wheelOuterDiaMm: number;
  readonly wheelOuterRadiusMm: number;
  readonly axialPitchMm: number;
  readonly leadMm: number;
  readonly leadAngleRad: number;
  readonly leadAngleDeg: number;
  readonly alphaDeg: 14.5 | 20 | 25;
  readonly alphaRad: number;
  readonly alphaNRad: number;
  readonly centerDistNomMm: number;
  readonly centerDistEffMm: number;
  readonly frictionMu: number;
  readonly frictionAngleDeg: number;
  readonly staticallySelfLocking: boolean;
};

export const WORM_GEAR_DEFAULTS: WormGearDims = {
  wormType: 'cylindrical',
  wormDriveMode: 'teeth',
  wormStarts: 1,
  wormWheelTeeth: 30,
  wormTargetRatio: 30,
  wormUnitMode: 'module',
  wormModule: 1.5,
  wormDp: 16,
  wormPressureAngle: '20',
  wormQMode: 'q',
  wormQ: '10',
  wormPitchDia: 15,
  wormLeadAngleDeg: 5.71,
  wormCenterDist: 30,
  wormHand: 'right',
  wormEase: 0.2,
  wormFrictionMat: 'pla',
  wormBuildLayout: 'separate',
  wormLength: 24,
  wormChamfer: 0.3,
  wormBoreType: 'd-flat',
  wormBoreDia: 5,
  wormHubEnabled: false,
  wormHubDia: 10,
  wormHubLength: 6,
  wheelFaceWidth: 10,
  wheelFaceWidthAuto: true,
  wheelThroatFaceWidth: 10,
  wheelWrapAngleDeg: 75,
  wheelThroatOverride: false,
  wheelThroatDia: 48,
  wheelThroatRadius: 6,
  wheelOutsideDia: 49.5,
  wheelChamfer: 0.3,
  wheelBoreType: 'd-flat',
  wheelBoreDia: 5,
  wheelHubEnabled: false,
  wheelHubDia: 16,
  wheelHubLength: 6,
};

const FRICTION_MU: Readonly<Record<WormFrictionMat, number>> = {
  pla: 0.25,
  petg: 0.2,
  greased: 0.05,
};

function numVal(
  v: Readonly<Record<string, number | string | boolean>>,
  k: string,
  fallback: number,
): number {
  const raw = v[k];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

function boreVal(raw: unknown): WormBoreType {
  return raw === 'round' || raw === 'keyway' || raw === 'hex' ? raw : 'd-flat';
}

export function readWormGearDims(
  v: Readonly<Record<string, number | string | boolean>>,
): WormGearDims {
  const wormDriveMode: WormDriveMode = v.wormDriveMode === 'ratio' ? 'ratio' : 'teeth';
  const wormUnitMode: WormUnitMode = v.wormUnitMode === 'dp' ? 'dp' : 'module';
  const wormPressureAngle: WormPressureAngle =
    v.wormPressureAngle === '14.5' || v.wormPressureAngle === '25' ? v.wormPressureAngle : '20';
  const rawQMode = v.wormQMode;
  const wormQMode: WormQMode =
    rawQMode === 'pitch-dia' || rawQMode === 'lead-angle' || rawQMode === 'center-distance'
      ? rawQMode
      : 'q';
  const rawQ = String(v.wormQ ?? WORM_GEAR_DEFAULTS.wormQ);
  const wormQ = rawQ === '8' || rawQ === '12.5' || rawQ === '16' ? rawQ : '10';
  const wormHand: WormHand = v.wormHand === 'left' ? 'left' : 'right';
  const rawMat = v.wormFrictionMat;
  const wormFrictionMat: WormFrictionMat =
    rawMat === 'petg' || rawMat === 'greased' ? rawMat : 'pla';
  const wormBuildLayout: WormBuildLayout =
    v.wormBuildLayout === 'print-in-place' ? 'print-in-place' : 'separate';

  const wormType: WormType =
    v.wormType === 'single-enveloping' ? 'single-enveloping' : 'cylindrical';

  return {
    wormType,
    wormDriveMode,
    wormStarts: Math.max(1, Math.min(6, Math.round(numVal(v, 'wormStarts', 1)))),
    wormWheelTeeth: Math.max(6, Math.round(numVal(v, 'wormWheelTeeth', 30))),
    wormTargetRatio: numVal(v, 'wormTargetRatio', 30),
    wormUnitMode,
    wormModule: numVal(v, 'wormModule', WORM_GEAR_DEFAULTS.wormModule),
    wormDp: numVal(v, 'wormDp', WORM_GEAR_DEFAULTS.wormDp),
    wormPressureAngle,
    wormQMode,
    wormQ,
    wormPitchDia: numVal(v, 'wormPitchDia', WORM_GEAR_DEFAULTS.wormPitchDia),
    wormLeadAngleDeg: numVal(v, 'wormLeadAngleDeg', WORM_GEAR_DEFAULTS.wormLeadAngleDeg),
    wormCenterDist: numVal(v, 'wormCenterDist', WORM_GEAR_DEFAULTS.wormCenterDist),
    wormHand,
    wormEase: numVal(v, 'wormEase', WORM_GEAR_DEFAULTS.wormEase),
    wormFrictionMat,
    wormBuildLayout,
    wormLength: numVal(v, 'wormLength', WORM_GEAR_DEFAULTS.wormLength),
    wormChamfer: numVal(v, 'wormChamfer', WORM_GEAR_DEFAULTS.wormChamfer),
    wormBoreType: boreVal(v.wormBoreType),
    wormBoreDia: numVal(v, 'wormBoreDia', WORM_GEAR_DEFAULTS.wormBoreDia),
    wormHubEnabled: Boolean(v.wormHubEnabled),
    wormHubDia: numVal(v, 'wormHubDia', WORM_GEAR_DEFAULTS.wormHubDia),
    wormHubLength: numVal(v, 'wormHubLength', WORM_GEAR_DEFAULTS.wormHubLength),
    wheelFaceWidth: numVal(v, 'wheelFaceWidth', WORM_GEAR_DEFAULTS.wheelFaceWidth),
    wheelFaceWidthAuto:
      v.wheelFaceWidthAuto === undefined
        ? WORM_GEAR_DEFAULTS.wheelFaceWidthAuto
        : Boolean(v.wheelFaceWidthAuto),
    wheelThroatFaceWidth: numVal(
      v,
      'wheelThroatFaceWidth',
      WORM_GEAR_DEFAULTS.wheelThroatFaceWidth,
    ),
    wheelWrapAngleDeg: numVal(v, 'wheelWrapAngleDeg', WORM_GEAR_DEFAULTS.wheelWrapAngleDeg),
    wheelThroatOverride: Boolean(v.wheelThroatOverride),
    wheelThroatDia: numVal(v, 'wheelThroatDia', WORM_GEAR_DEFAULTS.wheelThroatDia),
    wheelThroatRadius: numVal(v, 'wheelThroatRadius', WORM_GEAR_DEFAULTS.wheelThroatRadius),
    wheelOutsideDia: numVal(v, 'wheelOutsideDia', WORM_GEAR_DEFAULTS.wheelOutsideDia),
    wheelChamfer: numVal(v, 'wheelChamfer', WORM_GEAR_DEFAULTS.wheelChamfer),
    wheelBoreType: boreVal(v.wheelBoreType),
    wheelBoreDia: numVal(v, 'wheelBoreDia', WORM_GEAR_DEFAULTS.wheelBoreDia),
    wheelHubEnabled: Boolean(v.wheelHubEnabled),
    wheelHubDia: numVal(v, 'wheelHubDia', WORM_GEAR_DEFAULTS.wheelHubDia),
    wheelHubLength: numVal(v, 'wheelHubLength', WORM_GEAR_DEFAULTS.wheelHubLength),
  };
}

export function resolveBoreInscribedDia(boreType: WormBoreType, boreDia: number): number {
  if (boreType === 'd-flat') {
    const flatDepth = Math.max(0.2, Math.min(1.5, boreDia * 0.1));
    return Math.max(1.2, boreDia - 2 * flatDepth);
  }
  return boreDia;
}

export function resolveBoreOuterMaxRadius(boreType: WormBoreType, boreDia: number): number {
  if (boreType === 'hex') return boreDia / Math.sqrt(3);
  if (boreType === 'keyway') {
    const kwDepth = Math.max(0.5, Math.min(3.5, boreDia * 0.18));
    return boreDia / 2 + kwDepth;
  }
  return boreDia / 2;
}

function computeThroatMetrics(
  dims: WormGearDims,
  moduleMm: number,
  q: number,
  d1: number,
  d2: number,
  ra2: number,
) {
  const isSingleEnv = dims.wormType === 'single-enveloping';
  const throatDiaNomMm = d2 + 2 * moduleMm;
  const throatRadiusNomMm = Math.max(0.5 * moduleMm, d1 / 2 - moduleMm);
  const throatDiaMm =
    isSingleEnv && dims.wheelThroatOverride ? dims.wheelThroatDia : throatDiaNomMm;
  const throatRadiusMm =
    isSingleEnv && dims.wheelThroatOverride ? dims.wheelThroatRadius : throatRadiusNomMm;
  const wrapAngleDeg = dims.wheelWrapAngleDeg;
  const wrapAngleRad = (wrapAngleDeg * Math.PI) / 180;
  const recommendedFaceWidthMm =
    Math.round(2 * moduleMm * Math.sqrt(Math.max(1, q + 1)) * 1000) / 1000;
  const effectiveWheelFaceWidthMm = isSingleEnv
    ? dims.wheelFaceWidthAuto
      ? recommendedFaceWidthMm
      : dims.wheelThroatFaceWidth
    : dims.wheelFaceWidth;
  const throatHalfChordMm = Math.min(
    effectiveWheelFaceWidthMm * 0.5,
    throatRadiusMm * Math.sin(wrapAngleRad * 0.5),
  );
  const sinPhi = Math.min(0.98, throatHalfChordMm / Math.max(1e-4, throatRadiusMm));
  const flareAtWrapMm = throatRadiusMm * (1 - Math.cos(Math.asin(sinPhi)));
  const wheelOuterDiaNomMm = throatDiaMm + Math.min(moduleMm, 2 * flareAtWrapMm);
  const wheelOuterDiaMm = isSingleEnv
    ? dims.wheelThroatOverride
      ? dims.wheelOutsideDia
      : wheelOuterDiaNomMm
    : 2 * ra2;
  return {
    throatDiaNomMm,
    throatRadiusNomMm,
    throatDiaMm,
    throatRadiusMm,
    wrapAngleDeg,
    wrapAngleRad,
    recommendedFaceWidthMm,
    effectiveWheelFaceWidthMm,
    throatHalfChordMm,
    wheelOuterDiaNomMm,
    wheelOuterDiaMm,
    wheelOuterRadiusMm: wheelOuterDiaMm * 0.5,
  };
}

export function computeWormGearGeometry(dims: WormGearDims): WormGearGeometry {
  const moduleMm = dims.wormUnitMode === 'dp' ? 25.4 / Math.max(1, dims.wormDp) : dims.wormModule;
  const z1 = dims.wormStarts;
  const z2 =
    dims.wormDriveMode === 'ratio'
      ? Math.max(10, Math.round(dims.wormTargetRatio * z1))
      : dims.wormWheelTeeth;
  const ratio = z2 / z1;

  let q = Number.parseFloat(dims.wormQ) || 10;
  if (dims.wormQMode === 'pitch-dia') {
    q = dims.wormPitchDia / Math.max(0.1, moduleMm);
  } else if (dims.wormQMode === 'lead-angle') {
    const tanG = Math.tan((Math.max(0.5, Math.min(45, dims.wormLeadAngleDeg)) * Math.PI) / 180);
    q = z1 / Math.max(1e-4, tanG);
  } else if (dims.wormQMode === 'center-distance') {
    q = (2 * dims.wormCenterDist) / Math.max(0.1, moduleMm) - z2;
  }

  const d1 = q * moduleMm;
  const r1 = d1 / 2;
  const ra1 = r1 + moduleMm;
  const rf1 = r1 - 1.2 * moduleMm;

  const d2 = moduleMm * z2;
  const r2 = d2 / 2;
  const ra2 = r2 + moduleMm;
  const rf2 = r2 - 1.25 * moduleMm;

  const throat = computeThroatMetrics(dims, moduleMm, q, d1, d2, ra2);

  const axialPitchMm = Math.PI * moduleMm;
  const leadMm = axialPitchMm * z1;
  const leadAngleRad = Math.atan2(z1, Math.max(1e-4, q));
  const leadAngleDeg = (leadAngleRad * 180) / Math.PI;

  const alphaDeg: 14.5 | 20 | 25 =
    dims.wormPressureAngle === '14.5' ? 14.5 : dims.wormPressureAngle === '25' ? 25 : 20;
  const alphaRad = (alphaDeg * Math.PI) / 180;
  const alphaNRad = Math.atan(Math.tan(alphaRad) * Math.cos(leadAngleRad));

  const centerDistNomMm = (moduleMm * (q + z2)) / 2;
  const centerDistEffMm = centerDistNomMm + dims.wormEase;

  const frictionMu = FRICTION_MU[dims.wormFrictionMat];
  const frictionAngleRad = Math.atan(frictionMu / Math.max(0.1, Math.cos(alphaNRad)));
  const frictionAngleDeg = (frictionAngleRad * 180) / Math.PI;
  const staticallySelfLocking = leadAngleRad <= frictionAngleRad;

  return {
    dims,
    moduleMm,
    z1,
    z2,
    ratio,
    q,
    d1,
    r1,
    ra1,
    rf1,
    d2,
    r2,
    ra2,
    rf2,
    ...throat,
    axialPitchMm,
    leadMm,
    leadAngleRad,
    leadAngleDeg,
    alphaDeg,
    alphaRad,
    alphaNRad,
    centerDistNomMm,
    centerDistEffMm,
    frictionMu,
    frictionAngleDeg,
    staticallySelfLocking,
  };
}

function validateThroatParams(geo: WormGearGeometry, errors: string[]): void {
  const d = geo.dims;
  if (d.wormType !== 'single-enveloping') return;
  if (d.wheelWrapAngleDeg < 60 || d.wheelWrapAngleDeg > 90) {
    errors.push('Wrap (face) angle must be between 60 and 90 degrees.');
  }
  if (geo.throatRadiusMm < 0.8) {
    errors.push('Throat radius rt must be at least 0.8 mm.');
  }
  if (geo.throatDiaMm <= 2 * geo.rf2 + 1.2 * geo.moduleMm) {
    errors.push('Throat diameter dt must exceed wheel root diameter plus tooth depth.');
  }
  if (geo.throatDiaMm > 2 * (geo.centerDistEffMm - geo.rf1) + 0.5) {
    errors.push('Throat diameter dt clips into the cylindrical worm core.');
  }
  if (geo.wheelOuterDiaMm < geo.throatDiaMm) {
    errors.push('Wheel outside diameter must be at least throat diameter dt.');
  }
}

function validateWormCoreParams(geo: WormGearGeometry, errors: string[]): void {
  const d = geo.dims;
  if (geo.moduleMm < 0.4 || geo.moduleMm > 10) {
    errors.push('Effective module must stay between 0.4 mm and 10 mm.');
  }
  if (geo.z1 < 1 || geo.z1 > 6) {
    errors.push('Worm starts must be between 1 and 6.');
  }
  if (geo.z2 < 12 || geo.z2 > 120) {
    errors.push('Wheel teeth must be between 12 and 120.');
  }
  if (!Number.isFinite(geo.q) || geo.q < 4 || geo.q > 32) {
    errors.push(
      `Solved diameter quotient q=${geo.q.toFixed(2)} is out of range (must be 4..32; adjust pitch dia, lead angle, or center distance).`,
    );
  }
  if (geo.rf1 <= 1.2) {
    errors.push('Worm root radius is too small; raise q, pitch diameter, or module.');
  }
  if (geo.rf2 <= 1.5) {
    errors.push('Wheel root radius is too small; raise wheel teeth or module.');
  }
  if (d.wormEase < 0.02 || d.wormEase > 0.6 * geo.moduleMm) {
    errors.push('Ease / backlash must leave positive tooth thickness.');
  }
  if (d.wormLength < 2 * geo.axialPitchMm) {
    errors.push(
      `Worm length must be at least 2 axial pitches (${(2 * geo.axialPitchMm).toFixed(1)} mm).`,
    );
  }
  if (geo.effectiveWheelFaceWidthMm < 3 || geo.effectiveWheelFaceWidthMm > 80) {
    errors.push('Wheel face width must be between 3 mm and 80 mm.');
  }
  validateThroatParams(geo, errors);
  if (d.wormChamfer < 0 || d.wormChamfer >= Math.min(geo.moduleMm * 0.65, d.wormLength * 0.25)) {
    errors.push('Worm chamfer must stay under 0.65 x module.');
  }
  if (
    d.wheelChamfer < 0 ||
    d.wheelChamfer >= Math.min(geo.moduleMm * 0.65, geo.effectiveWheelFaceWidthMm * 0.35)
  ) {
    errors.push('Wheel chamfer must stay under 35% of face width and 0.65 x module.');
  }
}

function validateWormBoreAndHubDims(geo: WormGearGeometry, errors: string[]): void {
  const d = geo.dims;
  const wormBoreR = resolveBoreOuterMaxRadius(d.wormBoreType, d.wormBoreDia);
  if (d.wormBoreDia < 1.5 || wormBoreR >= geo.rf1 - 0.8) {
    errors.push('Worm bore cuts into worm root diameter; reduce worm bore or increase q.');
  }
  const wheelBoreR = resolveBoreOuterMaxRadius(d.wheelBoreType, d.wheelBoreDia);
  if (d.wheelBoreDia < 1.5 || wheelBoreR >= geo.rf2 - 1.0) {
    errors.push('Wheel bore cuts into wheel root diameter; reduce wheel bore or raise z2.');
  }

  if (d.wormHubEnabled) {
    if (d.wormHubDia <= wormBoreR * 2 + 1.2) {
      errors.push('Worm hub diameter must leave at least 0.6 mm wall around the bore.');
    }
    if (d.wormHubDia >= 2 * geo.rf1 - 0.2) {
      errors.push('Worm hub diameter must stay inside the worm root diameter.');
    }
  }
  if (d.wheelHubEnabled) {
    if (d.wheelHubDia <= wheelBoreR * 2 + 1.2) {
      errors.push('Wheel hub diameter must leave at least 0.6 mm wall around the bore.');
    }
    if (d.wheelHubDia >= 2 * geo.rf2 - 0.4) {
      errors.push('Wheel hub diameter must stay inside the wheel root diameter.');
    }
  }

  if (d.wormBuildLayout === 'print-in-place') {
    const wPin = resolveBoreInscribedDia(d.wormBoreType, d.wormBoreDia) - 2 * d.wormEase;
    const gPin = resolveBoreInscribedDia(d.wheelBoreType, d.wheelBoreDia) - 2 * d.wormEase;
    if (wPin < 2.0 || gPin < 2.0) {
      errors.push(
        'Print-in-place frame needs shaft bores large enough for a >= 2 mm journal pin after ease clearance.',
      );
    }
  }
}

function pushWormWarnings(geo: WormGearGeometry, warnings: string[]): void {
  const d = geo.dims;
  const matLabel =
    d.wormFrictionMat === 'pla'
      ? 'PLA (μ=0.25)'
      : d.wormFrictionMat === 'petg'
        ? 'PETG (μ=0.20)'
        : 'Greased (μ=0.05)';
  if (geo.staticallySelfLocking) {
    warnings.push(
      `Self-locking check (${matLabel}): lead ${geo.leadAngleDeg.toFixed(2)}° <= friction angle ${geo.frictionAngleDeg.toFixed(2)}° — resists back-drive statically, NOT a dependable brake under vibration or wear.`,
    );
  } else {
    warnings.push(
      `Self-locking check (${matLabel}): lead ${geo.leadAngleDeg.toFixed(2)}° > friction angle ${geo.frictionAngleDeg.toFixed(2)}° — WILL back-drive; NOT a dependable brake.`,
    );
  }
  if (geo.z2 < 17 && geo.alphaDeg <= 20) {
    warnings.push(`Wheel teeth ${String(geo.z2)} < 17 may experience involute undercut.`);
  }
  if (d.wormLength < 2 * geo.leadMm) {
    warnings.push('Short worm length: consider at least 2 full leads for full engagement.');
  }
}

export function validateWormGearDims(geo: WormGearGeometry): {
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];
  validateWormCoreParams(geo, errors);
  validateWormBoreAndHubDims(geo, errors);
  pushWormWarnings(geo, warnings);
  return { errors, warnings };
}
