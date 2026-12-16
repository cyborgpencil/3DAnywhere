import type { ParametricContourBuildSpec, ParametricContourSegment } from '@3da/core';
import { r3 } from './ruggedBoxDims';

export type GearType = 'spur' | 'helical' | 'herringbone' | 'rack';

export function isHelicalGearType(gearType: GearType): boolean {
  return gearType === 'helical' || gearType === 'herringbone';
}
export type GearHelixHand = 'right' | 'left';
export type GearSizeMode = 'module' | 'pitch-diameter';
export type GearPressureAngle = '20' | '14.5' | '25';
export type GearBoreType = 'round' | 'd-flat' | 'keyway' | 'hex';

export type GearDims = {
  readonly gearType: GearType;
  readonly helixAngleDeg: number;
  readonly helixHand: GearHelixHand;
  readonly sizeMode: GearSizeMode;
  readonly module: number;
  readonly pitchDia: number;
  readonly teeth: number;
  readonly pressureAngleDeg: 20 | 14.5 | 25;
  readonly faceWidth: number;
  readonly profileShift: number;
  readonly easeBacklash: number;
  readonly toothChamfer: number;
  readonly boreType: GearBoreType;
  readonly boreDia: number;
  readonly dFlatDepth: number;
  readonly keywayWidth: number;
  readonly keywayDepth: number;
  readonly hubEnabled: boolean;
  readonly hubDia: number;
  readonly hubLength: number;
  readonly lighteningHoles: number;
};

export type GearGeometry = {
  readonly dims: GearDims;
  readonly moduleMm: number;
  readonly normalModuleMm: number;
  readonly transverseModuleMm: number;
  readonly transverseAlphaRad: number;
  readonly helixAngleRad: number;
  readonly totalTwistRad: number;
  readonly pitchDia: number;
  readonly outsideDia: number;
  readonly rootDia: number;
  readonly baseDia: number;
  readonly rp: number;
  readonly rb: number;
  readonly ra: number;
  readonly rf: number;
  readonly alphaRad: number;
  readonly pitchToothThickness: number;
  readonly undercutMinTeeth: number;
  readonly hasUndercutRisk: boolean;
  readonly minShiftForNoUndercut: number;
  readonly holeRingRadius: number;
  readonly holeDia: number;
};

export const GEAR_DEFAULTS: GearDims = {
  gearType: 'spur',
  helixAngleDeg: 20,
  helixHand: 'right',
  sizeMode: 'module',
  module: 1.5,
  pitchDia: 30,
  teeth: 20,
  pressureAngleDeg: 20,
  faceWidth: 8,
  profileShift: 0,
  easeBacklash: 0.15,
  toothChamfer: 0.3,
  boreType: 'd-flat',
  boreDia: 5,
  dFlatDepth: 0.5,
  keywayWidth: 2,
  keywayDepth: 1,
  hubEnabled: false,
  hubDia: 14,
  hubLength: 6,
  lighteningHoles: 0,
};

