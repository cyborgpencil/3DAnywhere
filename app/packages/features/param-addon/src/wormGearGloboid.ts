import type { ParametricContourBuildSpec } from '@3da/core';
import type { RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import type { WormGearDims, WormGearGeometry } from './wormGearMath';

export interface GloboidMetrics {
  readonly wormThroatDiaNomMm: number;
  readonly wormThroatDiaMm: number;
  readonly r1Eff: number;
  readonly ra1Eff: number;
  readonly rf1Eff: number;
  readonly wormWrapAngleDeg: number;
  readonly wormWrapAngleRad: number;
  readonly effectiveWormLengthMm: number;
  readonly wormMaxTipRadiusMm: number;
  readonly wormMaxRootRadiusMm: number;
  readonly wheelTeethInContact: number;
}

export function computeGloboidMetrics(
  dims: WormGearDims,
  moduleMm: number,
  z2: number,
  r1Nom: number,
  r2: number,
  ease: number,
): GloboidMetrics {
  const isDoubleEnv = dims.wormType === 'double-enveloping';
  const wormThroatDiaNomMm = 2 * r1Nom;
  const wormThroatDiaMm =
    isDoubleEnv && dims.wormThroatOverride ? dims.wormThroatDia : wormThroatDiaNomMm;
  const r1Eff = wormThroatDiaMm * 0.5;
  const ra1Eff = r1Eff + moduleMm;
  const rf1Eff = r1Eff - 1.2 * moduleMm;
  const wormWrapAngleDeg = dims.wormWrapAngleDeg;
  const wormWrapAngleRad = (wormWrapAngleDeg * Math.PI) / 180;
  const effectiveWormLengthMm = isDoubleEnv
    ? r3(2 * r2 * Math.sin(wormWrapAngleRad * 0.5))
    : dims.wormLength;

  if (!isDoubleEnv) {
    return {
      wormThroatDiaNomMm,
      wormThroatDiaMm,
      r1Eff,
      ra1Eff,
      rf1Eff,
      wormWrapAngleDeg,
      wormWrapAngleRad,
      effectiveWormLengthMm,
      wormMaxTipRadiusMm: ra1Eff,
      wormMaxRootRadiusMm: rf1Eff,
      wheelTeethInContact: 0,
    };
  }

  const centerDistEffMm = r1Eff + r2 + ease;
  const arcTipR = centerDistEffMm - ra1Eff;
  const arcRootR = centerDistEffMm - rf1Eff;
  const xHalf = Math.min(effectiveWormLengthMm * 0.5, Math.max(0.5, 0.92 * arcTipR));
  const wormMaxTipRadiusMm =
    centerDistEffMm - Math.sqrt(Math.max(1e-4, arcTipR * arcTipR - xHalf * xHalf));
  const wormMaxRootRadiusMm =
    centerDistEffMm - Math.sqrt(Math.max(1e-4, arcRootR * arcRootR - xHalf * xHalf));
  const wheelTeethInContact = (z2 * wormWrapAngleDeg) / 360;

  return {
    wormThroatDiaNomMm,
    wormThroatDiaMm,
    r1Eff,
    ra1Eff,
    rf1Eff,
    wormWrapAngleDeg,
    wormWrapAngleRad,
    effectiveWormLengthMm,
    wormMaxTipRadiusMm,
    wormMaxRootRadiusMm,
    wheelTeethInContact,
  };
}

export function validateGloboidParams(geo: WormGearGeometry, errors: string[]): void {
  const d = geo.dims;
  if (d.wormType !== 'double-enveloping') return;
  if (d.wormWrapAngleDeg < 25 || d.wormWrapAngleDeg > 65) {
    errors.push('Globoid worm wrap angle must be between 25 and 65 degrees.');
  }
  if (geo.wormThroatDiaMm <= 2 * 1.2 * geo.moduleMm + 2.4) {
    errors.push('Globoid worm throat diameter is too small for positive root diameter.');
  }
  const arcTipR = geo.centerDistEffMm - geo.ra1;
  if (arcTipR <= 2 || geo.effectiveWormLengthMm * 0.5 > 0.85 * arcTipR) {
    errors.push('Worm wrap angle exceeds maximum geometric enveloping arc on this wheel.');
  }
  if (geo.effectiveWormLengthMm < 1.5 * geo.axialPitchMm) {
    errors.push('Globoid worm wrap angle gives fewer than 1.5 axial pitches of engagement.');
  }
}

function buildHourglassCoreContour(geo: WormGearGeometry): ParametricContourBuildSpec {
  const len = geo.effectiveWormLengthMm;
  const xMin = r3(-len * 0.5);
  const xMax = r3(len * 0.5);
  const rInner = 0.005;
  const rRootEnd = r3(geo.wormMaxRootRadiusMm);
  const rRootMid = r3(geo.rf1);
  return {
    start: { x: xMin, y: rInner },
    segments: [
      { kind: 'line', to: { x: xMin, y: rRootEnd } },
      { kind: 'arc', mid: { x: 0, y: rRootMid }, to: { x: xMax, y: rRootEnd } },
      { kind: 'line', to: { x: xMax, y: rInner } },
      { kind: 'line', to: { x: xMin, y: rInner } },
    ],
  };
}

function buildGloboidThreadContour(
  geo: WormGearGeometry,
  pEff: number,
  hwNom: number,
  rIn: number,
  rOut: number,
): ParametricContourBuildSpec {
  const m = geo.moduleMm;
  const tanA = Math.tan(geo.alphaRad);
  const hwTipTarget = Math.max(0.12 * m, hwNom - (geo.ra1 - geo.r1) * tanA);
  const tMid = Math.max(0.2, Math.min(0.85, (geo.ra1 - rIn) / Math.max(1e-4, rOut - rIn)));
  const hwOut = Math.max(0.08 * m, Math.min(hwTipTarget * 0.52, hwNom * 0.24));
  const hwIn = Math.min(
    0.4 * pEff,
    Math.max(hwOut + 0.15 * m, hwOut + (hwTipTarget - hwOut) / (1 - tMid)),
  );
  const p0 = { x: r3(rIn), y: r3(-hwIn) };
  const p1 = { x: r3(rOut), y: r3(-hwOut) };
  const p2 = { x: r3(rOut), y: r3(hwOut) };
  const p3 = { x: r3(rIn), y: r3(hwIn) };
  return {
    start: p0,
    segments: [
      { kind: 'line', to: p1 },
      { kind: 'line', to: p2 },
      { kind: 'line', to: p3 },
      { kind: 'line', to: p0 },
    ],
  };
}

function buildTipEnvelopeCutContour(geo: WormGearGeometry): ParametricContourBuildSpec {
  const cy = geo.centerDistEffMm;
  const arcTipR = cy - geo.ra1;
  const rTipAt = (x: number): number =>
    r3(cy - Math.sqrt(Math.max(1e-4, arcTipR * arcTipR - x * x)));

  const len = geo.effectiveWormLengthMm;
  const xMin = -len * 0.5;
  const xMax = len * 0.5;
  const xPadMin = r3(xMin - 0.5);
  const xPadMax = r3(xMax + 0.5);
  const rTipEnd = rTipAt(xMax);
  const c =
    geo.dims.wormChamfer > 0.01 ? r3(Math.min(geo.dims.wormChamfer, 0.45 * geo.moduleMm)) : 0;
  const rBase = r3(Math.max(geo.rf1 + 0.2, rTipEnd - c));
  const rCutOut = r3(geo.wormMaxTipRadiusMm + 4.0);

  const segments: ParametricContourBuildSpec['segments'][number][] = [];
  if (c > 0) {
    const xB0 = r3(xMin + c);
    const xB1 = r3(xMax - c);
    segments.push({ kind: 'line', to: { x: xB0, y: rTipAt(xB0) } });
    segments.push({ kind: 'arc', mid: { x: 0, y: r3(geo.ra1) }, to: { x: xB1, y: rTipAt(xB1) } });
    segments.push({ kind: 'line', to: { x: r3(xMax), y: rBase } });
  } else {
    segments.push({
      kind: 'arc',
      mid: { x: 0, y: r3(geo.ra1) },
      to: { x: r3(xMax), y: rTipEnd },
    });
  }
  segments.push({ kind: 'line', to: { x: xPadMax, y: rBase } });
  segments.push({ kind: 'line', to: { x: xPadMax, y: rCutOut } });
  segments.push({ kind: 'line', to: { x: xPadMin, y: rCutOut } });
  segments.push({ kind: 'line', to: { x: xPadMin, y: rBase } });
  segments.push({ kind: 'line', to: { x: r3(xMin), y: rBase } });

  return { start: { x: r3(xMin), y: rBase }, segments };
}

/**
 * Emits a watertight analytical double-enveloping (globoid) worm solid:
 * (1) revolved hourglass root core (`revolveStep`), (2) enveloping helical thread
 * (`helixSweepStep` using effective arc pitch `pEff`), and (3) revolved outer tip
 * envelope + end-chamfer cut (`revolveStep op='cut'`).
 */
export function emitGloboidWormSolid(b: RuggedPlanBuilder, geo: WormGearGeometry): void {
  const { dims } = geo;
  const cy = geo.centerDistEffMm;
  const zMid = geo.effectiveWheelFaceWidthMm * 0.5;
  const seamAng = (23 * Math.PI) / 180;

  const corePlane = b.customPlane('Globoid Core Plane', {
    originMm: { x: 0, y: r3(cy), z: r3(zMid) },
    xAxis: { x: 1, y: 0, z: 0 },
    normal: { x: 0, y: r3(-Math.sin(seamAng)), z: r3(Math.cos(seamAng)) },
  });

  b.revolveStep({
    body: 'worm',
    name: 'Globoid Hourglass Core',
    op: 'new',
    base: 'XY',
    planeId: corePlane,
    axisLine: { start: { x: -10, y: 0 }, end: { x: 10, y: 0 } },
    contours: [buildHourglassCoreContour(geo)],
  });

  const phiMax = geo.wormWrapAngleRad * 0.5;
  const ratioSin = Math.sin(phiMax) / Math.max(1e-4, phiMax);
  const phiStar = Math.acos(Math.min(1, ratioSin));
  const maxPhaseErr = geo.r2 * Math.abs(phiStar - (1 / ratioSin) * Math.sin(phiStar));
  const pEff = geo.axialPitchMm * ratioSin;
  const leadEff = pEff * geo.z1;
  const hwNom = Math.max(0.14 * geo.moduleMm, 0.25 * pEff - 0.25 * dims.wormEase - maxPhaseErr);

  const rIn = Math.max(0.8, geo.rf1 - 0.15 * geo.moduleMm);
  const rOut = geo.wormMaxTipRadiusMm + 0.6;
  const len = geo.effectiveWormLengthMm;
  const nLeads = Math.ceil(len / 2 / leadEff) + 1;
  const xStart = -nLeads * leadEff;
  const totalSpan = 2 * nLeads * leadEff;
  const centerMm = { x: r3(xStart), y: r3(cy), z: r3(zMid) };
  const trimMin = nLeads * leadEff - len / 2;
  const trimMax = nLeads * leadEff + len / 2;

  b.helixSweepStep({
    body: 'worm',
    name: 'Globoid Helical Thread',
    op: 'add',
    contour: buildGloboidThreadContour(geo, pEff, hwNom, rIn, rOut),
    originMm: centerMm,
    xAxis: { x: 0, y: -1, z: 0 },
    normal: { x: 0, y: 0, z: 1 },
    helix: {
      pitchMm: r3(leadEff),
      heightMm: r3(totalSpan),
      radiusMm: r3((rIn + rOut) * 0.5),
      centerMm,
      axis: { x: 1, y: 0, z: 0 },
      leftHand: dims.wormHand === 'left',
      starts: geo.z1,
      trimRangeMm: {
        minAxialMm: r3(trimMin),
        maxAxialMm: r3(trimMax),
        outerRadiusMm: r3(geo.wormMaxTipRadiusMm + 2.5),
      },
    },
  });

  b.revolveStep({
    body: 'worm',
    name: 'Globoid Tip Envelope Cut',
    op: 'cut',
    base: 'XY',
    planeId: corePlane,
    axisLine: { start: { x: -10, y: 0 }, end: { x: 10, y: 0 } },
    contours: [buildTipEnvelopeCutContour(geo)],
  });
}
