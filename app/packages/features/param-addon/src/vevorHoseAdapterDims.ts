import type { ParametricValues } from '@3da/core';
import { r3 } from './ruggedBoxDims';

const RAD_TO_DEG = 180 / Math.PI;
const M5_HOLE_DIA_MM = 5.5;
export const BEAD_OFFSET_FROM_TIP_MM = 18.0;

export type VevorHoseEndShape = 'rectangular' | 'round';

export type VevorHoseAdapterDims = {
  readonly hoseSpigotOD: number;
  readonly hoseSpigotLength: number;
  readonly clampBeadHeight: number;
  readonly wallThickness: number;
  readonly endShape: VevorHoseEndShape;
  readonly rectWidth: number;
  readonly rectHeight: number;
  readonly rectCornerRadius: number;
  readonly roundEndID: number;
  readonly transitionLength: number;
  readonly flangeWidth: number;
  readonly flangeThickness: number;
  readonly mountingHoles: boolean;
};

export type VevorHoseHoleSpec = {
  readonly x: number;
  readonly y: number;
  readonly d: number;
};

export type VevorHoseAdapterGeometry = {
  readonly dims: VevorHoseAdapterDims;
  readonly zFlangeTop: number;
  readonly zLoftTop: number;
  readonly zTotal: number;
  readonly spigotOD: number;
  readonly spigotID: number;
  readonly rSpigotOut: number;
  readonly rSpigotIn: number;
  readonly chamferMm: number;
  readonly zBeadCenter: number;
  readonly beadPeakR: number;
  readonly beadCrestHalfZ: number;
  readonly beadRampHalfZ: number;
  readonly rectInnerW: number;
  readonly rectInnerH: number;
  readonly rectInnerR: number;
  readonly rectOuterW: number;
  readonly rectOuterH: number;
  readonly rectOuterR: number;
  readonly rectFlangeW: number;
  readonly rectFlangeH: number;
  readonly rectFlangeR: number;
  readonly rMouthIn: number;
  readonly rMouthOut: number;
  readonly rFlangeOut: number;
  readonly boltCircleDia: number;
  readonly loftHalfAngleMinDeg: number;
  readonly loftHalfAngleMaxDeg: number;
  readonly holes: readonly VevorHoseHoleSpec[];
};