function numVal(
  v: Readonly<Record<string, number | string | boolean>>,
  k: string,
  fallback: number,
): number {
  const raw = v[k];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

export function readGearDims(v: Readonly<Record<string, number | string | boolean>>): GearDims {
  const rawType = v.gearType;
  const gearType: GearType =
    rawType === 'helical' || rawType === 'herringbone' || rawType === 'rack' ? rawType : 'spur';
  const helixHand: GearHelixHand = v.helixHand === 'left' ? 'left' : 'right';
  const sizeMode: GearSizeMode = v.sizeMode === 'pitch-diameter' ? 'pitch-diameter' : 'module';
  const pressureAngleDeg: 20 | 14.5 | 25 =
    v.pressureAngle === '14.5' ? 14.5 : v.pressureAngle === '25' ? 25 : 20;
  const rawBore = v.boreType;
  const boreType: GearBoreType =
    rawBore === 'round' || rawBore === 'keyway' || rawBore === 'hex' ? rawBore : 'd-flat';
  return {
    gearType,
    helixAngleDeg: numVal(v, 'helixAngle', GEAR_DEFAULTS.helixAngleDeg),
    helixHand,
    sizeMode,
    module: numVal(v, 'module', GEAR_DEFAULTS.module),
    pitchDia: numVal(v, 'pitchDia', GEAR_DEFAULTS.pitchDia),
    teeth: Math.round(numVal(v, 'teeth', GEAR_DEFAULTS.teeth)),
    pressureAngleDeg,
    faceWidth: numVal(v, 'faceWidth', GEAR_DEFAULTS.faceWidth),
    profileShift: numVal(v, 'profileShift', GEAR_DEFAULTS.profileShift),
    easeBacklash: numVal(v, 'easeBacklash', GEAR_DEFAULTS.easeBacklash),
    toothChamfer: numVal(v, 'toothChamfer', GEAR_DEFAULTS.toothChamfer),
    boreType,
    boreDia: numVal(v, 'boreDia', GEAR_DEFAULTS.boreDia),
    dFlatDepth: numVal(v, 'dFlatDepth', GEAR_DEFAULTS.dFlatDepth),
    keywayWidth: numVal(v, 'keywayWidth', GEAR_DEFAULTS.keywayWidth),
    keywayDepth: numVal(v, 'keywayDepth', GEAR_DEFAULTS.keywayDepth),
    hubEnabled: Boolean(v.hubEnabled),
    hubDia: numVal(v, 'hubDia', GEAR_DEFAULTS.hubDia),
    hubLength: numVal(v, 'hubLength', GEAR_DEFAULTS.hubLength),
    lighteningHoles: Math.max(0, Math.round(numVal(v, 'lighteningHoles', 0))),
  };
}

export function involuteAlpha(phiRad: number): number {
  return Math.tan(phiRad) - phiRad;
}

export function computeGearGeometry(dims: GearDims): GearGeometry {
  const z = Math.max(3, dims.teeth);
  const isHelical = isHelicalGearType(dims.gearType);
  const helixAngleRad = isHelical ? (dims.helixAngleDeg * Math.PI) / 180 : 0;
  const cosB = Math.cos(helixAngleRad);
  const tanB = Math.tan(helixAngleRad);
  const mt = dims.sizeMode === 'pitch-diameter' ? dims.pitchDia / z : dims.module / cosB;
  const mn = dims.sizeMode === 'pitch-diameter' ? mt * cosB : dims.module;
  const d = mt * z;
  const rp = d / 2;
  const alphaNormalRad = (dims.pressureAngleDeg * Math.PI) / 180;
  const alphaRad = isHelical ? Math.atan(Math.tan(alphaNormalRad) / cosB) : alphaNormalRad;
  const rb = rp * Math.cos(alphaRad);
  const ha = mn * (1 + dims.profileShift);
  const hf = mn * (1.25 - dims.profileShift);
  const ra = rp + ha;
  const rf = rp - hf;
  const sPitch =
    mt * (Math.PI / 2 + 2 * dims.profileShift * Math.tan(alphaNormalRad)) -
    dims.easeBacklash / cosB;
  const sinN = Math.sin(alphaNormalRad);
  const cosB3 = cosB * cosB * cosB;
  const undercutMinTeeth = Math.ceil((2 * cosB3) / (sinN * sinN));
  const minShiftForNoUndercut = Math.max(0, 1 - (z * sinN * sinN) / (2 * cosB3));
  const hasUndercutRisk = z < undercutMinTeeth && dims.profileShift < minShiftForNoUndercut - 1e-3;
  const handSign = dims.helixHand === 'left' ? -1 : 1;
  const axialHalf = dims.gearType === 'herringbone' ? dims.faceWidth * 0.5 : dims.faceWidth;
  const totalTwistRad = isHelical ? (handSign * axialHalf * tanB) / rp : 0;
  const rInnerWeb = Math.max(
    dims.hubEnabled
      ? dims.hubDia / 2
      : dims.boreDia / 2 + (dims.boreType === 'keyway' ? dims.keywayDepth : 0),
    dims.boreDia / 2,
  );
  const rOuterWeb = rf - Math.max(1.2, 0.8 * mt);
  const holeRingRadius = (rInnerWeb + rOuterWeb) / 2;
  const radialBand = rOuterWeb - rInnerWeb;
  const nHoles = Math.max(1, dims.lighteningHoles);
  const chordSpace = 2 * holeRingRadius * Math.sin(Math.PI / nHoles);
  const holeDia = Math.min(radialBand * 0.62, chordSpace * 0.6);
  return {
    dims,
    moduleMm: mn,
    normalModuleMm: mn,
    transverseModuleMm: mt,
    transverseAlphaRad: alphaRad,
    helixAngleRad,
    totalTwistRad,
    pitchDia: d,
    outsideDia: 2 * ra,
    rootDia: 2 * rf,
    baseDia: 2 * rb,
    rp,
    rb,
    ra,
    rf,
    alphaRad,
    pitchToothThickness: sPitch,
    undercutMinTeeth,
    hasUndercutRisk,
    minShiftForNoUndercut,
    holeRingRadius,
    holeDia,
  };
}

function validateBoreAndHub(geo: GearGeometry, errors: string[]): void {
  const d = geo.dims;
  const effectiveBoreMaxR =
    d.boreType === 'keyway'
      ? d.boreDia / 2 + d.keywayDepth
      : d.boreType === 'hex'
        ? d.boreDia / Math.sqrt(3)
        : d.boreDia / 2;
  if (d.boreDia < 1.5) errors.push('Bore diameter must be at least 1.5 mm.');
  if (effectiveBoreMaxR >= geo.rf - 0.8) {
    errors.push('Bore cuts into gear root circle; increase teeth/module or reduce bore size.');
  }
  if (d.boreType === 'd-flat' && (d.dFlatDepth <= 0.05 || d.dFlatDepth >= d.boreDia * 0.45)) {
    errors.push('D-flat depth must be between 0.05 mm and 45% of bore diameter.');
  }
  if (d.boreType === 'keyway') {
    if (d.keywayWidth <= 0.3 || d.keywayWidth >= d.boreDia * 0.85) {
      errors.push('Keyway width must fit inside the bore diameter.');
    }
    if (d.keywayDepth <= 0.2 || d.keywayDepth >= d.boreDia) {
      errors.push('Keyway depth must be positive and smaller than bore diameter.');
    }
  }
  if (d.hubEnabled) {
    if (d.hubDia <= effectiveBoreMaxR * 2 + 1.2) {
      errors.push('Hub diameter must leave at least 0.6 mm wall around the bore.');
    }
    if (d.hubDia >= geo.rootDia - 0.4) {
      errors.push('Hub diameter must stay inside the tooth root diameter.');
    }
    if (d.hubLength < 0.5) errors.push('Hub length must be at least 0.5 mm.');
  }
}

export function validateGearDims(geo: GearGeometry): {
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];
  const d = geo.dims;
  if (d.teeth < 6 || d.teeth > 100) errors.push('Tooth count must be between 6 and 100.');
  if (geo.moduleMm < 0.4 || geo.moduleMm > 12) errors.push('Effective module must be 0.4..12 mm.');
  if (d.faceWidth < 1.5 || d.faceWidth > 100) errors.push('Face width must be 1.5..100 mm.');
  if (isHelicalGearType(d.gearType) && (d.helixAngleDeg < 5 || d.helixAngleDeg > 45)) {
    errors.push('Helix angle must be between 5 and 45 degrees.');
  }
  if (d.gearType === 'herringbone' && d.faceWidth * 0.5 <= d.toothChamfer + 0.5) {
    errors.push('Herringbone face width must leave positive helical halves beyond tooth chamfers.');
  }
  if (d.easeBacklash < 0 || d.easeBacklash > 0.6 * geo.moduleMm) {
    errors.push('Ease backlash must leave positive tooth thickness.');
  }
  if (geo.pitchToothThickness <= Math.max(0.25, geo.transverseModuleMm * 0.35)) {
    errors.push('Tooth thickness at pitch circle is too thin for reliable extrusion.');
  }
  if (geo.rf <= 1) errors.push('Root circle is too small for this tooth count and profile shift.');
  if (d.toothChamfer < 0 || d.toothChamfer >= Math.min(d.faceWidth * 0.4, geo.moduleMm * 0.7)) {
    errors.push('Tooth edge chamfer must stay under 40% of face width and 0.7 x module.');
  }
  validateBoreAndHub(geo, errors);
  if (d.lighteningHoles > 0 && geo.holeDia < 2) {
    errors.push('Not enough radial web space for lightening holes; disable or enlarge gear.');
  }
  if (geo.hasUndercutRisk) {
    warnings.push(
      `Undercut warning: ${String(d.teeth)} teeth at ${String(d.pressureAngleDeg)}° (under ${String(geo.undercutMinTeeth)}) — raise Profile shift >= +${geo.minShiftForNoUndercut.toFixed(2)} to avoid root undercut.`,
    );
  }
  return { errors, warnings };
}

function translatePt(
  x: number,
  y: number,
  cx: number,
  cy: number,
): { readonly x: number; readonly y: number } {
  return { x: r3(cx + x), y: r3(cy + y) };
}

function polarPoint(
  radius: number,
  angleRad: number,
  cx = 0,
  cy = 0,
): { readonly x: number; readonly y: number } {
  return translatePt(radius * Math.cos(angleRad), radius * Math.sin(angleRad), cx, cy);
}

/** Builds a strictly star-shaped, CCW involute spur gear perimeter with uniform vertex count. */
export function buildSpurGearContour(
  geo: GearGeometry,
  opts?: {
    readonly insetMm?: number | undefined;
    readonly rotationRad?: number | undefined;
    readonly cx?: number | undefined;
    readonly cy?: number | undefined;
  },
): ParametricContourBuildSpec {
  const c = opts?.insetMm ?? 0;
  const rot = opts?.rotationRad ?? 0;
  const cx = opts?.cx ?? 0;
  const cy = opts?.cy ?? 0;
  const z = geo.dims.teeth;
  const m = geo.transverseModuleMm;
  const raEff = geo.ra - c;
  const rfEff = geo.rf - c;
  const pitchHalfPitch = Math.PI / z;
  const pitchToothHalf = Math.max(
    0.008,
    (geo.pitchToothThickness - (c > 0 ? (2 * c) / Math.cos(geo.alphaRad) : 0)) / (2 * geo.rp),
  );
  const psi0 = pitchToothHalf + involuteAlpha(geo.alphaRad);
  const halfAngAt = (r: number): number =>
    r <= geo.rb + 1e-6 ? psi0 : psi0 - involuteAlpha(Math.acos(Math.min(1, geo.rb / r)));

  // Clamp addendum radius cleanly if sharp-pointed teeth would cross on inset or high addendum.
  let rTop = raEff;
  if (halfAngAt(rTop) < 0.002) {
    let lo = Math.max(rfEff + 0.05 * m, geo.rb);
    let hi = raEff;
    for (let it = 0; it < 20; it += 1) {
      const mid = (lo + hi) * 0.5;
      if (halfAngAt(mid) > 0.002) lo = mid;
      else hi = mid;
    }
    rTop = lo;
  }

  const rBaseClamped = Math.max(rfEff, geo.rb);
  const rFilletEnd = Math.min(
    rTop - 0.1 * m,
    rBaseClamped + Math.min(0.22 * m, (rTop - rfEff) * 0.14),
  );
  const angFlankStart = Math.min(pitchHalfPitch - 0.012, halfAngAt(rFilletEnd));
  const filletMargin = pitchHalfPitch - angFlankStart;
  const angRootEnd = angFlankStart + filletMargin * 0.35;

  const flankSamples = 4;
  const pts: { readonly x: number; readonly y: number }[] = [];
  for (let k = 0; k < z; k += 1) {
    const cAng = rot + (2 * Math.PI * k) / z;
    // Valley midpoint & right concave root fillet
    pts.push(polarPoint(rfEff, cAng - pitchHalfPitch, cx, cy));
    pts.push(polarPoint(rfEff, cAng - angRootEnd, cx, cy));
    // Right involute flank (bottom to tip)
    for (let i = 0; i < flankSamples; i += 1) {
      const r = rFilletEnd + ((rTop - rFilletEnd) * i) / (flankSamples - 1);
      const a = Math.min(pitchHalfPitch - 0.004, Math.max(0.001, halfAngAt(r)));
      pts.push(polarPoint(r, cAng - a, cx, cy));
    }
    // Exact tooth crest midpoint -> preserves exact OD (e.g., 33.000 mm)
    pts.push(polarPoint(rTop, cAng, cx, cy));
    // Left involute flank (tip to bottom)
    for (let i = flankSamples - 1; i >= 0; i -= 1) {
      const r = rFilletEnd + ((rTop - rFilletEnd) * i) / (flankSamples - 1);
      const a = Math.min(pitchHalfPitch - 0.004, Math.max(0.001, halfAngAt(r)));
      pts.push(polarPoint(r, cAng + a, cx, cy));
    }
    // Left concave root fillet
    pts.push(polarPoint(rfEff, cAng + angRootEnd, cx, cy));
  }
  const start = pts[0] ?? translatePt(0, 0, cx, cy);
  const segments: ParametricContourSegment[] = [
    ...pts.slice(1).map((p) => ({ kind: 'line' as const, to: p })),
    { kind: 'line' as const, to: start },
  ];
  return { start, segments };
}