function num(v: ParametricValues, key: string, dflt: number): number {
  const raw = v[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : dflt;
}

export function readVevorHoseAdapterDims(v: ParametricValues): VevorHoseAdapterDims {
  const endShape: VevorHoseEndShape = v.endShape === 'round' ? 'round' : 'rectangular';
  return {
    hoseSpigotOD: num(v, 'hoseSpigotOD', 150.0),
    hoseSpigotLength: num(v, 'hoseSpigotLength', 105.0),
    clampBeadHeight: num(v, 'clampBeadHeight', 1.75),
    wallThickness: num(v, 'wallThickness', 3.5),
    endShape,
    rectWidth: num(v, 'rectWidth', 200.0),
    rectHeight: num(v, 'rectHeight', 150.0),
    rectCornerRadius: num(v, 'rectCornerRadius', 12.0),
    roundEndID: num(v, 'roundEndID', 200.0),
    transitionLength: num(v, 'transitionLength', 85.0),
    flangeWidth: num(v, 'flangeWidth', 25.0),
    flangeThickness: num(v, 'flangeThickness', 4.0),
    mountingHoles: v.mountingHoles === true,
  };
}

function computeLoftAngles(
  d: VevorHoseAdapterDims,
  rMouthOut: number,
  rSpigotOut: number,
  rectOuterW: number,
  rectOuterH: number,
): { readonly loftHalfAngleMinDeg: number; readonly loftHalfAngleMaxDeg: number } {
  if (d.endShape === 'round') {
    const ang = r3(Math.abs(Math.atan2(rMouthOut - rSpigotOut, d.transitionLength)) * RAD_TO_DEG);
    return { loftHalfAngleMinDeg: ang, loftHalfAngleMaxDeg: ang };
  }
  const angX = Math.atan2(Math.abs(rectOuterW / 2 - rSpigotOut), d.transitionLength) * RAD_TO_DEG;
  const angY = Math.atan2(Math.abs(rectOuterH / 2 - rSpigotOut), d.transitionLength) * RAD_TO_DEG;
  return {
    loftHalfAngleMinDeg: r3(Math.min(angX, angY)),
    loftHalfAngleMaxDeg: r3(Math.max(angX, angY)),
  };
}

function computeFlangeHoles(
  d: VevorHoseAdapterDims,
  rMouthOut: number,
  rectOuterW: number,
  rectOuterH: number,
  rectFlangeW: number,
  rectFlangeH: number,
): VevorHoseHoleSpec[] {
  if (!d.mountingHoles || d.flangeWidth <= 0) return [];
  if (d.endShape === 'round') {
    const boltR = rMouthOut + d.flangeWidth / 2;
    return [0, 1, 2, 3].map((i) => {
      const a = Math.PI / 4 + i * (Math.PI / 2);
      return { x: r3(boltR * Math.cos(a)), y: r3(boltR * Math.sin(a)), d: M5_HOLE_DIA_MM };
    });
  }
  const hx = r3(rectOuterW / 2 + (rectFlangeW - rectOuterW) / 4);
  const hy = r3(rectOuterH / 2 + (rectFlangeH - rectOuterH) / 4);
  return [
    { x: -hx, y: -hy, d: M5_HOLE_DIA_MM },
    { x: hx, y: -hy, d: M5_HOLE_DIA_MM },
    { x: hx, y: hy, d: M5_HOLE_DIA_MM },
    { x: -hx, y: hy, d: M5_HOLE_DIA_MM },
  ];
}

export function computeVevorHoseAdapterGeometry(d: VevorHoseAdapterDims): VevorHoseAdapterGeometry {
  const wall = d.wallThickness;
  const zFlangeTop = r3(d.flangeThickness);
  const zLoftTop = r3(d.flangeThickness + d.transitionLength);
  const zTotal = r3(d.flangeThickness + d.transitionLength + d.hoseSpigotLength);
  const spigotOD = r3(d.hoseSpigotOD);
  const spigotID = r3(d.hoseSpigotOD - 2 * wall);
  const rSpigotOut = r3(spigotOD / 2);
  const rSpigotIn = r3(spigotID / 2);
  const rectInnerW = r3(d.rectWidth);
  const rectInnerH = r3(d.rectHeight);
  const rectInnerR = r3(Math.min(d.rectCornerRadius, rectInnerW / 2 - 0.5, rectInnerH / 2 - 0.5));
  const rectOuterW = r3(rectInnerW + 2 * wall);
  const rectOuterH = r3(rectInnerH + 2 * wall);
  const rectOuterR = r3(rectInnerR + wall);
  const rectFlangeW = r3(
    d.flangeWidth > 0 ? Math.max(rectOuterW, rectInnerW + 2 * d.flangeWidth) : rectOuterW,
  );
  const rectFlangeH = r3(
    d.flangeWidth > 0 ? Math.max(rectOuterH, rectInnerH + 2 * d.flangeWidth) : rectOuterH,
  );
  const rMouthIn = r3(d.roundEndID / 2);
  const rMouthOut = r3(rMouthIn + wall);
  const angles = computeLoftAngles(d, rMouthOut, rSpigotOut, rectOuterW, rectOuterH);
  return {
    dims: d,
    zFlangeTop,
    zLoftTop,
    zTotal,
    spigotOD,
    spigotID,
    rSpigotOut,
    rSpigotIn,
    chamferMm: r3(Math.min(2.0, wall * 0.65)),
    zBeadCenter: r3(zTotal - BEAD_OFFSET_FROM_TIP_MM),
    beadPeakR: r3(rSpigotOut + d.clampBeadHeight),
    beadCrestHalfZ: 0.4,
    beadRampHalfZ: r3(Math.max(2.5, d.clampBeadHeight * 1.4)),
    rectInnerW,
    rectInnerH,
    rectInnerR,
    rectOuterW,
    rectOuterH,
    rectOuterR,
    rectFlangeW,
    rectFlangeH,
    rectFlangeR: r3(Math.min(rectOuterR, Math.max(4, d.rectCornerRadius))),
    rMouthIn,
    rMouthOut,
    rFlangeOut: r3(d.flangeWidth > 0 ? rMouthOut + d.flangeWidth : rMouthOut),
    boltCircleDia: r3(2 * (rMouthOut + d.flangeWidth / 2)),
    ...angles,
    holes: computeFlangeHoles(d, rMouthOut, rectOuterW, rectOuterH, rectFlangeW, rectFlangeH),
  };
}

export function validateVevorHoseAdapterDims(d: VevorHoseAdapterDims): string[] {
  const errs: string[] = [];
  if (d.hoseSpigotOD < 145 || d.hoseSpigotOD > 155)
    errs.push('Hose spigot OD must be between 145 and 155 mm.');
  if (d.hoseSpigotLength < 101.6 || d.hoseSpigotLength > 150)
    errs.push('Hose spigot length must be between 101.6 and 150 mm (>= 4 in required).');
  if (d.clampBeadHeight < 0 || d.clampBeadHeight > 3.0)
    errs.push('Retention bead height must be between 0 and 3.0 mm.');
  if (d.wallThickness < 2.4 || d.wallThickness > 5.0)
    errs.push('Wall thickness must be between 2.4 and 5.0 mm.');
  if (d.transitionLength < 50 || d.transitionLength > 150)
    errs.push('Transition loft length must be between 50 and 150 mm.');
  if (d.flangeWidth < 0 || d.flangeWidth > 40)
    errs.push('Flange width must be between 0 and 40 mm.');
  if (d.flangeThickness < 3.0 || d.flangeThickness > 6.0)
    errs.push('Flange thickness must be between 3.0 and 6.0 mm.');
  if (d.endShape === 'rectangular') {
    if (d.rectWidth < 120 || d.rectWidth > 260)
      errs.push('Rect mouth width must be between 120 and 260 mm.');
    if (d.rectHeight < 100 || d.rectHeight > 220)
      errs.push('Rect mouth height must be between 100 and 220 mm.');
    if (d.rectCornerRadius < 4 || d.rectCornerRadius > 30)
      errs.push('Rect corner radius must be between 4 and 30 mm.');
    else if (d.rectCornerRadius >= Math.min(d.rectWidth, d.rectHeight) / 2 - 1)
      errs.push('Rect corner radius must be smaller than half the shortest mouth side.');
  } else if (d.roundEndID < 100 || d.roundEndID > 250) {
    errs.push('Round mouth ID must be between 100 and 250 mm.');
  }
  if (d.mountingHoles && d.flangeWidth > 0) {
    const clearLipMm =
      d.endShape === 'round' ? d.flangeWidth : Math.max(0, d.flangeWidth - d.wallThickness);
    if (clearLipMm < 7.5) {
      errs.push(
        `Flange lip outside the outer wall (${String(r3(clearLipMm))} mm) is too narrow for Ø5.5 mm M5 holes (need >= 7.5 mm).`,
      );
    }
  }
  return errs;
}