/** Alias for planar section contour generation on spur, helical, and herringbone gear lofts. */
export const buildGearSectionContour = buildSpurGearContour;

/** Builds a NEMA-style D-flat circular bore contour (+X flat chord) in CCW order. */
export function buildDFlatBoreContour(
  boreDia: number,
  flatDepth: number,
  cx = 0,
  cy = 0,
): ParametricContourBuildSpec {
  const R = boreDia / 2;
  const xFlat = R - flatDepth;
  const yFlat = Math.sqrt(Math.max(1e-6, R * R - xFlat * xFlat));
  const phi = Math.atan2(yFlat, xFlat);
  const topMidAng = 0.5 * (phi + Math.PI);
  const botMidAng = 0.5 * (Math.PI + (2 * Math.PI - phi));
  const topPt = translatePt(xFlat, yFlat, cx, cy);
  const botPt = translatePt(xFlat, -yFlat, cx, cy);
  const leftPt = translatePt(-R, 0, cx, cy);
  return {
    start: topPt,
    segments: [
      { kind: 'arc', mid: polarPoint(R, topMidAng, cx, cy), to: leftPt },
      { kind: 'arc', mid: polarPoint(R, botMidAng, cx, cy), to: botPt },
      { kind: 'line', to: topPt },
    ],
  };
}

/** Builds a circular bore with a DIN-style rectangular keyway slot along +Y in CCW order. */
export function buildKeywayBoreContour(
  boreDia: number,
  keywayWidth: number,
  keywayDepth: number,
  cx = 0,
  cy = 0,
): ParametricContourBuildSpec {
  const R = boreDia / 2;
  const hw = keywayWidth / 2;
  const ySlot = Math.sqrt(Math.max(1e-6, R * R - hw * hw));
  const yTop = R + keywayDepth;
  const phi0 = Math.atan2(ySlot, hw);
  const angLeft = Math.PI - phi0;
  const midLeftAng = 0.5 * (angLeft + 1.5 * Math.PI);
  const midRightAng = 0.5 * (1.5 * Math.PI + 2 * Math.PI + phi0);
  const start = translatePt(hw, ySlot, cx, cy);
  return {
    start,
    segments: [
      { kind: 'line', to: translatePt(hw, yTop, cx, cy) },
      { kind: 'line', to: translatePt(-hw, yTop, cx, cy) },
      { kind: 'line', to: translatePt(-hw, ySlot, cx, cy) },
      { kind: 'arc', mid: polarPoint(R, midLeftAng, cx, cy), to: translatePt(0, -R, cx, cy) },
      { kind: 'arc', mid: polarPoint(R, midRightAng, cx, cy), to: start },
    ],
  };
}
